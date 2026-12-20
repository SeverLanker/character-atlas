import { describe, expect, it } from "vitest";
import { eyeAperture, eyeLidY, irisGazeOffset, smoothstep } from "./engine/live2dMath";
import { buildHeadWarpCage, evalHeadWarpCage, rotateIsotropic } from "./engine/live2dWarp";
import { portraitCalibrationOf, resolveLive2dTurn } from "./engine/live2dTurn";
import type { AvatarLandmarks, AvatarModel, RigParams } from "./types/rig";

const landmarks: AvatarLandmarks = {
  headPivot: { x: 0.5, y: 0.42 },
  headCenter: { x: 0.5, y: 0.28 },
  faceRadius: { rx: 0.16, ry: 0.18 },
  leftEye: { x: 0.4, y: 0.26, w: 0.08, h: 0.04 },
  rightEye: { x: 0.6, y: 0.26, w: 0.08, h: 0.04 },
  mouth: { x: 0.5, y: 0.36, w: 0.08, h: 0.03 },
  leftBrow: { x: 0.4, y: 0.22, w: 0.08 },
  rightBrow: { x: 0.6, y: 0.22, w: 0.08 },
  leftCheek: { x: 0.38, y: 0.32 },
  rightCheek: { x: 0.62, y: 0.32 },
  bustCenter: { x: 0.5, y: 0.62, w: 0.2, h: 0.12 },
  hairRootL: { x: 0.34, y: 0.18 },
  hairRootR: { x: 0.66, y: 0.18 },
  bangsRoot: { x: 0.5, y: 0.16 },
};

const params = {
  angleX: 12,
  angleY: -4,
} as RigParams;

function model(turnProfile?: AvatarModel["turnProfile"], portraitCalibration?: AvatarModel["portraitCalibration"]): AvatarModel {
  return {
    id: "rig",
    name: "rig",
    sourceImageUrl: "",
    width: 864,
    height: 1152,
    parts: [],
    landmarks,
    createdWith: "preset",
    createdAt: 0,
    turnProfile,
    portraitCalibration,
  };
}

describe("立绘渲染拆分后的纯逻辑", () => {
  it("smoothstep 与眨眼开合保持原有夹取", () => {
    expect(smoothstep(0, 1, -1)).toBe(0);
    expect(smoothstep(0, 1, 2)).toBe(1);
    expect(smoothstep(0, 1, 0.5)).toBe(0.5);
    expect(eyeAperture(1, 0)).toBeCloseTo(1);
    expect(eyeAperture(0, 0)).toBeCloseTo(0.08);
    expect(eyeAperture(1, -1)).toBeLessThan(eyeAperture(1, 0));
    expect(eyeAperture(1, 1)).toBeCloseTo(1);
  });

  it("下视时上睑跟随压低，虹膜下移保持在安全行程内，平视与上视不改开合", () => {
    const pivot = 0.4, open = 1;
    expect(eyeLidY(0.38, pivot, open, 0)).toBeCloseTo(0.38);
    expect(eyeLidY(0.42, pivot, open, 0)).toBeCloseTo(0.42);
    expect(eyeLidY(0.38, pivot, open, -1)).toBeGreaterThan(0.38);
    expect(eyeLidY(0.42, pivot, open, -1)).toBeCloseTo(0.42);
    expect(eyeLidY(0.38, pivot, 0, -1)).toBeGreaterThan(eyeLidY(0.38, pivot, 1, -1));
    const eye = { w: 0.08, h: 0.04 };
    expect(irisGazeOffset(eye, 0, 0)).toEqual([0, 0]);
    expect(irisGazeOffset(eye, 1, 0)[0]).toBeCloseTo(0.08 * 0.17);
    expect(irisGazeOffset(eye, 0, 1)[1]).toBeCloseTo(-0.04 * 0.13);
    expect(irisGazeOffset(eye, 0, -1)[1]).toBeCloseTo(0.04 * 0.12);
    expect(irisGazeOffset(eye, 0, -1)[1]).toBeLessThan(0.04 * 0.13);
    expect(irisGazeOffset(eye, 0, -0.75)[1]).toBeCloseTo(0.75 * 0.04 * 0.12);
  });

  it("零角度头部笼与各向同性旋转保持静止", () => {
    const cage = buildHeadWarpCage(landmarks, 0, 0, 0.62);
    const delta: [number, number] = [0, 0];
    evalHeadWarpCage(cage, landmarks.headCenter.x, landmarks.headCenter.y, delta);
    expect(delta[0]).toBeCloseTo(0);
    expect(delta[1]).toBeCloseTo(0);
    expect(rotateIsotropic(0.6, 0.3, 0.5, 0.4, 1, 0, 0.75)).toEqual([0.6, 0.3]);
  });

  it("portrait-v1 走通用校准，浅江常配置走专用路径，普通包不启用宽转头", () => {
    const calibration = {
      leftMask: "l_clip",
      rightMask: "r_clip",
      travel: 0.35,
      chin: 0.23,
      lip: 0.33,
      shortening: 0.14,
      fringe: 0.8,
      gaze: -0.01,
      ornamentSide: 0 as const,
    };
    expect(portraitCalibrationOf(model("portrait-v1", calibration))).toEqual(calibration);
    expect(portraitCalibrationOf(model("asae-45-v2"))).toBeUndefined();

    const portrait = resolveLive2dTurn(model("portrait-v1", calibration), params, calibration);
    expect(portrait.calibrated).toBeTruthy();
    expect(portrait.wide).toBe(portrait.calibrated);
    expect(portrait.wide?.x("face", 0.5, 0.3)).not.toBe(0.5);

    const asaeV2 = resolveLive2dTurn(model("asae-45-v2"), params, undefined);
    expect(asaeV2.calibrated).toBeTruthy();
    expect(asaeV2.wide).toBe(asaeV2.calibrated);

    const asaeV1 = resolveLive2dTurn(model("asae-45-v1"), params, undefined);
    expect(asaeV1.calibrated).toBeUndefined();
    expect(asaeV1.wide).toBeTruthy();

    const plain = resolveLive2dTurn(model(), params, undefined);
    expect(plain.calibrated).toBeUndefined();
    expect(plain.wide).toBeUndefined();
  });
});
