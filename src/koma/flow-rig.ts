import { strToU8, zipSync } from "fflate";
import { decodeKomaImage } from "./archive";
import { checkSheetHeader, locateParts, type Box, type FlowParts } from "./flow-atlas";
import { splitEye } from "./flow-eye";
import type { AvatarLandmarks, PartRole, Point2D, RigPart } from "./types/rig";

const W = 960, H = 1248;
const point = (x: number, y: number) => ({ x: x / W, y: y / H });
const rect = (x: number, y: number, w: number, h: number) => ({ ...point(x, y), w: w / W, h: h / H });
const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));

export const fitDefaults = { faceWidth: 100, eyeGap: 100, eyeY: 0, mouthY: 0, fringe: 100, sideY: 0, neckY: 0, lockLength: 100, lockWidth: 100 };
export type Fit = typeof fitDefaults;

export function planRig(parts: FlowParts, fit: Fit) {
  // Front-view bust template. Keep paired expression layers on shared landmarks.
  const cx = W / 2;
  // Use a uniform scale for the face unless the artist explicitly adjusts it.
  const ratio = parts.face.w / parts.face.h * fit.faceWidth / 100;
  const height = Math.min(520, 570 / ratio), top = 608 - height;
  const width = height * ratio;
  const eyeSpacing = width * .216 * fit.eyeGap / 100;
  const eyeY = top + height * .581 + fit.eyeY;
  const mouthY = top + height * .842 + fit.mouthY;
  const eyeWidth = width * .265;
  const eyeHeight = clamp(eyeWidth * (parts.eyeL.h / parts.eyeL.w + parts.eyeR.h / parts.eyeR.w) / 2, 34, 72);
  const lipWidth = width * .185;
  const slender = Math.max(parts.left.w / parts.left.h, parts.right.w / parts.right.h) < .32;
  const sideTop = (slender ? 214 : 208) + fit.sideY;
  const shoulder = 539 + fit.neckY;
  // A taller cutout often includes an ornament above the opposite hair root.
  const shortSide = Math.min(parts.left.h, parts.right.h);
  function lock(box: Box) {
    const height = (slender ? 770 : 440) * fit.lockLength / 100;
    const extra = clamp(box.h / shortSide - 1, 0, .25) * height * .55;
    const w = clamp(box.w / box.h * (height + extra), width * .14, width * .49);
    return { y: Math.max(8, sideTop - extra), h: Math.min(H - sideTop, height) + Math.min(extra, sideTop - 8),
      w: w * fit.lockWidth / 100 };
  }
  const lockL = lock(parts.left), lockR = lock(parts.right);
  const sideX = Math.min(width * (slender ? .46 : .544), (W - Math.max(lockL.w, lockR.w)) / 2);
  const left = cx - eyeSpacing, right = cx + eyeSpacing;
  const landmarks: AvatarLandmarks = {
    headPivot: point(cx, top + height - 30), headCenter: point(cx, top + height * .51),
    faceRadius: { rx: width * .47 / W, ry: height * .5 / H },
    // The renderer scales gaze by the sclera span, excluding the lash tips.
    leftEye: rect(left, eyeY, eyeWidth * .51, eyeHeight * .46), rightEye: rect(right, eyeY, eyeWidth * .51, eyeHeight * .46),
    leftBrow: { ...point(left, top + height * .45), w: eyeWidth / W },
    rightBrow: { ...point(right, top + height * .45), w: eyeWidth / W },
    leftCheek: point(left - 20, eyeY + 54), rightCheek: point(right + 20, eyeY + 54),
    mouth: rect(cx, mouthY, lipWidth, 42), bustCenter: rect(cx, 968, 520, 328),
    hairRootL: point(cx - sideX, lockL.y), hairRootR: point(cx + sideX, lockR.y),
    bangsRoot: point(cx, 47),
  };
  const layers: { key: keyof FlowParts; target: Box; part: Omit<RigPart, "imageUrl"> & { file: string } }[] = [];
  function add(key: keyof FlowParts, name: string, role: PartRole, x: number, y: number, w: number, h: number,
    pivot: Point2D, depth: number, physicsWeight = 0) {
    const target = { x: Math.round(x - w / 2), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
    layers.push({ key, target, part: {
      id: key, file: "parts/" + key + ".png", name, role, visible: true, opacity: 1,
      zIndex: layers.length * 5, pivot: { x: pivot.x, y: pivot.y }, depth, physicsWeight,
      bounds: rect(target.x, target.y, target.w, target.h),
      followHead: role === "body" ? 0 : 1, meshCols: clamp(Math.ceil(w / 24), 10, 28),
      meshRows: clamp(Math.ceil(h / 24), 10, 28), source: "nano-banana-3",
    } });
  }
  const rearWidth = Math.min(W - 4, width * (slender ? 1.75 : 1.55));
  const rearHeight = clamp(rearWidth * parts.rear.h / parts.rear.w, 578, 1140);
  add("rear", "后发", "back_hair", cx, 42, rearWidth, rearHeight, landmarks.bangsRoot, -.68, .58);
  add("body", "颈肩与服装", "body", cx, shoulder, 872, H - shoulder, landmarks.bustCenter, -.4);
  add("face", "脸底与眉", "head_base", cx, top, width, height, landmarks.headPivot, 0);
  add("eyeL", "画左眼", "eye_l", left, eyeY - eyeHeight / 2, eyeWidth, eyeHeight, landmarks.leftEye, .2);
  add("eyeR", "画右眼", "eye_r", right, eyeY - eyeHeight / 2, eyeWidth, eyeHeight, landmarks.rightEye, .2);
  const lidHeight = clamp(eyeWidth * parts.lidL.h / parts.lidL.w, 12, 36);
  add("lidL", "画左闭眼", "eye_closed", left, eyeY + 6 - lidHeight / 2, eyeWidth, lidHeight, landmarks.leftEye, .21);
  add("lidR", "画右闭眼", "eye_closed", right, eyeY + 6 - lidHeight / 2, eyeWidth, lidHeight, landmarks.rightEye, .21);
  const lipHeight = clamp(lipWidth * parts.lip.h / parts.lip.w, 10, 32);
  add("lip", "闭口", "mouth", cx, mouthY - lipHeight / 2, lipWidth, lipHeight, landmarks.mouth, .15);
  add("talk", "张嘴", "mouth_open", cx, mouthY - 19, lipWidth, 42, landmarks.mouth, .16);
  const fringeRatio = parts.bangs.h / parts.bangs.w;
  const fringeHeight = fringeRatio < .98 ? clamp(420 * fringeRatio, 240, 338) : clamp(width * 1.25 * fringeRatio, 426, 598);
  // Hide a straight-cut root behind the fringe, keeping tall ornaments in front.
  const leftLock = () => add("left", "画左侧发与发饰", "twin_tail_l", cx - sideX, lockL.y, lockL.w, lockL.h, landmarks.hairRootL, .45, .75);
  const rightLock = () => add("right", "画右侧发与发饰", "twin_tail_r", cx + sideX, lockR.y, lockR.w, lockR.h, landmarks.hairRootR, .45, .75);
  const leftBehind = slender && lockL.y === sideTop;
  const rightBehind = slender && lockR.y === sideTop;
  if (leftBehind) leftLock();
  if (rightBehind) rightLock();
  add("bangs", "刘海", "front_hair", cx, 38, width * 1.25, fringeHeight * fit.fringe / 100, landmarks.bangsRoot, .36, .25);
  if (!leftBehind) leftLock();
  if (!rightBehind) rightLock();
  return { layers, landmarks };
}

function surface(w: number, h: number) {
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("无法建立拆件画布。");
  ctx.imageSmoothingQuality = "high";
  return ctx;
}

async function encode(ctx: CanvasRenderingContext2D) {
  const blob = await new Promise<Blob | null>(resolve => ctx.canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("图层编码失败。");
  return new Uint8Array(await blob.arrayBuffer());
}

export async function readSheet(file: File) {
  if (file.size > 24 * 1024 * 1024) throw new Error("拆件 PNG 请控制在 24 MB 以内。");
  const bytes = new Uint8Array(await file.arrayBuffer());
  checkSheetHeader(bytes);
  const image = await decodeKomaImage(bytes, "Flow 九宫格");
  const { naturalWidth: w, naturalHeight: h } = image;
  const ctx = surface(w, h);
  ctx.drawImage(image, 0, 0);
  const parts = locateParts(ctx.getImageData(0, 0, w, h).data, w, h);
  return { image, parts };
}

export async function bindSheet(sheet: Awaited<ReturnType<typeof readSheet>>, name: string, fit: Fit, gaze: boolean) {
  const { layers, landmarks } = planRig(sheet.parts, fit);
  const manifest = {
    schema: "komarig/v1", id: crypto.randomUUID(), name: name.trim().slice(0, 48) || "Flow 初绑",
    width: W, height: H, createdWith: "nano-banana-3", landmarks, parts: [] as typeof layers[number]["part"][],
  };
  const files: Record<string, Uint8Array> = {};
  const texture = surface(W, H), cover = surface(W, H);
  const eyes = [sheet.parts.eyeL, sheet.parts.eyeR].map(box => {
    if (!gaze) return;
    const ctx = surface(box.w, box.h);
    ctx.drawImage(sheet.image, -box.x, -box.y);
    return splitEye(ctx.getImageData(0, 0, box.w, box.h).data, box.w, box.h);
  });
  for (const { key, part, target } of layers) {
    const src = sheet.parts[key];
    texture.clearRect(0, 0, W, H);
    texture.drawImage(sheet.image, src.x, src.y, src.w, src.h, target.x, target.y, target.w, target.h);
    if (part.role !== "eye_closed" && part.role !== "mouth_open") cover.drawImage(texture.canvas, 0, 0);
    manifest.parts.push(part);
    const eye = key === "eyeL" ? eyes[0] : key === "eyeR" ? eyes[1] : undefined;
    if (!eye || !eyes[0] || !eyes[1]) {
      files[part.file] = await encode(texture);
      continue;
    }
    const patch = surface(src.w, src.h);
    for (const channel of ["base", "iris", "mask"] as const) {
      patch.putImageData(new ImageData(eye[channel], src.w, src.h), 0, 0);
      texture.clearRect(0, 0, W, H);
      texture.drawImage(patch.canvas, target.x, target.y, target.w, target.h);
      const id = channel === "base" ? key : key + "_" + channel;
      const file = "parts/" + id + ".png";
      files[file] = await encode(texture);
      if (channel !== "base") manifest.parts.push({
        ...part, id, file, visible: channel === "iris", zIndex: part.zIndex + (channel === "iris" ? 1 : 2),
        name: part.name + (channel === "iris" ? "虹膜" : "裁剪蒙版"),
        role: channel === "mask" ? part.role : key === "eyeL" ? "eye_l_pupil" : "eye_r_pupil",
      });
    }
  }
  files["rig.model.json"] = strToU8(JSON.stringify(manifest));
  files["source.png"] = await encode(cover);
  return zipSync(files, { level: 1 });
}
