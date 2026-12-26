import { strToU8, zipSync } from "fflate";
import { decodeKomaImage } from "./archive";
import { createInitialPhysicsState } from "./engine/physics";
import type { Live2DWebGLRenderer } from "./engine/live2dRenderer";
import { checkReplacement, inspectionIrisNotes, inspectionNotes, inspectionPose, inspectionGrid, type Change, type RigSource } from "./inspection";
import type { AvatarModel } from "./types/rig";

async function pngBytes(canvas: HTMLCanvasElement) {
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("无法生成 PNG，请缩小画布后重试。");
  return new Uint8Array(await blob.arrayBuffer());
}

function surface(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("无法建立画布。");
  return ctx;
}

// Always start from the input PNG, even when reversing direction after a crop.
export async function moveTexture(source: RigSource, path: string, x: number, y: number, replacement?: Uint8Array<ArrayBuffer>) {
  if (replacement) checkReplacement(source.files[path], replacement);
  const original = await decodeKomaImage(replacement ?? source.files[path], path);
  if (x === 0 && y === 0) return { image: original, change: replacement ? { x, y, bytes: replacement, replacement } : null };
  if (Math.abs(x) >= original.naturalWidth || Math.abs(y) >= original.naturalHeight) {
    throw new Error("移动量超出纹理尺寸。");
  }
  const ctx = surface(original.naturalWidth, original.naturalHeight);
  ctx.drawImage(original, x, y);
  const bytes = await pngBytes(ctx.canvas);
  return { image: await decodeKomaImage(bytes, path), change: { x, y, bytes, replacement } };
}

export function faceCamera(model: AvatarModel, width: number, height: number) {
  const { headCenter, faceRadius } = model.landmarks;
  const mw = model.width, mh = model.height;
  const scale = Math.min(width / mw, height / mh) * .92;
  const zoom = Math.min(8, Math.max(1, .33 / (scale * Math.max(faceRadius.rx * mw / width, faceRadius.ry * mh / height))));
  return { zoom, panX: (.5 - headCenter.x) * mw * scale * zoom / width, panY: (.5 - headCenter.y) * mh * scale * zoom / height };
}

export async function inspectionPack(renderer: Live2DWebGLRenderer, canvas: HTMLCanvasElement, model: AvatarModel, changes: Map<string, Change>, files: Record<string, Uint8Array> = {}) {
  const cell = 320;
  const { columns, poses } = inspectionGrid(model.turnProfile);
  const ctx = surface(columns * cell, 5 * cell);
  const camera = faceCamera(model, cell, cell);
  const physics = createInitialPhysicsState();
  renderer.resize(cell, cell, 1);
  ctx.font = "16px monospace";
  // Copy each WebGL frame synchronously, before the back buffer is discarded.
  poses.forEach(({ x, y }, i) => {
    renderer.render(model, inspectionPose(x, y, false, false, model.turnProfile), physics, camera, { showMesh: false, highlightedPartId: null });
    const left = i % columns * cell, top = Math.floor(i / columns) * cell;
    ctx.fillStyle = i % 2 ? "#e3e8e5" : "#f5f5ee";
    ctx.fillRect(left, top, cell, cell);
    ctx.drawImage(canvas, left, top);
    ctx.fillStyle = "#1e3934";
    ctx.fillRect(left, top + cell - 26, cell, 26);
    ctx.fillStyle = "#ffffff";
    ctx.fillText("X " + x + "   Y " + y, left + 12, top + cell - 8);
  });
  const report = {
    name: model.name, width: model.width, height: model.height,
    notes: [...inspectionNotes(model), ...await inspectionIrisNotes(model, files, changes)], poses, turnProfile: model.turnProfile, hairPerspective: !!model.hairPerspective,
    layers: model.parts.map(({ id, name, role, visible, imageUrl, zIndex }) => {
      const delta = changes.get(imageUrl);
      return { id, name, role, visible, file: imageUrl, zIndex, replaced: !!delta?.replacement, dx: delta?.x ?? 0, dy: delta?.y ?? 0 };
    }),
  };
  return zipSync({
    "poses.png": await pngBytes(ctx.canvas),
    "inspection.json": strToU8(JSON.stringify(report, null, 2)),
    "review.txt": strToU8("按画面左右读图。中格为正面，横向 X、纵向 Y 为叙册驱动参数。固定风、呼吸和物理，睁眼闭口。\n"
      + "逐角检查瞳孔裁剪、耳侧发根、下颌与颈部、衣领和前后遮挡。回到连续试播检查眨眼、口型、饰品回弹。\n"
      + "转交修图时标记格子 X/Y 和图层 file。仅修该层，在原尺寸透明画布上原位补足被遮挡部分，保留其他层与锚点。\n"
      + "dx/dy 是本次对原 PNG 的像素平移，向右、向下为正。此包供对照，导入请用单角色 ZIP。"),
  }, { level: 1 });
}
