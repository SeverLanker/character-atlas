import { strFromU8, strToU8, zipSync } from "fflate";
import { validEyeSetting } from "./engine/eyeLid";
import { openKomaArchive } from "./archive";
import { cameraGaze, DEFAULT_RIG_PARAMS, turnSettings } from "./defaults";
import { decodePngRgba } from "./png";
import type { AvatarModel, RigParams, RigPart } from "./types/rig";

export const portraitLimit = 12 * 1024 * 1024;
export const poses = Array.from({ length: 25 }, (_, i) => ({
  x: (i % 5 - 2) * 9, y: (2 - Math.floor(i / 5)) * 6,
}));

const widePoses = Array.from({ length: 35 }, (_, i) => ({
  x: (i % 7 - 3) * 15, y: (2 - Math.floor(i / 7)) * 6,
}));

type Profile = AvatarModel["turnProfile"];

export function inspectionGrid(profile?: Profile) {
  const list = profile ? widePoses : poses;
  const columns = list.length / 5;
  return { poses: list, columns, center: list[Math.floor(list.length / 2)], limit: list[columns - 1].x };
}

export function inspectionPose(x: number, y: number, closed = false, talking = false, profile?: Profile): RigParams {
  const { gaze, gazeY } = turnSettings(profile);
  return { ...DEFAULT_RIG_PARAMS, angleX: x, angleY: y, eyeBallX: gaze(x), eyeBallY: gazeY(y),
    eyeLOpen: closed ? 0 : 1, eyeROpen: closed ? 0 : 1, mouthOpenY: talking ? 1 : 0,
    wind: 0, cheekBlush: 0 };
}

// Cover all four corners, then hold centre for a blink and mouth change.
export function inspectionMotion(seconds: number, profile?: Profile): RigParams {
  const t = Math.max(0, seconds) % 12;
  const { poses: grid, center, columns } = inspectionGrid(profile);
  const path = [center, grid[0], grid[columns - 1], grid[grid.length - 1], grid[grid.length - columns], center];
  const i = Math.min(4, Math.floor(t / 2));
  const a = path[i], b = path[i + 1];
  const mix = (1 - Math.cos(Math.PI * Math.min(1, t / 2 - i))) / 2;
  const pose = inspectionPose(a.x + (b.x - a.x) * mix, a.y + (b.y - a.y) * mix, false, false, profile);
  const beats = cameraGaze(profile) ? [1.92, 4.16, 7.94, 10.5, 10.9] : [3, 7, 10.5, 10.9];
  const blink = Math.min(1, ...beats.map(at => Math.max(0, Math.abs(t - at) - .05) / .12));
  return { ...pose, eyeLOpen: blink, eyeROpen: blink, wind: DEFAULT_RIG_PARAMS.wind,
    angleZ: Math.sin(t * Math.PI / 3) * 1.6, breath: (1 - Math.cos(t * Math.PI / 2)) / 2,
    mouthOpenY: t > 11 || (t > 4 && t < 6) ? Math.sin(t * Math.PI * 2) ** 2 : 0 };
}

export function inspectionNotes({ parts, landmarks }: AvatarModel) {
  const shown = parts.filter(p => p.visible && p.opacity > .005);
  const has = (role: string) => shown.some(p => p.role === role);
  const notes: string[] = [];
  if (!has("eye_closed")) notes.push("缺闭眼差分，检查眨眼时眼部是否留白。");
  if (!has("mouth_open") || !has("mouth")) notes.push("口型不成对，检查开口和闭口是否缺图。");
  for (const [side, label] of [["eye_l", "画左"], ["eye_r", "画右"]]) {
    if (has(side + "_pupil") && !parts.some(p => p.role === side)) notes.push(label + "虹膜缺裁剪层，可能越出眼眶。");
  }
  if (!has("eye_l_pupil") && !has("eye_r_pupil")) notes.push("没有独立虹膜，视线无法单独移动。");
  if (landmarks.leftEye.x >= landmarks.rightEye.x) notes.push("请按画面左右复核双眼锚点。");
  if (parts.some(p => !p.visible && /^alt_(frame|layer)_/.test(p.id))) notes.push("对照图使用默认造型，隐藏差分仍保留在角色包中。");
  if (parts.some(p => p.alignmentWarning)) notes.push("工坊标记了对齐风险，请复查图层。");
  return notes;
}

const irisHeadroom = 12;
const paleLuma = 72;
const darkLuma = 40;

function luma(data: Uint8ClampedArray, index: number) {
  return 0.2126 * data[index] + 0.7152 * data[index + 1] + 0.0722 * data[index + 2];
}

export type RgbaImage = { width: number; height: number; data: Uint8ClampedArray };

