import { strFromU8, strToU8, zipSync } from "fflate";
import { validEyeSetting } from "./engine/eyeLid";
import { openKomaArchive } from "./archive";
import { cameraGaze, DEFAULT_RIG_PARAMS, turnSettings } from "./defaults";
import type { AvatarModel, RigParams } from "./types/rig";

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
