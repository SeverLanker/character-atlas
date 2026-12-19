import { readFileSync } from "node:fs";
import { strFromU8, strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { turnSettings } from "./defaults";
import { portraitTurn, readPortraitCalibration } from "./engine/portraitTurn";
import { calibratedZip, checkedRig, inspectionGrid, inspectionMotion, inspectionPose } from "./inspection";

const original = checkedRig(readFileSync("examples/komarig/asae.zip"));
const { landmarks: lm, parts } = original.model;
const profile = "portrait-v1";
const calibration = {
  leftMask: "l_clip", rightMask: "r_clip", travel: .35, chin: .23, lip: .33,
  shortening: .14, fringe: .8, gaze: -.01, ornamentSide: 0,
} as const;

function archive(config: unknown, turnProfile = profile) {
  const base = JSON.parse(strFromU8(original.files["rig.model.json"]));
  const manifest = { ...base, id: "another-portrait", portraitCalibration: config, turnProfile };
  return checkedRig(zipSync({ ...original.files, "rig.model.json": strToU8(JSON.stringify(manifest)) }, { level: 0 }));
}

describe("独立角色转头校准", () => {
  it("按配置启用，另存时保留锚点、眼眶和原图层", () => {
    const rig = archive(calibration);
    expect(rig.model.turnProfile).toBe(profile);
    const saved = checkedRig(calibratedZip(rig, new Map(), !rig.model.hairPerspective));
    expect(saved.model.portraitCalibration).toEqual(calibration);
    expect(saved.model.turnProfile).toBe(profile);
    expect(saved.model.parts).toEqual(parts);
    expect(saved.model.landmarks).toEqual(lm);
    expect(archive(calibration, "other").model.turnProfile).toBeUndefined();
    expect(archive({ ...calibration, leftMask: "r_clip" }).model.turnProfile).toBeUndefined();
    expect(original.model.turnProfile).toBeUndefined();
  });

  it("蒙版、虹膜、锚点或数值异常时沿用普通绑定", () => {
    for (const bad of [{ leftMask: "" }, { rightMask: "r_iris" }, { shortening: .4 }, { travel: NaN },
      { lip: .18 }, { chin: -.5 }, { ornamentSide: 2 }, { gaze: .1 }, { fringe: "1" }]) {
      expect(readPortraitCalibration({ ...calibration, ...bad }, lm, parts)).toBeUndefined();
    }
    expect(readPortraitCalibration(calibration, { ...lm, leftEye: lm.rightEye }, parts)).toBeUndefined();
    expect(readPortraitCalibration(calibration, { ...lm, mouth: lm.leftEye }, parts)).toBeUndefined();
    expect(readPortraitCalibration(calibration, lm, parts.filter(p => p.role !== "eye_r_pupil"))).toBeUndefined();
  });

  it("正脸不变，远眼收窄，开闭口同向位移，后发和衣摆保持稳定", () => {
    const neutral = portraitTurn(original.model, calibration, 0, 0);
    for (const { id } of parts) {
      expect(neutral.x(id, .35, .41)).toBe(.35);
      expect(neutral.y(id, .35, .41)).toBe(.41);
    }
    const d = lm.rightEye.x - lm.leftEye.x;
    const y = (lm.leftEye.y + lm.rightEye.y) / 2;
    for (const sign of [-1, 1]) {
      const turn = portraitTurn(original.model, calibration, sign * 45, 12);
      const left = turn.x("l_eye", lm.leftEye.x, y), right = turn.x("r_eye", lm.rightEye.x, y);
      expect((right - left) / d).toBeCloseTo(1 - calibration.shortening);
      expect((sign > 0 ? turn.right : turn.left).irisWidth).toBeLessThan(1);
      for (const id of ["lip0", "lip1"]) {
        expect(turn.x(id, lm.mouth.x, lm.mouth.y)).toBeCloseTo(lm.mouth.x + sign * d * calibration.lip);
      }
      expect(turn.x("rear", .42, .4)).toBe(.42);
      expect(turn.x("uniform", .5, .9)).toBe(.5);
    }
  });

  it("保留中性注视、日常 30 和预检 45，两侧均可闭眼和开口", () => {
    expect(inspectionGrid(profile).poses).toHaveLength(35);
    for (const dir of [-1, 1]) {
      expect(turnSettings(profile).liveYaw(dir, 0)).toBe(30 * dir);
      expect(inspectionPose(dir * 45, 12, true, true, profile)).toMatchObject({
        eyeBallX: 0, eyeBallY: 0, eyeLOpen: 0, eyeROpen: 0, mouthOpenY: 1,
      });
    }
    expect(inspectionMotion(2, profile).angleX).toBe(-45);
    expect(inspectionMotion(4, profile).angleX).toBe(45);
    expect(inspectionMotion(1.92, profile).eyeLOpen).toBe(0);
    expect(inspectionMotion(4.16, profile).eyeLOpen).toBe(0);
  });
});