// Hidden iris rows above the sclera become visible when looking down.
export function irisMarginNotes(label: string, iris: RgbaImage, sclera: RgbaImage, clip: RgbaImage = sclera) {
  if (iris.width !== sclera.width || iris.height !== sclera.height || clip.width !== sclera.width || clip.height !== sclera.height) {
    return [label + "虹膜与眼白尺寸不一致，下视时可能露边。"];
  }
  const { width, height } = iris;
  const heads: number[] = [];
  let pale = 0;
  for (let x = 0; x < width; x++) {
    let scleraTop = -1;
    for (let y = 0; y < height; y++) {
      if (sclera.data[(y * width + x) * 4 + 3] >= 128) {
        scleraTop = y;
        break;
      }
    }
    if (scleraTop < 0) continue;
    let covers = false;
    for (let y = scleraTop; y < Math.min(height, scleraTop + 18); y++) {
      if (iris.data[(y * width + x) * 4 + 3] >= 80) {
        covers = true;
        break;
      }
    }
    if (!covers) continue;
    let dark = 0;
    for (let y = scleraTop - 1; y >= 0; y--) {
      const i = (y * width + x) * 4;
      if (iris.data[i + 3] < 128 || luma(iris.data, i) > darkLuma) break;
      dark++;
    }
    heads.push(dark);
    for (let y = 0; y < scleraTop; y++) {
      const i = (y * width + x) * 4;
      if (clip.data[i + 3] >= 13 || iris.data[i + 3] < 32) continue;
      if (luma(iris.data, i) >= paleLuma) pale++;
    }
  }
  const notes: string[] = [];
  if (!heads.length) return notes;
  heads.sort((a, b) => a - b);
  const median = heads[Math.floor(heads.length / 2)];
  if (median < irisHeadroom || heads[0] < 8) {
    notes.push(label + "虹膜上沿暗部余量不足，下视时可能露出眼白或浅边。请在眼睑后方补足不透明暗色虹膜。");
  }
  if (pale >= 8) {
    notes.push(label + "虹膜上沿隐藏区有偏亮像素，下视时可能出现白边。请改成与上部虹膜一致的暗色。");
  }
  return notes;
}

function eyeLayers(parts: RigPart[], side: "l" | "r") {
  const pupil = parts.find(part => part.role === `eye_${side}_pupil`);
  const whites = parts.filter(part => part.role === `eye_${side}`);
  const sclera = whites.find(part => part.visible) ?? whites[0];
  const clip = whites.find(part => !part.visible) ?? sclera;
  return pupil && sclera && clip ? { pupil, sclera, clip } : undefined;
}

export async function inspectionIrisNotes(model: AvatarModel, files: Record<string, Uint8Array>, changes?: Map<string, Change>) {
  const notes: string[] = [];
  for (const [side, label] of [["l", "画左"], ["r", "画右"]] as const) {
    const layers = eyeLayers(model.parts, side);
    if (!layers) continue;
    const bytes = (part: RigPart) => changes?.get(part.imageUrl)?.bytes ?? files[part.imageUrl];
    try {
      const [iris, sclera, clip] = await Promise.all([
        decodePngRgba(bytes(layers.pupil)),
        decodePngRgba(bytes(layers.sclera)),
        decodePngRgba(bytes(layers.clip)),
      ]);
      notes.push(...irisMarginNotes(label, iris, sclera, clip));
    } catch {
      notes.push(label + "虹膜或眼白无法解码，请检查 PNG。");
    }
  }
  return notes;
}

export type Change = { x: number; y: number; bytes: Uint8Array<ArrayBuffer>; replacement?: Uint8Array<ArrayBuffer> };
export type RigSource = ReturnType<typeof openKomaArchive>;

export function checkedRig(bytes: Uint8Array) {
  if (bytes.length > portraitLimit) throw new Error("拆件包超过 12 MB，请压缩图层后重试。");
  return openKomaArchive(bytes);
}

export function checkReplacement(original: Uint8Array, next: Uint8Array) {
  // Check signature and IHDR dimensions before allocating a decoded image.
  if (next.length < 33 || next.length > portraitLimit ||
      !original.subarray(0, 24).every((value, index) => next[index] === value)) {
    const view = new DataView(original.buffer, original.byteOffset);
    throw new Error(`请使用与原图层同尺寸的 PNG（${view.getUint32(16)} × ${view.getUint32(20)}，不超过 12 MB）。`);
  }
}

export type EyeSettings = Pick<AvatarModel, "upperLidFollow" | "irisDownTravel">;

// Patch the original manifest, not the renderer's normalized model. In particular,
// absent upperLidFollow uses the legacy squeeze, whereas zero disables that squeeze.
export function calibratedZip(source: RigSource, changes: Map<string, Change>,
  perspective = source.model.hairPerspective, eyes: EyeSettings = source.model) {
  const files = { ...source.files };
  const keys = (["upperLidFollow", "irisDownTravel"] as const).filter(key => Object.hasOwn(eyes, key));
  if (perspective !== source.model.hairPerspective || keys.some(key => eyes[key] !== source.model[key])) {
    const manifest = JSON.parse(strFromU8(files["rig.model.json"]));
    if (perspective !== source.model.hairPerspective) manifest.hairPerspective = perspective;
    for (const key of keys) {
      const value = eyes[key];
      if (value === source.model[key]) continue;
      if (value === undefined) delete manifest[key];
      else {
        if (!validEyeSetting(key, value)) {
          throw new Error("眼部参数超出可用范围。");
        }
        manifest[key] = value;
      }
    }
    files["rig.model.json"] = strToU8(JSON.stringify(manifest));
  }
  for (const [path, change] of changes) files[path] = change.bytes;
  const bytes = zipSync(files, { level: 1 });
  checkedRig(bytes);
  return bytes;
}
