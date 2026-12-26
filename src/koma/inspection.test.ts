import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { zipSync } from "fflate";
import { calibratedZip, checkedRig, checkReplacement, inspectionIrisNotes, inspectionMotion, inspectionNotes, inspectionPose, irisMarginNotes, portraitLimit, poses } from "./inspection";
import { faceCamera } from "./inspection-render";

const sample = checkedRig(readFileSync("examples/komarig/asae.zip"));
describe("KomaRig 预检", () => {
  it("25 个姿态覆盖画幅台的跟随范围，回正不夹带风和表情", () => {
    expect(new Set(poses.map(({ x, y }) => x + "/" + y)).size).toBe(25);
    expect(poses[0]).toEqual({ x: -18, y: 12 });
    expect(poses[12]).toEqual({ x: 0, y: 0 });
    expect(poses[24]).toEqual({ x: 18, y: -12 });
    expect(inspectionPose(0, 0)).toMatchObject({ eyeLOpen: 1, eyeROpen: 1, mouthOpenY: 0, wind: 0, cheekBlush: 0 });
    expect(inspectionPose(9, -6, true, true)).toMatchObject({ eyeLOpen: 0, eyeROpen: 0, mouthOpenY: 1, eyeBallY: -6 / 16 });
    const camera = faceCamera(sample.model, 320, 320);
    expect(camera.zoom).toBeGreaterThan(1);
    expect(camera.panY).toBeGreaterThan(0);
  });
  it("首帧早于试播起点时保持正面，后续角度仍按时间推进", () => {
    expect(inspectionMotion(-.008)).toEqual(inspectionMotion(0));
    expect(inspectionMotion(.25).angleX).toBeLessThan(0);
  });
  it("连续试播经过四角、闭眼、开口，并回到起点", () => {
    [12, 0, 4, 24, 20, 12].forEach((index, step) => {
      expect(inspectionMotion(2 * step)).toMatchObject({ angleX: poses[index].x, angleY: poses[index].y });
    });
    expect(inspectionMotion(10.5).eyeLOpen).toBe(0);
    expect(inspectionMotion(11.25).mouthOpenY).toBeCloseTo(1);
    expect(inspectionMotion(12)).toEqual(inspectionMotion(0));
  });
  it("允许隐藏的眼眶遮罩，提示缺失的口型、闭眼和裁剪层", () => {
    const { model } = sample;
    expect(inspectionNotes(model)).toEqual([]);
    const parts = model.parts.filter(p => !["mouth_open", "eye_closed", "eye_l"].includes(p.role));
    expect(inspectionNotes({ ...model, parts }).join(" ")).toMatch(/闭眼.*口型.*画左虹膜/);
  });
  it("虹膜上沿缺少暗色余量或藏有浅色像素时给出下视警告", async () => {
    const paint = (width: number, height: number, fill: (x: number, y: number) => [number, number, number, number]) => {
      const data = new Uint8ClampedArray(width * height * 4);
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set(fill(x, y), (y * width + x) * 4);
      return { width, height, data };
    };
    const sclera = paint(20, 28, (_x, y) => y >= 16 && y <= 24 ? [240, 236, 230, 255] : [0, 0, 0, 0]);
    const short = paint(20, 28, (_x, y) => y >= 14 && y <= 24 ? [12, 10, 10, 255] : [0, 0, 0, 0]);
    const pale = paint(20, 28, (_x, y) => y >= 2 && y <= 24 ? (y < 16 ? [220, 210, 200, 255] : [12, 10, 10, 255]) : [0, 0, 0, 0]);
    const safe = paint(20, 28, (_x, y) => y >= 2 && y <= 24 ? [10, 8, 8, 255] : [0, 0, 0, 0]);
    expect(irisMarginNotes("画左", short, sclera).join(" ")).toMatch(/余量不足/);
    expect(irisMarginNotes("画右", pale, sclera).join(" ")).toMatch(/偏亮/);
    expect(irisMarginNotes("画左", safe, sclera)).toEqual([]);
    expect(await inspectionIrisNotes(sample.model, sample.files)).toEqual([]);
  });
  it("校准导出只替换指定纹理，不修改输入或隐藏层", () => {
    const { files, model } = sample;
    const path = model.parts[0].imageUrl;
    const bytes = files[model.parts[1].imageUrl];
    const packed = calibratedZip(sample, new Map([[path, { x: -1, y: 1, bytes }]]));
    const reopened = checkedRig(packed);
    expect(reopened.model).toEqual(model);
    expect(Object.keys(reopened.files)).toEqual(Object.keys(files));
    expect(Buffer.from(files[path]).equals(bytes)).toBe(false);
    for (const [name, data] of Object.entries(reopened.files)) {
      expect(Buffer.from(data).equals(name === path ? bytes : files[name])).toBe(true);
    }
  });
  it("拒绝超限文件和误选的对照包", () => {
    expect(() => checkedRig(new Uint8Array(portraitLimit + 1))).toThrow("12 MB");
    expect(() => checkedRig(zipSync({ "poses.png": new Uint8Array() }))).toThrow("单角色");
  });
  it("替换图层先核对 PNG 签名和纹理宽高", () => {
    const original = sample.files[sample.model.parts[0].imageUrl];
    expect(() => checkReplacement(original, original.slice())).not.toThrow();
    for (const offset of [0, 19, 23]) {
      const wrong = original.slice();
      wrong[offset] ^= 1;
      expect(() => checkReplacement(original, wrong)).toThrow("同尺寸");
    }
  });
});
