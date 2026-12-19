import { readFileSync } from "node:fs";
import { strFromU8, strToU8, zipSync } from "fflate";
import { expect, it } from "vitest";
import { projectKeyforms, revealOpacity, validKeyforms } from "./engine/turnKeyforms";
import { portraitTurn } from "./engine/portraitTurn";
import { calibratedZip, checkedRig } from "./inspection";
import type { TurnKeyforms } from "./types/rig";

const original = checkedRig(readFileSync("examples/komarig/asae.zip"));
const size = { width: 1000, height: 1000 };
const fixed = [0, 0, 0, 0, 1000, 1000, 1000];
const keys: TurnKeyforms = {
  head: [fixed, [400, 0, 0, 0, 500, 412, 603, 1000, 1000, 1000], [800, ...fixed.slice(1)]],
  neck: [fixed, [600, 250, 248, 253, 500, 480, 515, 750, 745, 754]],
  reveals: [{ id: "near", side: 1, start: 2, end: 18 }],
};

function withKeys(keyforms: unknown) {
  const manifest = JSON.parse(strFromU8(original.files["rig.model.json"]));
  manifest.id = "fitted-test";
  manifest.turnProfile = "portrait-v1";
  manifest.parts.push({ ...manifest.parts[0], id: "near", role: "custom", visible: false });
  manifest.portraitCalibration = { leftMask: "l_clip", rightMask: "r_clip", travel: .35, chin: .23,
    lip: .33, shortening: .14, fringe: .8, gaze: 0, ornamentSide: 0, keyforms };
  const files = { ...original.files, "rig.model.json": strToU8(JSON.stringify(manifest)) };
  return checkedRig(zipSync(files, { level: 0 }));
}

it("正脸恒等，左右定姿准确命中各自的测量点，眼睛和脸底共用投影", () => {
  for (const [angle, expected] of [[0, .5], [-30, .412], [30, .603]]) {
    const x = projectKeyforms(keys, size, angle);
    for (const role of ["head_base", "eye_l", "eye_l_pupil", "eye_closed", "mouth", "mouth_open", "custom"] as const) {
      expect(x(role, .5, .4)).toBeCloseTo(expected);
      expect(x(role, .5, .6)).toBeCloseTo((.5 + expected) / 2);
    }
    expect(x("back_hair", .5, .4)).toBe(.5);
    expect(x("skirt_front", .5, .4)).toBe(.5);
  }
  expect(projectKeyforms(keys, size, 30)("body", .5, .6)).toBeCloseTo(.515);
});

it("回正速度连续，两个方向都保留 30 到 45 的小幅行程", () => {
  const x = (angle: number) => projectKeyforms(keys, size, angle)("head_base", .5, .4);
  expect((x(.001) - x(0)) / .001).toBeCloseTo((x(0) - x(-.001)) / .001, 6);
  for (let i = -45; i < 45; i++) expect(x(i + 1)).toBeGreaterThan(x(i));
  expect(x(45) - x(30)).toBeLessThan(.009);
  expect(x(90)).toBe(x(45));
});

it("侧转补件只在所属方向渐显，另存后仍默认隐藏并保留标定", () => {
  const rig = withKeys(keys);
  const { model } = checkedRig(calibratedZip(rig, new Map(), !rig.model.hairPerspective));
  const calibration = model.portraitCalibration!;
  expect(calibration.keyforms).toEqual(keys);
  expect(model.parts.find(p => p.id === "near")?.visible).toBe(false);
  const x = portraitTurn(model, calibration, 30, 0).x;
  expect(x("face", 500 / model.width, 400 / model.height)).toBeCloseTo(603 / model.width);
  expect(revealOpacity(keys, "near", -30)).toBe(0);
  expect(revealOpacity(keys, "near", 0)).toBe(0);
  expect(revealOpacity(keys, "near", 10)).toBeCloseTo(.5);
  expect(revealOpacity(keys, "near", 30)).toBe(1);
  expect(revealOpacity(keys, "l_clip", 30)).toBe(0);
});

it("畸形行、翻折、蒙版或差分误用均拒绝，只回退至基础角色校准", () => {
  const { parts } = withKeys(keys).model;
  for (const head of [[fixed], [fixed, fixed], [fixed, [300, 1, 2]], [fixed, [150, 0, 0, 0, 10, 15, NaN]],
    [fixed, [150, 0, 0, 0, 200, 1, 210]], [fixed, [150, 0, 0, 0, 200, 201, 1001]]]) {
    expect(validKeyforms({ head }, 1000, 1000, parts)).toBe(false);
  }
  for (const id of ["l_clip", "near_missing", "alt_frame_1", "face"]) {
    expect(validKeyforms({ ...keys, reveals: [{ id, side: 1, start: 0, end: 25 }] }, 1000, 1000, parts)).toBe(false);
  }
  const { model } = withKeys({ ...keys, reveals: [null] });
  expect(model.turnProfile).toBe("portrait-v1");
  expect(model.portraitCalibration?.keyforms).toBeUndefined();
});
