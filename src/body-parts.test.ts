// @vitest-environment happy-dom
import { expect, it } from "vitest";
import { validateBodyImages } from "./body";
import { parts, splitSilhouette } from "./body-parts";

function figure() {
  const width = 120, height = 228;
  const data = new Uint8ClampedArray(width * height * 4);
  // 200 px tall with an asymmetric margin. Sleeves end above the wrists.
  for (let y = 0; y < 200; y++) {
    for (let x = -45; x <= 45; x++) {
      const d = Math.abs(x);
      if (d < 14 || (y >= 45 && y < 105 && d >= 30)) data[((y + 18) * width + x + 50) * 4 + 3] = 255;
    }
  }
  return { width, height, data } as ImageData;
}

it("按人物自身左右拆分，保留半透明边缘与留白，正面胸腹对应背面背部", () => {
  const source = figure();
  const index = (x: number, y: number) => (y + 18) * source.width + x + 50;
  source.data[4 * index(-46, 100) + 3] = 15;
  for (const side of ["front", "back"] as const) {
    const ids = splitSilhouette(source, side);
    const at = (x: number, y: number) => parts[ids[index(x, y)]];
    const sign = side === "front" ? 1 : -1;
    expect(at(0, 6)).toBe("头部");
    expect(at(0, 35)).toBe("颈部");
    expect(at(0, 55)).toBe(side === "front" ? "胸部" : "背部");
    expect(at(0, 78)).toBe(side === "front" ? "腹部" : "背部");
    expect(at(32 * sign, 75)).toBe("左臂");
    expect(at(-36 * sign, 100)).toBe("右手");
    expect(at(10 * sign, 142)).toBe("左腿");
    expect(at(-9 * sign, 190)).toBe("右脚");
    expect(at(22, 88)).toBe("");
    expect(at(-46, 100)).toBe(side === "front" ? "右手" : "左手");
    expect(ids.every((id, i) => !!id === !!source.data[4 * i + 3])).toBe(true);
  }
});

it("拒绝空画布、不透明底图和没有配套原画的分区", () => {
  const source = figure();
  for (const alpha of [0, 255]) {
    source.data.fill(alpha);
    expect(() => splitSilhouette(source, "front")).toThrow("透明背景");
  }
  for (const frontMap of ["../map.png", "mask.jpg", ""]) {
    expect(() => validateBodyImages({ front: "f.png", frontMap, back: "" })).toThrow("分区");
  }
  expect(() => validateBodyImages({ front: "", back: "", backMap: "b.png" })).toThrow("分区");
});
