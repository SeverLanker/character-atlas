import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from "fflate";
import { assetRefs, validateLibrary, migrateLibrary, type Library } from "./model";
import { inspectRecovery } from "./recovery";

export async function encodeBackup(library: Library, readAsset: (ref: string) => Promise<Uint8Array>): Promise<Uint8Array> {
  validateLibrary(library);
  const refs = assetRefs(library);
  if (refs.length + 2 > ZIP_LIMITS.entries) throw new Error("备份文件数量超过 5000，请从书架多选分批导出。");
  const files: Record<string, Uint8Array> = {
    "library.json": strToU8(JSON.stringify(library, null, 2)),
    "README.txt": strToU8(
      `叙册完整备份\n资料格式 schemaVersion: ${library.schemaVersion}\nlibrary.json: 角色、造型库、剧情版本、明档、秘密档案、分组原文字符串、世界及事件、外部档案引用和共享 catalog 条目库。\n外部档案只保存稳定引用、根目录编号和相对路径，不保存本机绝对路径，也不复制 Obsidian 正文。\nassets/: 图片字节；JSON 中的图片字段引用此目录下的文件名。builtin:0–2 为应用内置图片。\n可在“恢复备份”中替换整库，或在“追加导入角色”中按编号合并。追加导入不按同名合并世界。\n秘密档案不是加密，备份包含秘密内容。\n0.6.1 之前的版本不支持角色造型库。0.6.0 之前的版本不支持世界事件。0.5.7 及更早的安装包不保证识别世界和外部档案；回到旧版本请使用升级前导出的完整备份。\n完整字段类型、必填性与枚举见源码仓库 SCHEMA.md。`,
    ),
  };
  checkBackupEntrySize("library.json", files["library.json"]);
  let expanded = Object.values(files).reduce((sum, data) => sum + data.length, 0);
  for (const ref of refs) {
    const data = await readAsset(ref);
    checkBackupEntrySize("assets/" + ref, data);
    expanded += data.length;
    if (expanded > ZIP_LIMITS.expandedBytes) throw new Error("备份解压后超过 512 MB，请从书架多选分批导出。");
    files["assets/" + ref] = data;
  }
  return packBackup(files);
}
export function parseBackup(bytes: Uint8Array): {
  library: Library;
  assets: Record<string, Uint8Array>;
} {
  const files = unpackBackup(bytes);
  const value = JSON.parse(strFromU8(files["library.json"]));
  validateLibrary(value);
  const assets: Record<string, Uint8Array> = {};
  for (const ref of assetRefs(value)) {
    const data = files["assets/" + ref];
    if (!data) throw new Error("备份缺少图片：" + ref);
    if (data.length > ZIP_LIMITS.assetBytes)
      throw new Error("备份中的图片超过 12 MB");
    assets[ref] = data;
  }
  return { library: migrateLibrary(value), assets };
}
export function prepareBackupRecovery(bytes: Uint8Array) {
  const files = unpackBackup(bytes);
  const raw = strFromU8(files["library.json"]);
  const proposal = inspectRecovery(raw);
  if (!proposal.changes.length) throw new Error("未发现可安全自动修复的字段，请检查原始错误。");
  files["library.json"] = strToU8(JSON.stringify(proposal.library));
  const repairedBytes = packBackup(files);
  const parsed = parseBackup(repairedBytes); // Includes referenced image and size checks.
  return { ...proposal, ...parsed, raw, repairedBytes };
}
export const ZIP_LIMITS = {
  /** ZIP 文件本身 */
  archiveBytes: 256 * 1024 * 1024,
  /** 解压后总量（按条目头声明的原始大小累计；fflate 按声明大小分配输出，不会超出） */
  expandedBytes: 512 * 1024 * 1024,
  /** 条目总数（含被忽略的条目） */
  entries: 5000,
  libraryJsonBytes: 64 * 1024 * 1024,
  assetBytes: 12 * 1024 * 1024,
  /** 单个条目的压缩比上限；正常图片约 1:1，JSON 通常 < 1:30 */
  ratio: 200,
};
function checkBackupEntrySize(name: string, data: Uint8Array): void {
  const limit = name === "library.json" ? ZIP_LIMITS.libraryJsonBytes : ZIP_LIMITS.assetBytes;
  if (data.length > limit) throw new Error(name === "library.json"
    ? "备份中的 library.json 超过 64 MB，请从书架多选分批导出。"
    : "备份中的图片超过 12 MB，请先缩小图片再导出。");
}
/** Produce archives accepted by our importer without relaxing its size or ratio limits. */
function packBackup(files: Record<string, Uint8Array>): Uint8Array<ArrayBuffer> {
  const entries = Object.entries(files);
  if (entries.length > ZIP_LIMITS.entries) throw new Error("备份文件数量超过 5000，请从书架多选分批导出。");
  let expanded = 0;
  for (const [name, data] of entries) {
    checkBackupEntrySize(name, data);
    expanded += data.length;
    if (expanded > ZIP_LIMITS.expandedBytes) throw new Error("备份解压后超过 512 MB，请从书架多选分批导出。");
  }
  let bytes = zipSync(files, { level: 6 });
  const store = new Set<string>();
  // Inspect only ZIP metadata. Repetitive valid text may exceed the anti-bomb ratio;
  // store those entries uncompressed, preserving compression for everything else.
  unzipSync(bytes, { filter(file) {
    if (file.originalSize > 1024 * 1024 && file.originalSize > file.size * ZIP_LIMITS.ratio) store.add(file.name);
    return false;
  } });
  if (store.size) {
    const safe: Zippable = {};
    for (const [name, data] of entries) safe[name] = store.has(name) ? [data, { level: 0 }] : data;
    bytes = zipSync(safe, { level: 6 });
  }
  if (bytes.length > ZIP_LIMITS.archiveBytes) throw new Error("备份文件超过 256 MB，请从书架多选分批导出。");
  return bytes;
}
function unpackBackup(bytes: Uint8Array) {
  if (bytes.length > ZIP_LIMITS.archiveBytes)
    throw new Error("备份文件超过 256 MB，请拆分资料库。");
  let expanded = 0;
  let entries = 0;
  const files = unzipSync(bytes, {
    filter(file) {
      if (++entries > ZIP_LIMITS.entries) throw new Error("备份中的文件数量异常，已停止解压。");
      const keep =
        file.name === "library.json" ||
        /^assets\/[a-zA-Z0-9_-]{1,128}\.(png|jpg|jpeg|webp|gif|mp4|webm|mavatar|komarig)$/.test(file.name);
      if (!keep) return false; // 不认识的条目（含 ../ 等路径）直接跳过，不解压
      expanded += file.originalSize;
      if (expanded > ZIP_LIMITS.expandedBytes) throw new Error("备份解压后过大");
      const limit = file.name === "library.json" ? ZIP_LIMITS.libraryJsonBytes : ZIP_LIMITS.assetBytes;
      if (file.originalSize > limit) throw new Error(file.name === "library.json" ? "备份中的 library.json 超过 64 MB" : "备份中的图片超过 12 MB");
      if (file.originalSize > 1024 * 1024 && file.originalSize > file.size * ZIP_LIMITS.ratio)
        throw new Error("备份中的文件压缩比异常，可能已损坏或被篡改，已停止解压。");
      return true;
    },
  });
  if (!files["library.json"])
    throw new Error("没有找到 library.json，请选择叙册导出的 ZIP 备份。");
  return files;
}
