import type { RigParams, AvatarLandmarks, AvatarModel } from "./types/rig";

const gazeY = (y: number) => y / 16;
// Preserve the original pointer response near centre. At either edge
// the cubic reaches ±30 with zero slope. Inspection uses the full grid.
function wideLiveYaw(pointer: number) {
  const x = Math.max(-1, Math.min(1, pointer));
  return 15 * x * (3 - x * x);
}

const standardTurn = { liveYaw: (x: number, t: number) => 18 * x + Math.sin(t * .9) * 2, gazeY, gaze: (x: number) => x / 22 } as const;
// Once the head turns, the eyes need only a small additional excursion.
// Manual gaze remains independent of automatic head following.
const wideTurn = { liveYaw: wideLiveYaw, gazeY, gaze: (x: number) => .32 * Math.tanh(x / 18) } as const;

const cameraTurn = { liveYaw: wideLiveYaw, gazeY: () => 0, gaze: () => 0 } as const;

export function cameraGaze(profile: AvatarModel["turnProfile"]) {
  return profile === "asae-45-v2" || profile === "portrait-v1";
}

export function hasIndependentGaze(model: AvatarModel) {
  return model.parts.some(p => p.visible && p.opacity > .005 && (p.role === "eye_l_pupil" || p.role === "eye_r_pupil"));
}

// Use the same gaze curve in live playback, preset poses and exports.
export function turnSettings(profile: AvatarModel["turnProfile"]) {
  if (cameraGaze(profile)) return cameraTurn;
  return profile === "asae-45-v1" ? wideTurn : standardTurn;
}

export const DEFAULT_RIG_PARAMS: RigParams = {
  angleX: 0,
  angleY: 0,
  angleZ: 0,
  eyeLOpen: 1,
  eyeROpen: 1,
  eyeBallX: 0,
  eyeBallY: 0,
  browY: 0,
  mouthOpenY: 0,
  cheekBlush: 0.18,
  bodyAngleX: 0,
  bodyAngleZ: 0,
  breath: 0,
  physicsStrength: 1.0,
  bustPhysics: 0.35,
  hairPhysics: 0.65,
  wind: 0.35,
};


export const DEFAULT_LANDMARKS: AvatarLandmarks = {
  headPivot: { x: 0.5, y: 0.54 },
  headCenter: { x: 0.5, y: 0.37 },
  faceRadius: { rx: 0.145, ry: 0.155 },
  leftEye: { x: 0.425, y: 0.375, w: 0.088, h: 0.056 },
  rightEye: { x: 0.575, y: 0.375, w: 0.088, h: 0.056 },
  mouth: { x: 0.5, y: 0.468, w: 0.062, h: 0.038 },
  leftBrow: { x: 0.425, y: 0.328, w: 0.082 },
  rightBrow: { x: 0.575, y: 0.328, w: 0.082 },
  leftCheek: { x: 0.395, y: 0.425 },
  rightCheek: { x: 0.605, y: 0.425 },
  bustCenter: { x: 0.5, y: 0.69, w: 0.3, h: 0.2 },
  hairRootL: { x: 0.33, y: 0.19 },
  hairRootR: { x: 0.67, y: 0.19 },
  bangsRoot: { x: 0.5, y: 0.16 },
};
