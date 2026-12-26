import { createInitialPhysicsState, stepPhysics } from "./engine/physics";
import { smoothstep } from "./engine/live2dMath";
import { inspectionPose } from "./inspection";
import type { AvatarModel, RigParams } from "./types/rig";

type Profile = AvatarModel["turnProfile"];
export type Gaze = { x: number; y: number };
export type Expression = { gaze?: Gaze; open: number; mouth: number };

export function withExpression(pose: RigParams, { gaze, open, mouth }: Expression): RigParams {
  return {
    ...pose, eyeLOpen: open, eyeROpen: open, mouthOpenY: mouth,
    eyeBallX: gaze?.x ?? pose.eyeBallX, eyeBallY: gaze?.y ?? pose.eyeBallY,
  };
}

export const rehearsalFps = 60;
export const rehearsalFrames = 12 * rehearsalFps;

export function dailyYaw(profile?: Profile) {
  return profile ? 30 : 18;
}

// Same poses drive the eye contact sheet and the shortcuts in the inspector.
export const eyeChecks = [
  { name: "平视", x: 0, y: 0, open: 1 },
  { name: "半下视", x: 0, y: -.5, open: 1 },
  { name: "下视", x: 0, y: -1, open: 1 },
  { name: "左下视", x: -1, y: -1, open: 1 },
  { name: "右下视", x: 1, y: -1, open: 1 },
  { name: "上视", x: 0, y: 1, open: 1 },
  { name: "下视半闭", x: 0, y: -1, open: .5 },
  { name: "完全闭眼", x: 0, y: -1, open: 0 },
] as const;

export function eyeGrid(profile?: Profile) {
  const yaw = dailyYaw(profile);
  return eyeChecks.flatMap(check => [-yaw, 0, yaw].map(angleX => ({
    angleX, label: check.name, eyeBallX: check.x, eyeBallY: check.y, open: check.open,
  })));
}

// Each key lasts a second. Ease into the next check, leaving time to inspect
// the exposed upper iris, including on models that normally look at the camera.
const eyePath = [
  [0, 0, 0, 1], [0, 0, -.5, 1], [0, 0, -1, 1], [-1, -1, -1, 1],
  [-1, 0, -1, .5], [-1, 0, 0, 1], [0, 0, 1, 1], [1, 0, 0, 1],
  [1, 1, -1, 1], [1, 0, -1, .5], [0, 0, -1, 1], [0, 0, -1, 0], [0, 0, 0, 1],
];

export function eyeMotion(seconds: number, profile?: Profile) {
  const time = Math.max(0, seconds) % 12;
  const i = Math.floor(time);
  const t = (1 - Math.cos(Math.min(1, (time - i) / .78) * Math.PI)) / 2;
  const [yaw, x, y, open] = eyePath[i].map((a, j) => a + (eyePath[i + 1][j] - a) * t);
  const pose = inspectionPose(yaw * dailyYaw(profile), 0, false, false, profile);
  return withExpression(pose, { gaze: { x, y }, open, mouth: 0 });
}

// A fixed step makes the hair and lid state at a given frame reproducible.
// Advance in place during playback. Rewind replays at most 12 s of physics,
// without allocating hundreds of snapshots or redrawing intermediate frames.
export function rehearsal(sample: (seconds: number) => RigParams) {
  let frame = -1;
  let physics = createInitialPhysicsState();
  let params: RigParams;
  return (requested: number) => {
    const target = Math.min(rehearsalFrames, Math.max(0, Math.round(requested))) % rehearsalFrames;
    if (target < frame) {
      frame = -1;
      physics = createInitialPhysicsState();
    }
    while (frame < target) {
      frame++;
      params = sample(frame / rehearsalFps);
      stepPhysics(physics, params, frame === 0 ? 0 : 1 / rehearsalFps, true);
    }
    // The posing loop repeats every 12 s, but spring velocities and gusts do
    // not. Ease the displayed offsets to rest for the seam, without feeding
    // damped values back into the integrator or changing normal playback.
    const distance = Math.min(frame, rehearsalFrames - frame);
    const weight = smoothstep(0, rehearsalFps * .6, distance);
    if (weight === 1) return { params, physics };
    const eased = structuredClone(physics);
    for (const spring of [eased.hairL, eased.hairR, eased.bangs, eased.backHair, eased.accessory, eased.skirtFront, eased.skirtBack]) {
      spring.angle *= weight;
    }
    eased.bust.offsetX *= weight;
    eased.bust.offsetY *= weight;
    eased.lidDown = (eased.lidDown ?? 0) * weight;
    return { params: { ...params, wind: params.wind * weight }, physics: eased };
  };
}
