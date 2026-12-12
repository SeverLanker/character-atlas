import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { hairWarp } from "./engine/hairWarp";
import { calibratedZip, checkedRig } from "./inspection";
import { splitEye } from "./flow-eye";

describe("原包保形与眼缘", () => {
  const source = checkedRig(readFileSync("examples/komarig/botanist.zip"));
  const { model } = source;
  const lm = model.landmarks;
  it("只写入透视开关，保留锚点、图层和封面", () => {
    expect(model.hairPerspective).toBe(false);
    const saved = checkedRig(calibratedZip(source, new Map(), true));
    expect(saved.model).toEqual({ ...model, hairPerspective: true });
    for (const [file, bytes] of Object.entries(source.files)) {
      if (file !== "rig.model.json") expect(Buffer.from(saved.files[file]).equals(bytes)).toBe(true);
    }
    expect(checkedRig(calibratedZip(saved, new Map(), false)).model).toEqual(model);
  });
  it("正面、脸底及五官不参与透视，同类发束按深度改变视差，侧发根固定", () => {
    const lock = model.parts.find(p => p.role === "twin_tail_l")!;
    expect(hairWarp(lock, lm, 0, 0)).toBeUndefined();
    for (const role of ["head_base","eye_l","eye_r_pupil","mouth","body"] as const) {
      expect(hairWarp({ ...lock, role }, lm, .6, .4)).toBeUndefined();
    }
    const front = hairWarp({ ...lock, depth: .8 }, lm, .6, .4)!;
    const back = hairWarp({ ...lock, depth: -.4 }, lm, .6, .4)!;
    expect(front.dx).toBeCloseTo(-2 * back.dx);
    expect(front.amount(lock.pivot.y)).toBe(0);
    expect(front.amount(lock.pivot.y + .2)).toBeGreaterThan(0);
  });
  it("虹膜保留高光，眼白无残留，遮罩避开睫毛，隐藏区不再拉成矩形", () => {
    const w = 100, h = 60, pixels = new Uint8ClampedArray(w*h*4);
    const index = (x: number, y: number) => (y*w+x)*4;
    for (let y = 12; y <= 50; y++) for (let x = 7; x < 93; x++) {
      const dark = y < 19 || ((x-50)**2 + (y-31)**2 < 21**2);
      pixels.set(dark ? [65,23,30,255] : [242,239,240,255], index(x,y));
    }
    pixels.set([255,255,255,255], index(53,29));
    const eye = splitEye(pixels,w,h)!;
    expect(eye.mask[index(50,14)+3]).toBe(0);
    expect(eye.mask[index(50,30)+3]).toBe(255);
    expect(eye.base[index(50,30)]).toBeGreaterThan(180);
    expect(eye.iris[index(53,29)]).toBe(255);
    expect(eye.iris[index(50,16)+3]).toBe(255);
    expect(eye.iris[index(50,59)+3]).toBe(0);
    pixels[index(50,34)+3] = 0;
    expect(splitEye(pixels,w,h)).toBeUndefined();
  });
});
