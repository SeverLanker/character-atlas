import type { AgentRecord } from "./agent-api";
import { openDB } from "idb";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from "fflate";
import { assetRefs, validateLibrary, migrateLibrary, type Library } from "./model";
import { inspectRecovery } from "./recovery";
import { defaultImportChoice, mergeLibraries, type ImportChoices } from "./merge";
import { packMavatarFolderFiles, validateMavatarBytes } from "./mavatar";
import { komaCover, validateKomaArchive } from "./koma/archive";
export const db = () =>
  openDB("character-atlas", 2, {
    upgrade(database) {
      for (const name of ["library", "assets", "snapshots", "originals", "meta"])
        if (!database.objectStoreNames.contains(name)) database.createObjectStore(name);
    },
  });
export const desktop = isTauri();
export async function lastBackupExport(): Promise<string | null> {
  return desktop ? null : (await (await db()).get("meta", "lastExport") ?? null);
}
export async function recordBackupExport(): Promise<void> {
  if (!desktop) await (await db()).put("meta", new Date().toISOString(), "lastExport");
}
export async function readRawLibrary(): Promise<unknown> {
  return desktop
    ? await invoke<string | null>("load_library")
    : await (await db()).get("library", "current");
}
export async function loadLibrary(): Promise<Library | null> {
  const raw = await readRawLibrary();
  if (raw == null && !desktop) {
    const database = await db();
    if (await database.get("meta", "initialized") || await database.count("snapshots") || await database.count("assets"))
      throw new Error("当前资料缺失，但发现历史使用记录。请使用历史快照恢复；未加载演示资料。");
  }
  if (raw == null) return null;
  const value = typeof raw === "string" ? JSON.parse(raw) : raw;
  return migrateLibrary(value);
}
export interface LibrarySnapshot { id: string; createdAt: string; data?: unknown; characters?: number; versions?: number; error?: string }
export async function listSnapshots(): Promise<LibrarySnapshot[]> {
  if (desktop) {
    const rows = await invoke<(Omit<LibrarySnapshot, "createdAt"> & { createdAt: number })[]>("list_snapshots");
    return rows.map(row => ({ ...row, createdAt: new Date(row.createdAt * 1000).toISOString() }));
  }
  return (await (await db()).getAll("snapshots") as LibrarySnapshot[]).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
export async function preserveOriginal(raw: unknown): Promise<void> {
  if (raw === undefined || raw === null) return;
  const text = typeof raw === "string" ? raw : JSON.stringify(raw, null, 2);
  if (desktop) {
    const saved = await downloadBytes(zipSync({ "library.original.json": strToU8(text) }), `叙册修复前原件-${Date.now()}.zip`);
    if (!saved) throw new Error("已取消保存原件，未应用修复");
    return;
  }
  const database = await db();
  await database.put("originals", { data: raw, createdAt: new Date().toISOString() }, crypto.randomUUID());
}
export async function exportRecoveryOriginals(): Promise<Uint8Array> {
  if (desktop) throw new Error("桌面修复原件通过文件保存");
  const rows = await (await db()).getAll("originals");
  if (!rows.length) throw new Error("尚无已保留的修复原件");
  return zipSync(Object.fromEntries(rows.map((row, i) => [`original-${i + 1}.json`, strToU8(typeof row.data === "string" ? row.data : JSON.stringify(row.data, null, 2))])));
}
export async function snapshotLibrary(snapshot: LibrarySnapshot, verifyAssets = true): Promise<Library> {
  const raw = desktop ? await invoke<string>("read_snapshot", { id: snapshot.id }) : snapshot.data;
  const lib = migrateLibrary(typeof raw === "string" ? JSON.parse(raw) : raw);
  if (verifyAssets) for (const ref of assetRefs(lib)) await readAsset(ref);
  return lib;
}
export interface AssetInfo { name: string; bytes: number }
/** Inventory only. Does not read image bodies on desktop or remove any files. */
export async function listAssetFiles(): Promise<AssetInfo[]> {
  if (desktop) return invoke<AssetInfo[]>("list_asset_files");
  const database = await db(), rows: AssetInfo[] = [];
  for (const key of await database.getAllKeys("assets")) {
    const bytes = await database.get("assets", key);
    if (typeof key === "string" && bytes instanceof Uint8Array) rows.push({ name: key, bytes: bytes.byteLength });
  }
  return rows;
}
/** Compares a stored (already migrated) library with an in-memory one after migrating both sides. */
export function sameLibrary(stored: Library | null, expected: Library): boolean {
  return stored !== null && JSON.stringify(stored) === JSON.stringify(migrateLibrary(expected));
}
export async function saveLibrary(library: Library, forceSnapshot = false, expectedCurrent?: Library, agent?: AgentRecord & { id: string; deadline: number }): Promise<void> {
  validateLibrary(library);
  if (agent && Date.now() > agent.deadline) throw new Error("请求已超时，未提交；请使用相同 request_id 重试");
  if (desktop) {
    if (agent) {
      await invoke("save_agent_library", { id: agent.id, expected: JSON.stringify(expectedCurrent), data: JSON.stringify(library), record: JSON.stringify(agent) });
      return;
    }
    if (expectedCurrent && !sameLibrary(await loadLibrary(), expectedCurrent)) throw new Error("资料库已变化，请重新预览导入");
    await invoke("save_library", { data: JSON.stringify(library) });
  }
  else {
    const database = await db();
    const tx = database.transaction(["library", "snapshots", "meta"], "readwrite");
    void tx.done.catch(() => {});
    try {
    if (agent) {
      const stored = await tx.objectStore("meta").get(`agent-request:${agent.request_id}`);
      if (stored) throw new Error("request_id 已被处理，请重试读取原结果");
      if (Date.now() > agent.deadline) throw new Error("请求已超时，未提交");
    }
    const previous = await tx.objectStore("library").get("current");
    if (expectedCurrent && !sameLibrary(previous == null ? null : migrateLibrary(typeof previous === "string" ? JSON.parse(previous) : previous), expectedCurrent))
      throw new Error("资料库已变化，请重新预览导入");
    const last = await tx.objectStore("meta").get("lastSnapshot") as number | undefined;
    const time = Date.now();
    if ((!last || forceSnapshot || time - last >= 30 * 60 * 1000) && (!last || JSON.stringify(previous) !== JSON.stringify(library))) {
      const snapshot: LibrarySnapshot = { id: crypto.randomUUID(), createdAt: new Date(time).toISOString(), data: previous ?? library };
      await tx.objectStore("snapshots").put(snapshot, snapshot.id);
      await tx.objectStore("meta").put(time, "lastSnapshot");
      const rows = await tx.objectStore("snapshots").getAll() as LibrarySnapshot[];
      for (const row of rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(10))
        await tx.objectStore("snapshots").delete(row.id);
    }
    await tx.objectStore("library").put(library, "current");
    if (agent) await tx.objectStore("meta").put(agent, `agent-request:${agent.request_id}`);
    await tx.objectStore("meta").put(true, "initialized");
    await tx.done;
    } catch (error) {
      try { tx.abort(); } catch { /* Already aborted or completed. */ }
      await tx.done.catch(() => {});
      throw error;
    }
  }
}
function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}
function fromBase64(value: string): Uint8Array {
  return Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
}
const mimeTypes: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "video/mp4": "mp4",
  "video/webm": "webm",
};
export async function putImage(file: File): Promise<string> {
  const suffix = file.name.split(".").pop()?.toLowerCase();
  const ext = suffix === "komarig" || suffix === "mavatar" ? suffix : mimeTypes[file.type];
  if (!ext) throw new Error("请选择 PNG、JPEG、WebP、GIF 图片，MP4 / WebM 短视频，或 .mavatar 动态立绘包。");
  if (file.size > 12 * 1024 * 1024) throw new Error("单个媒体文件请小于 12 MB。");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (ext === "mavatar") await validateMavatarBytes(bytes);
  if (ext === "komarig") await validateKomaArchive(bytes);
  const ref = crypto.randomUUID() + "." + ext;
  await writeAsset(ref, bytes);
  return ref;
}
export async function putMavatarFolder(files: FileList | ReadonlyArray<File>): Promise<string> {
  const packed = await packMavatarFolderFiles(files, { includeSource: false });
  if (packed.bytes.byteLength > 12 * 1024 * 1024) {
    const mb = (packed.bytes.byteLength / (1024 * 1024)).toFixed(1);
    throw new Error(
      `打包后的 .mavatar 超过 12 MB（当前 ${mb} MB），请先适当压缩 built/ 图层 PNG 后再导入。`,
    );
  }
  const ref = crypto.randomUUID() + ".mavatar";
  await writeAsset(ref, packed.bytes);
  return ref;
}
function validRef(ref: string) {
  if (!/^[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp|gif|mp4|webm|mavatar|komarig)$/.test(ref))
    throw new Error("图片引用无效");
}
async function writeAsset(ref: string, bytes: Uint8Array): Promise<void> {
  validRef(ref);
  if (desktop)
    await invoke("write_asset", { name: ref, data: toBase64(bytes) });
  else await (await db()).put("assets", bytes, ref);
}
export async function readAsset(ref: string): Promise<Uint8Array> {
  validRef(ref);
  const result = desktop
    ? fromBase64(await invoke<string>("read_asset", { name: ref }))
    : await (await db()).get("assets", ref);
  if (!result) throw new Error("图片文件缺失：" + ref);
  return result;
}
const urls = new Map<string, Promise<string>>();
function assetMime(ref: string): string {
  const ext = ref.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "mp4") return "video/mp4";
  if (ext === "webm") return "video/webm";
  if (ext === "mavatar") return "application/octet-stream";
  if (ext === "jpg") return "image/jpeg";
  return "image/" + ext;
}
export function imageUrl(ref: string): Promise<string> {
  if (!ref || ref.startsWith("builtin:")) return Promise.resolve("");
  if (!urls.has(ref))
    urls.set(
      ref,
      readAsset(ref)
        .then(async (bytes) => URL.createObjectURL(ref.endsWith(".komarig")
          ? await komaCover(bytes)
          : new Blob([new Uint8Array(bytes)], { type: assetMime(ref) })))
        .catch((error) => {
          urls.delete(ref);
          throw error;
        }),
    );
  return urls.get(ref)!;
}
export async function exportBackup(library: Library): Promise<Uint8Array> {
  validateLibrary(library);
  const refs = assetRefs(library);
  if (refs.length + 2 > ZIP_LIMITS.entries) throw new Error("备份文件数量超过 5000，请从书架多选分批导出。");
  const files: Record<string, Uint8Array> = {
    "library.json": strToU8(JSON.stringify(library, null, 2)),
    "README.txt": strToU8(
      `叙册完整备份\n资料格式 schemaVersion: ${library.schemaVersion}\nlibrary.json: 角色、剧情版本、明档、秘密档案、分组原文字符串、世界、外部档案引用和共享 catalog 条目库。\n外部档案只保存稳定引用、根目录编号和相对路径，不保存本机绝对路径，也不复制 Obsidian 正文。\nassets/: 图片字节；JSON 中的图片字段引用此目录下的文件名。builtin:0–2 为应用内置图片。\n可在“恢复备份”中替换整库，或在“追加导入角色”中按编号合并。追加导入不按同名合并世界。\n秘密档案不是加密，备份包含秘密内容。\n0.5.7 及更早的安装包不保证识别世界和外部档案；回到旧版本请使用升级前导出的完整备份。\n完整字段类型、必填性与枚举见源码仓库 SCHEMA.md。`,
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
    if (data.length > 12 * 1024 * 1024)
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
export async function copyIncomingAssets(library: Library, assets: Record<string, Uint8Array>) {
  // Remap incoming assets so restoring a backup never mutates existing images before the library commit.
  const map = new Map<string, string>();
  const needed = new Set(assetRefs(library));
  for (const [ref, data] of Object.entries(assets)) {
    if (!needed.has(ref)) continue;
    const newRef = crypto.randomUUID() + "." + ref.split(".").pop();
    await writeAsset(newRef, data);
    map.set(ref, newRef);
  }
  for (const c of library.characters)
    for (const v of c.versions)
      for (const profile of [v.profile, v.secret.overrides]) {
        if (profile.portrait && map.has(profile.portrait))
          profile.portrait = map.get(profile.portrait)!;
        for (const i of profile.items ?? [])
          if (map.has(i.image)) i.image = map.get(i.image)!;
        for (const i of profile.gallery ?? [])
          if (map.has(i.image)) i.image = map.get(i.image)!;
        for (const doc of profile.documents ?? [])
          if (map.has(doc.portrait)) doc.portrait = map.get(doc.portrait)!;
        if (profile.body) {
          if (map.has(profile.body.front)) profile.body.front = map.get(profile.body.front)!;
          if (map.has(profile.body.back)) profile.body.back = map.get(profile.body.back)!;
        }
        if (profile.bodyImages) {
          if (map.has(profile.bodyImages.front)) profile.bodyImages.front = map.get(profile.bodyImages.front)!;
          if (map.has(profile.bodyImages.back)) profile.bodyImages.back = map.get(profile.bodyImages.back)!;
        }
      }
}
export async function restoreBackup(bytes: Uint8Array): Promise<Library> {
  const { library, assets } = parseBackup(bytes);
  await copyIncomingAssets(library, assets);
  await saveLibrary(library, true);
  return library;
}
export interface LibraryImport { library: Library; assets: Record<string, Uint8Array> }
export function parseLibraryImport(bytes: Uint8Array, filename: string): LibraryImport {
  if (filename.toLowerCase().endsWith(".zip")) return parseBackup(bytes);
  if (bytes.length > 32 * 1024 * 1024) throw new Error("JSON 文件超过 32 MB，请使用 ZIP");
  const library = migrateLibrary(JSON.parse(strFromU8(bytes).replace(/^\uFEFF/, "")));
  if (assetRefs(library).length) throw new Error("JSON 含有外部图片引用，请改用包含 assets 的完整 ZIP");
  return { library, assets: {} };
}
export async function appendLibraryImport(current: Library, payload: LibraryImport, choices: ImportChoices): Promise<Library> {
  mergeLibraries(current, payload.library, choices); // Validate the proposed size/structure before writing images.
  if (!sameLibrary(await loadLibrary(), current)) throw new Error("资料库已变化，请重新预览导入");
  const incoming = structuredClone(payload.library);
  incoming.characters = incoming.characters.filter((character) => (choices[character.id] ?? defaultImportChoice(current, character)) !== "skip");
  await copyIncomingAssets(incoming, payload.assets);
  const result = mergeLibraries(current, incoming, choices);
  await saveLibrary(result, true, current);
  return result;
}
/**
 * 桌面端写文件：保存对话框由 Rust 侧弹出并直接写入，前端只传内容和建议文件名，从不传路径。
 * 返回 false 表示用户取消。网页端触发浏览器下载。
 */
export async function downloadBytes(bytes: Uint8Array, name: string): Promise<boolean> {
  if (desktop) return invoke<boolean>("save_backup", { suggestedName: name, data: toBase64(bytes) });
  browserDownload(bytes, name, "application/zip");
  return true;
}
/** 导出文件（Markdown / ZIP）。桌面由 Rust 侧弹对话框、校验路径、限制扩展名与体积；网页触发下载。 */
export async function downloadExport(bytes: Uint8Array, name: string, kind: "md" | "zip" | "json" | "csv"): Promise<boolean> {
  if (desktop) return invoke<boolean>("save_export", { suggestedName: name, kind, data: toBase64(bytes) });
  browserDownload(bytes, name, ({ md: "text/markdown;charset=utf-8", zip: "application/zip", json: "application/json;charset=utf-8", csv: "text/csv;charset=utf-8" })[kind]);
  return true;
}
function browserDownload(bytes: Uint8Array, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export async function libraryLocation(): Promise<string> {
  return desktop ? invoke("library_location") : `当前浏览器 · ${window.location.origin} · IndexedDB`;
}
export async function openFolder(): Promise<void> {
  if (desktop) await invoke("open_library_folder");
}
/** 迁移资料库：文件夹由 Rust 侧弹出的系统对话框选择。返回 null 表示取消或网页版。 */
export async function relocateLibrary(): Promise<string | null> {
  if (!desktop) return null;
  return invoke<string | null>("relocate_library");
}


export async function readAgentRecord(requestId: string, fingerprint: string) {
  const stored = desktop ? await invoke<string | null>("read_agent_record", { requestId }) : await (await db()).get("meta", `agent-request:${requestId}`);
  const record = typeof stored === "string" ? JSON.parse(stored) : stored;
  if (!record) return null;
  if (record.fingerprint !== fingerprint) throw new Error("request_id 已用于不同内容，请换一个编号（409）");
  return record.reply as import("./agent-api").AgentReply;
}
