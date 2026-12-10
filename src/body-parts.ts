import { strToU8, unzipSync, zipSync } from "fflate";
import { imageUrl } from "./storage";

export type BodySide = "front" | "back";
export const mapKey = { front: "frontMap", back: "backMap" } as const;
// Persisted PNG red-channel IDs. Never reorder existing entries. Zero is background.
export const parts = ["", "头部", "颈部", "胸部", "腹部", "背部", "右臂", "左臂", "右手", "左手", "右腿", "左腿", "右脚", "左脚"];
export const partColors = ["", "#9b75bd", "#c48855", "#368b86", "#4c699e", "#438f8b", "#b95e65", "#5c89ba", "#cd9350", "#5da685", "#8375aa", "#479da9", "#bb7264", "#59804f"];

export function splitSilhouette({ width, height, data }: ImageData, side: BodySide) {
  let top = height, bottom = -1, left = width, right = -1, count = 0;
  const solid = (x: number, y: number) => data[4 * (y * width + x) + 3] >= 96;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!solid(x, y)) continue;
      count++;
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      left = Math.min(left, x);
      right = Math.max(right, x);
    }
  }
  const h = bottom - top + 1;
  if (!count || h < 64 || count > width * height * 0.85 || right - left > h) {
    throw new Error("请使用透明背景的单人全身图，双臂斜向下并与腰侧留空。");
  }
  const cx = Math.round((left + right) / 2);
  // Find the gap between each sleeve and torso. At the shoulder they touch,
  // so continue the arm seam using the proportions of an upright A pose.
  function seam(y: number, dir: number, v: number) {
    let gap = 0;
    for (let d = Math.round(h * .055); d < h * .32; d++) {
      const x = cx + d * dir;
      if (x < 0 || x >= width) break;
      if (!solid(x, y)) gap++;
      else {
        if (gap > h * .003) return d - gap / 2;
        gap = 0;
      }
    }
    return h * (.08 + Math.max(0, v - .2) * .07 + Math.max(0, v - .4) * .14);
  }
  const ids = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const v = (y - top) / h;
    const arms = v >= .19 && v < .55;
    const a = arms ? seam(y, -1, v) : Infinity;
    const b = arms ? seam(y, 1, v) : Infinity;
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (data[i * 4 + 3] === 0) continue;
      const leftSide = (x >= cx) === (side === "front");
      const offset = leftSide ? 1 : 0;
      if (v < .16) ids[i] = 1;
      else if (v < .19) ids[i] = 2;
      else if (x < cx - a || x > cx + b) ids[i] = (v < .466 ? 6 : 8) + offset;
      else if (v < .51) ids[i] = side === "back" ? 5 : v < .34 ? 3 : 4;
      else ids[i] = (v < .91 ? 10 : 12) + offset;
    }
  }
  return ids;
}

export async function pixels(url: string) {
  const img = new Image();
  img.src = url;
  await img.decode();
  const canvas = document.createElement("canvas");
  if (img.naturalWidth * img.naturalHeight > 12_000_000) throw new Error("拆分支持最多 1200 万像素的单张图片。");
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("无法读取身体图。");
  ctx.drawImage(img, 0, 0);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

async function png(image: ImageData) {
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("无法创建分层图。");
  ctx.putImageData(image, 0, 0);
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("PNG 编码失败。"))));
}

export async function makeMap(ref: string, side: BodySide, archive?: File) {
  const source = await pixels(await imageUrl(ref));
  const ids = archive ? await readPartMasks(archive, source, side) : splitSilhouette(source, side);
  const map = new ImageData(source.width, source.height);
  ids.forEach((id, i) => {
    map.data[i * 4] = id;
    map.data[i * 4 + 3] = id ? 255 : 0;
  });
  return new File([await png(map)], side + "-map.png", { type: "image/png" });
}

export async function loadParts(ref: string, mapRef: string) {
  const [source, mask] = await Promise.all([ref, mapRef].map(async file => pixels(await imageUrl(file))));
  if (source.width !== mask.width || source.height !== mask.height) throw new Error("分区尺寸与身体图不一致。");
  const present = new Set<number>();
  for (let i = 0; i < mask.data.length; i += 4) {
    const id = mask.data[i];
    if (parts[id] && mask.data[i + 3] && source.data[i + 3]) present.add(id);
    else mask.data[i] = 0;
  }
  if (!present.size) throw new Error("分区缺少有效部件。");
  return { source, mask, present };
}

export async function exportParts(ref: string, mapRef: string, side: BodySide) {
  const { source, mask, present } = await loadParts(ref, mapRef);
  const files: Record<string, Uint8Array> = {
    "body.json": strToU8(JSON.stringify({ side, width: source.width, height: source.height })),
  };
  const layer = new ImageData(source.width, source.height);
  const original = new Uint32Array(source.data.buffer);
  const dest = new Uint32Array(layer.data.buffer);
  for (const id of present) {
    for (let i = 0; i < dest.length; i++) dest[i] = mask.data[i * 4] === id ? original[i] : 0;
    files[parts[id] + ".png"] = new Uint8Array(await (await png(layer)).arrayBuffer());
  }
  return zipSync(files, { level: 0 });
}

async function readPartMasks(archive: File, source: ImageData, side: BodySide) {
  if (archive.size > 64 * 1024 * 1024) throw new Error("分区包超过 64 MB。");
  let total = 0;
  const names = new Set<string>();
  const files = unzipSync(new Uint8Array(await archive.arrayBuffer()), { filter(entry) {
    if (entry.name !== "body.json" && !parts.some(area => area && area + ".png" === entry.name)) return false;
    total += entry.originalSize;
    if (names.has(entry.name) || total > 80 * 1024 * 1024 || entry.originalSize > 12 * 1024 * 1024) throw new Error("分区包文件重复或过大。");
    names.add(entry.name);
    return true;
  } });
  if (files["body.json"] && JSON.parse(new TextDecoder().decode(files["body.json"])).side !== side) throw new Error("请核对正背面后重新导入。");
  const ids = new Uint8Array(source.width * source.height);
  const strength = new Uint8Array(ids.length);
  for (let id = 1; id < parts.length; id++) {
    const bytes = files[parts[id] + ".png"];
    if (!bytes) continue;
    if (side === "front" ? id === 5 : id === 3 || id === 4) throw new Error("身体部件与所选朝向不符。");
    const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (bytes.length < 24 || header.getUint32(0) !== 0x89504e47 || header.getUint32(4) !== 0x0d0a1a0a ||
        header.getUint32(12) !== 0x49484452 || header.getUint32(16) !== source.width || header.getUint32(20) !== source.height) {
      throw new Error(parts[id] + "应为与原图同尺寸的透明 PNG。");
    }
    const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: "image/png" }));
    try {
      const layer = await pixels(url);
      if (layer.width !== source.width || layer.height !== source.height) throw new Error(parts[id] + "的画布尺寸与原图不同。");
      let transparent = false, overlaps = false;
      for (let i = 0; i < ids.length; i++) {
        const alpha = layer.data[i * 4 + 3];
        if (!alpha) transparent = true;
        if (alpha && source.data[i * 4 + 3]) overlaps = true;
        if (alpha > strength[i] && source.data[i * 4 + 3]) {
          ids[i] = id;
          strength[i] = alpha;
        }
      }
      if (!transparent || !overlaps) throw new Error(parts[id] + "缺少透明背景或与原图不重合。");
    } finally { URL.revokeObjectURL(url); }
  }
  if (!ids.some(Boolean)) throw new Error("未找到有效部件，请按部位命名透明 PNG 并放在 ZIP 根目录。");
  return ids;
}
