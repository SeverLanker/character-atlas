import { strFromU8, unzipSync } from "fflate";
import { validKeyforms } from "./engine/turnKeyforms";
import { readPortraitCalibration } from "./engine/portraitTurn";
import { DEFAULT_LANDMARKS } from "./defaults";
import type { AvatarModel, RigPart } from "./types/rig";

const megabyte = 1024 * 1024;
const partFile = /^parts\/[\w-]+\.png$/;
const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10];

function entries(bytes: Uint8Array, previewOnly = false) {
  let total = 0;
  const names = new Set<string>();
  return unzipSync(bytes, { filter(entry) {
    if (names.size >= 128 || names.has(entry.name)) throw new Error("拆件包的文件清单异常。");
    names.add(entry.name);
    if (entry.name !== "source.png" && (previewOnly || (entry.name !== "rig.model.json" && !partFile.test(entry.name)))) return false;
    total += entry.originalSize;
    if (total > 32 * megabyte || (entry.name === "rig.model.json" && entry.originalSize > megabyte)) {
      throw new Error("拆件包展开后过大。请缩小部件后重新导出。");
    }
    return true;
  } });
}

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}
function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function openKomaArchive(bytes: Uint8Array) {
  const files = entries(bytes);
  if (!files["rig.model.json"]) throw new Error("请选择 KomaRig 导出的单角色 ZIP（含 rig.model.json）。");
  const manifest: unknown = JSON.parse(strFromU8(files["rig.model.json"]));
  if (!record(manifest) || manifest.schema !== "komarig/v1" || !Array.isArray(manifest.parts) ||
      !manifest.parts.length || manifest.parts.length > 64) throw new Error("KomaRig v1 部件清单无效。");
  const { width, height, landmarks } = manifest;
  if (!finite(width) || !finite(height) || width < 1 || height < 1 || width * height > 16777216 ||
      !record(landmarks)) throw new Error("角色画布或锚点无效。");
  for (const [key, shape] of Object.entries(DEFAULT_LANDMARKS)) {
    const point = landmarks[key];
    if (!record(point) || !Object.keys(shape).every(field => finite(point[field]))) throw new Error("角色锚点无效：" + key);
  }
  const ids = new Set<string>();
  let pixels = 0;
  const parts = manifest.parts.map((part): RigPart => {
    if (!record(part) || typeof part.id !== "string" || !part.id || ids.has(part.id) ||
        typeof part.role !== "string" || typeof part.visible !== "boolean" || typeof part.file !== "string" || !partFile.test(part.file) ||
        !record(part.pivot) || !finite(part.pivot.x) || !finite(part.pivot.y) ||
        !["followHead", "physicsWeight", "meshRows", "meshCols", "opacity", "zIndex", "depth"].every(key => finite(part[key]))) {
      throw new Error("拆件包包含无效的部件或锚点。");
    }
    ids.add(part.id);
    const data = files[part.file];
    if (!data || data.length < 33 || !pngSignature.every((v, i) => data[i] === v)) throw new Error("缺少有效 PNG：" + part.file);
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const w = view.getUint32(16), h = view.getUint32(20);
    pixels += w * h;
    // KomaRig registers full-canvas textures in normalized UV space. Nano Banana
    // can return its nearest supported aspect ratio for a nonstandard master.
    if (!w || !h || w > 8192 || h > 8192 || pixels > 80_000_000) {
      throw new Error("部件纹理尺寸无效或过大：" + part.file);
    }
    // Only the local ZIP entry is passed to the renderer.
    return { ...part, imageUrl: part.file } as unknown as RigPart;
  });
  // Calibration follows front-03's artwork and layer IDs, never a display name.
  const asae = manifest.id === "asae-front-03"
    && width === 1260 && height === 1680
    && ["face", "ears", "neck", "crown", "rear", "lock0", "lock1", "l_eye", "r_eye"].every(id => ids.has(id));
  let turnProfile: AvatarModel["turnProfile"];
  if (asae && manifest.turnProfile === "asae-45-v1") turnProfile = manifest.turnProfile;
  if (asae && manifest.turnProfile === "asae-45-v2") {
    const roles = new Map(parts.map(part => [part.id, part.role]));
    const ready = ["l", "r"].every(side =>
      roles.get(side + "_iris") === "eye_" + side + "_pupil" &&
      ["eye", "lash", "clip"].every(layer => roles.get(side + "_" + layer) === "eye_" + side));
    if (ready && roles.get("lids") === "eye_closed") turnProfile = manifest.turnProfile;
  }
  const portraitCalibration = manifest.turnProfile === "portrait-v1"
    ? readPortraitCalibration(manifest.portraitCalibration, landmarks as unknown as AvatarModel["landmarks"], parts)
    : undefined;
  if (portraitCalibration?.keyforms !== undefined &&
      !validKeyforms(portraitCalibration.keyforms, width, height, parts)) {
    delete portraitCalibration.keyforms;
  }
  if (portraitCalibration) turnProfile = "portrait-v1";
  const model: AvatarModel = {
    turnProfile, portraitCalibration,
    upperLidFollow: typeof manifest.upperLidFollow === "number" &&
      manifest.upperLidFollow >= 0 && manifest.upperLidFollow <= .35 ? manifest.upperLidFollow : undefined,
    irisDownTravel: finite(manifest.irisDownTravel) &&
      manifest.irisDownTravel >= 0 && manifest.irisDownTravel <= .5 ? manifest.irisDownTravel : undefined,
    hairPerspective: manifest.hairPerspective === true,
    width, height, parts: parts.sort((a, b) => a.zIndex - b.zIndex), landmarks: landmarks as unknown as AvatarModel["landmarks"],
    name: String(manifest.name ?? ""), id: String(manifest.id ?? ""), sourceImageUrl: "",
    createdAt: 0, createdWith: manifest.createdWith === "local-smart" ? "local-smart" : "nano-banana-3",
  };
  return { model, files };
}

function imageBlob(bytes: Uint8Array) {
  return new Blob([new Uint8Array(bytes)]);
}

export async function decodeKomaImage(bytes: Uint8Array, name: string) {
  const url = URL.createObjectURL(imageBlob(bytes));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } catch {
    throw new Error("图片无法解码：" + name);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function validateKomaArchive(bytes: Uint8Array) {
  const { model, files } = openKomaArchive(bytes);
  for (const part of model.parts) await decodeKomaImage(files[part.imageUrl], part.imageUrl);
  if (files["source.png"]) await decodeKomaImage(files["source.png"], "source.png");
}

export async function komaCover(bytes: Uint8Array): Promise<Blob> {
  const source = entries(bytes, true)["source.png"];
  if (source) return imageBlob(source);
  const { model, files } = openKomaArchive(bytes);
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 1024 / Math.max(model.width, model.height));
  canvas.width = Math.max(1, Math.round(model.width * scale));
  canvas.height = Math.max(1, Math.round(model.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("无法合成立绘预览。");
  for (const part of model.parts) {
    if (!part.visible || part.role === "mouth_open" || part.role === "eye_closed") continue;
    ctx.globalAlpha = part.opacity;
    ctx.drawImage(await decodeKomaImage(files[part.imageUrl], part.imageUrl), 0, 0, canvas.width, canvas.height);
  }
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("无法生成预览。"))));
}
