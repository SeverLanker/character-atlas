import { describe, expect, it, vi } from "vitest";
import { openKomaArchive } from "./archive";
import { checkSheetHeader, locateParts } from "./flow-atlas";
import { bindSheet, fitDefaults, planRig } from "./flow-rig";

function sample() {
  const data = new Uint8ClampedArray(300 * 300 * 4);
  function paint(x: number, y: number, w: number, h: number, alpha = 255) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) data[(j * 300 + i) * 4 + 3] = alpha;
  }
  paint(10, 10, 75, 75); paint(120, 12, 60, 76); paint(210, 8, 70, 70);
  paint(28, 110, 32, 65); paint(94, 108, 112, 96); paint(240, 110, 30, 65);
  for (const x of [10, 60, 110, 160]) paint(x, 240, 25, 10);
  paint(230, 219, 33, 8); paint(230, 265, 33, 16);
  return { paint, locate: () => locateParts(data, 300, 300) };
}

describe("Flow 拆件与初绑", () => {
  it("解码前拒绝错误类型、非方图与超大画布", () => {
    const data = new Uint8Array(33);
    expect(() => checkSheetHeader(data)).toThrow("PNG");
    data.set([137,80,78,71,13,10,26,10]);
    const view = new DataView(data.buffer);
    view.setUint32(16, 2048);
    view.setUint32(20, 2048);
    expect(() => checkSheetHeader(data)).not.toThrow();
    view.setUint32(16, 1024);
    expect(() => checkSheetHeader(data)).toThrow("1:1");
    view.setUint32(16, 32000);
    view.setUint32(20, 32000);
    expect(() => checkSheetHeader(data)).toThrow("3072");
  });
  it("跨格袖口仍属于上身，眼线与口型按约定成对分离", () => {
    const p = sample().locate();
    expect(p.body.x).toBeLessThanOrEqual(94);
    expect(p.body.x + p.body.w).toBeGreaterThanOrEqual(206);
    expect(p.body.y + p.body.h).toBeGreaterThanOrEqual(204);
    expect(p.left.x + p.left.w).toBeLessThan(p.body.x);
    expect(p.eyeL.x).toBeLessThan(p.eyeR.x);
    expect(p.lidL.x).toBeLessThan(p.lidR.x);
    expect(p.lip.y + p.lip.h).toBeLessThan(p.talk.y);
  });
  it("拒绝无透明度、粘连的左右眼或缺失的口型", () => {
    const opaque = sample(), joined = sample(), absent = sample();
    opaque.paint(0, 0, 300, 300);
    joined.paint(30, 240, 40, 8);
    absent.paint(230, 265, 33, 16, 0);
    expect(opaque.locate).toThrow("透明底");
    expect(joined.locate).toThrow("睁眼对");
    expect(absent.locate).toThrow("张嘴");
  });
  it("眼距和垂直偏移同步修改睁眼、闭眼、口型及锚点", () => {
    const p = sample().locate();
    const base = planRig(p, fitDefaults);
    const next = planRig(p, { ...fitDefaults, eyeGap: 110, eyeY: 13, mouthY: -8 });
    expect(base.layers).toHaveLength(12);
    expect(new Set(base.layers.map(l => l.part.file)).size).toBe(12);
    expect(next.landmarks.leftEye.x).toBeLessThan(base.landmarks.leftEye.x);
    for (const [i, { key, target, part }] of next.layers.entries()) {
      const dy = target.y - base.layers[i].target.y;
      expect(dy).toBe(/^(eye|lid)/.test(key) ? 13 : ["lip","talk"].includes(key) ? -8 : 0);
      expect(target.y).toBeGreaterThanOrEqual(0);
      expect(target.y + target.h).toBeLessThanOrEqual(1248);
      if (key === "eyeL" || key === "lidL") expect(part.pivot.x).toBe(next.landmarks.leftEye.x);
    }
  });
  it("默认保留窄脸和宽脸的宽高比，脸宽调整同时更新眼睛锚点", () => {
    const parts = sample().locate();
    for (const w of [60, 101, 129]) {
      parts.face = { ...parts.face, w, h: 100 };
      const { layers } = planRig(parts, fitDefaults);
      const { target } = layers.find(layer => layer.key === "face")!;
      expect(Math.abs(target.w / target.h - w / 100)).toBeLessThan(.002);
      expect(layers.every(({ target: t }) => t.x >= 0 && t.x + t.w <= 960)).toBe(true);
    }
    parts.face.w = 85;
    const adjusted = planRig(parts, { ...fitDefaults, faceWidth: 90 });
    expect(adjusted.landmarks.rightEye.x).toBeLessThan(planRig(parts, fitDefaults).landmarks.rightEye.x);
  });
  it("长直侧发的切口在刘海后，较高的发饰保留在前", () => {
    const parts = sample().locate();
    parts.left = { ...parts.left, w: 13, h: 80 };
    parts.right = { ...parts.right, w: 15, h: 96 };
    const { layers } = planRig(parts, fitDefaults);
    expect(layers.slice(-3).map(l => l.key)).toEqual(["left", "bangs", "right"]);
    expect(layers.at(-1)!.target.y).toBeLessThan(layers.at(-3)!.target.y);
  });
  it("写入完整清单，双眼可拆时生成两对虹膜和蒙版，任一眼不可拆则回退", async () => {
    // Exercise the real ZIP writer and reader. Only the canvas codec is stubbed.
    const png = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j1dsAAAAASUVORK5CYII="), c => c.charCodeAt(0));
    const parts = sample().locate();
    parts.eyeL.h = parts.eyeR.h = 24;
    const { w, h } = parts.eyeL;
    const pixels = new Uint8ClampedArray(w * h * 4).fill(255);
    for (let y = 0; y < h; y++) for (let x = 9; x < 19; x++) {
      const offset = 4 * (y * w + x);
      pixels.fill(0, offset, offset + 3);
    }
    let leftOnly = false;
    let read = 0;
    const ctx = {
      canvas: { toBlob: (cb: (blob: Blob) => void) => cb(new Blob([png])) },
      clearRect() {}, drawImage() {}, putImageData() {},
      getImageData: () => ({ data: leftOnly && read++ === 1 ? new Uint8ClampedArray(pixels.length) : pixels }),
    };
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => ctx }) });
    vi.stubGlobal("ImageData", class {});
    const sheet = { image: {} as HTMLImageElement, parts };
    try {
      const rig = async (track: boolean) => openKomaArchive(await bindSheet(sheet, "样例", fitDefaults, track)).model.parts;
      const split = await rig(true);
      expect(split).toHaveLength(16);
      expect(split.filter(p => p.role.endsWith("_pupil"))).toHaveLength(2);
      expect(split.filter(p => !p.visible).map(p => p.id)).toEqual(["eyeL_mask", "eyeR_mask"]);
      expect(await rig(false)).toHaveLength(12);
      leftOnly = true;
      expect(await rig(true)).toHaveLength(12);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
