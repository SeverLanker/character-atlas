import { readFileSync } from "node:fs";
import { strFromU8, strToU8, zipSync } from "fflate";
import { expect, it } from "vitest";
import { eyeLid, eyeY, followGaze } from "./engine/eyeLid";
import { eyeAperture, irisGazeOffset } from "./engine/live2dMath";
import { calibratedZip, checkedRig } from "./inspection";
import { createInitialPhysicsState, stepPhysics } from "./engine/physics";
import { inspectionPose } from "./inspection";

const source = checkedRig(readFileSync("examples/komarig/asae.zip"));
const eye = source.model.landmarks.leftEye;
function rig(upperLidFollow: unknown, irisDownTravel?: unknown) {
  const manifest = JSON.parse(strFromU8(source.files["rig.model.json"]));
  const data = strToU8(JSON.stringify({ ...manifest, upperLidFollow, irisDownTravel }));
  return checkedRig(zipSync({ ...source.files, "rig.model.json": data }, { level: 0 }));
}

it("reads an opt-in ratio, keeps it through calibration and falls back on malformed values", () => {
  const configured = rig(.18);
  expect(configured.model.upperLidFollow).toBe(.18);
  const saved = calibratedZip(configured, new Map(), !configured.model.hairPerspective);
  expect(checkedRig(saved).model.upperLidFollow).toBe(.18);
  expect(rig(0).model.upperLidFollow).toBe(0);
  for (const bad of [undefined, null, -.01, .36, "0.18"]) expect(rig(bad).model.upperLidFollow).toBeUndefined();
});

it("keeps neutral, upward, closed and unconfigured eyes unchanged", () => {
  for (const y of [-1, -.5, 0, 1]) for (const open of [0, .5, 1]) {
    const old = eyeLid(eye, open, y, undefined);
    const next = eyeLid(eye, open, y, .18);
    for (const point of [old.top, eye.y, old.bottom]) {
      expect(eyeY(point, old)).toBe(old.pivot + (point - old.pivot) * eyeAperture(open, y));
      if (!open || y >= 0) expect(eyeY(point, next)).toBe(eyeY(point, old));
    }
  }
});

it("moves the upper lash by up to 18% of eye height, fading with the blink and pinning the lower rim", () => {
  for (const open of [0, .25, .5, 1]) for (const down of [0, .5, 1, 2]) {
    const off = eyeLid(eye, open, -down, 0);
    const on = eyeLid(eye, open, -down, .18);
    for (const y of [on.top, on.top - eye.h]) {
      expect(eyeY(y, on) - eyeY(y, off)).toBeCloseTo(.18 * Math.min(down, 1) * open * eye.h, 10);
    }
    expect(eyeY(on.bottom, on)).toBe(eyeY(on.bottom, off));
    const max = eyeLid(eye, open, -down, .35);
    for (let i = -50; i < 50; i++) {
      const y = max.pivot + eye.h * i / 100;
      expect(eyeY(y + eye.h / 100, max)).toBeGreaterThan(eyeY(y, max));
    }
  }
});

it("smooths per player with the same response at different frame rates", () => {
  const p = inspectionPose(0, 0, false, false);
  for (const fps of [30, 60, 120]) {
    const state = createInitialPhysicsState();
    p.eyeBallY = 0;
    stepPhysics(state, p, 0, true);
    p.eyeBallY = -1;
    for (let i = 0; i < fps / 10; i++) stepPhysics(state, p, 1 / fps, true);
    expect(state.lidDown).toBeCloseTo(1 - Math.exp(-.1 / .06), 10);
  }
  expect(followGaze(1, 0, 0)).toBe(0);
  expect(followGaze(undefined, -1, .016)).toBe(1);
});

it("scales only downward gaze and preserves the independent lid setting on save", () => {
  const configured = rig(.18, .38);
  const saved = calibratedZip(configured, new Map(), !configured.model.hairPerspective);
  expect(checkedRig(saved).model).toMatchObject({ upperLidFollow: .18, irisDownTravel: .38 });
  for (const value of [0, .5]) expect(rig(undefined, value).model.irisDownTravel).toBe(value);
  for (const bad of [undefined, null, -.01, .51, "0.38"]) {
    expect(rig(.18, bad).model.irisDownTravel).toBeUndefined();
  }
  const size = { w: 41, h: 28 };
  for (const x of [-1, 0, 1]) {
    for (const y of [0, .5, 1]) expect(irisGazeOffset(size, x, y, .38)).toEqual(irisGazeOffset(size, x, y));
    expect(irisGazeOffset(size, x, -1)[1]).toBeCloseTo(3.64);
    expect(irisGazeOffset(size, x, -1, 0)[1]).toBe(0);
    for (const y of [-.5, -1]) {
      const [dx, dy] = irisGazeOffset(size, x, y, .38);
      expect(dx).toBeCloseTo(x * 6.97);
      expect(dy).toBeCloseTo(-y * 10.64);
    }
  }
});
