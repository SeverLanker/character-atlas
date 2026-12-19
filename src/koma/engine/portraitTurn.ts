import { projectKeyforms } from "./turnKeyforms";
import type { AvatarLandmarks, AvatarModel, PortraitCalibration, RigPart } from "../types/rig";

// Only opt in when the drawing and both clipping masks can support this rig.
// Unrecognised or incomplete metadata keeps the ordinary portrait path.
export function readPortraitCalibration(raw: unknown, lm: AvatarLandmarks, parts: RigPart[]): PortraitCalibration | undefined {
  if (!raw || typeof raw !== "object") return;
  const p = raw as Partial<PortraitCalibration>;
  const valid = (n: unknown, min: number, max: number): n is number =>
    typeof n === "number" && Number.isFinite(n) && n >= min && n <= max;
  const { leftEye: left, rightEye: right, mouth } = lm;
  if (!valid(right.x - left.x, .06, .46) || !valid(left.x, .04, .85) || !valid(right.x, .15, .96) ||
      !valid(left.y, .05, .85) || !valid(right.y, .05, .85) ||
      !valid(mouth.y - (left.y + right.y) * .5, .025, .35) || !valid(mouth.x, left.x, right.x)) return;
  if (!valid(p.travel, .25, .5) || !valid(p.chin, .12, p.travel) || !valid(p.lip, p.chin, p.travel + .08) ||
      !valid(p.shortening, .08, .26) || !valid(p.fringe, .45, 1.1) ||
      !valid(p.gaze, -.05, .05) || ![0, 1, -1].includes(p.ornamentSide ?? NaN)) return;
  const roles = new Map(parts.map(part => [part.id, part.role]));
  if (typeof p.leftMask !== "string" || roles.get(p.leftMask) !== "eye_l" ||
      typeof p.rightMask !== "string" || roles.get(p.rightMask) !== "eye_r") return;
  if (!["head_base", "eye_l_pupil", "eye_r_pupil", "mouth"].every(role =>
    parts.some(part => part.visible && part.role === role))) return;
  return p as PortraitCalibration;
}

function smooth(a: number, b: number, v: number) {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function interpolate(points: number[][], x: number) {
  for (let i = 1; i < points.length; i++) {
    const [end, b] = points[i];
    if (x < end) {
      const [start, a] = points[i - 1];
      return a + (b - a) * Math.max(0, (x - start) / (end - start));
    }
  }
  return points[points.length - 1][1];
}

// Local distances are measured in interocular widths and eye-to-lip heights.
// Project the painted face, lids, eyes and face overlays on the same surface.
export function portraitTurn(model: AvatarModel, c: PortraitCalibration, angle: number, pitch: number) {
  const { leftEye, rightEye, mouth } = model.landmarks;
  const cx = (leftEye.x + rightEye.x) * .5, cy = (leftEye.y + rightEye.y) * .5;
  const d = rightEye.x - leftEye.x, h = mouth.y - cy;
  const direction = Math.sign(angle);
  const t = Math.sin(Math.min(45, Math.abs(angle)) * Math.PI / 180) / Math.SQRT1_2;
  const b = Math.max(-1, Math.min(1, pitch / 12));
  const byId = new Map(model.parts.map(part => [part.id, part.role]));
  const project = c.keyforms && projectKeyforms(c.keyforms, model, angle);
  const near = c.travel + c.shortening * .5, far = c.travel - c.shortening * .5;
  const row = [[-1.43, 0], [-1.04, near * .43], [-.77, near * .92], [-.5, near],
    [-.24, near], [0, c.travel + .045], [.25, far + .075], [.5, far],
    [.77, far * .68], [1.12, far * .26], [1.5, 0]];
  const jaw = [[-1.18, 0], [-.83, .25], [-.55, .276], [-.22, c.chin * 1.1],
    [0, c.chin], [.46, .13], [.81, .055], [1.2, 0]];
  const socket = (side: number) => {
    const receding = side === direction ? t : 0;
    // The fitted eye socket already includes the bulk of the foreshortening.
    if (project) return { irisWidth: 1 - .025 * receding, irisHeight: 1 - .025 * receding };
    return { irisWidth: 1 - .14 * receding, irisHeight: 1 - .06 * receding };
  };
  return {
    left: socket(-1), right: socket(1), verticalTravel: 1 - .32 * t,
    lashTrim: () => 0,
    irisOffset: () => direction * t * d * c.gaze,
    x(id: string, u: number, v: number) {
      if (!t) return u;
      const role = byId.get(id);
      if (project) return project(role, u, v);
      if (role === "back_hair" || role?.startsWith("skirt")) return u;
      const x = (u - cx) / d * direction, y = (v - cy) / h;
      if (role === "body") {
        const neck = smooth(-.28, .43, -x) * (1 - smooth(.53, 1.45, Math.abs(x)));
        return u + d * direction * t * .22 * neck * (1 - smooth(1.28, 2.04, y));
      }
      let shift = interpolate(row, x);
      const side = Math.abs(x);
      const lower = c.lip + (c.chin - c.lip) * smooth(1, 1.53, y);
      const chin = smooth(.25, 1.47, y);
      shift += (interpolate(jaw, x) - shift) * chin;
      shift += .073 * (1 - smooth(.06, .45, side)) * (1 - smooth(0, .35, Math.abs(y - .65)));
      if (role === "mouth" || role === "mouth_open") {
        const local = (u - mouth.x) / d * direction;
        shift = lower - .2 * local - .48 * local * local;
      }
      const fringe = c.fringe + (1 - c.fringe) * smooth(-.68, -.1, y);
      shift *= fringe * smooth(-2.8, -.72, y);
      shift *= 1 - smooth(1.35, 1.84, y) * smooth(.24, .64, side);
      // Keep a round ornament on the temple and its pendant together.
      if (c.ornamentSide && (u - cx) * c.ornamentSide > 0) {
        const temple = smooth(.57, .94, side) * smooth(-2.5, -1.02, y) * (1 - smooth(-.67, -.23, y));
        const pendant = smooth(.76, .98, side) * smooth(-1, -.5, y) * (1 - smooth(1.35, 1.86, y));
        shift += ((c.ornamentSide === direction ? .125 : .19) - shift) * Math.max(temple, pendant);
      }
      return u + d * direction * t * shift * (1 - smooth(1.57, 2.5, y));
    },
    y(id: string, u: number, v: number) {
      if (!t) return v;
      const role = byId.get(id);
      if (role === "body" || role === "back_hair" || role?.startsWith("skirt")) return v;
      const x = (u - cx) / d * direction, y = (v - cy) / h;
      const side = smooth(-.72, .72, x) - .5;
      const tilt = side * (.018 + b * .094 - y * .052);
      const depth = -.06 * y * smooth(.13, .59, x) * (1 - smooth(.1, .6, y));
      return v + h * t * (tilt + depth) * smooth(-2, -.55, y) * (1 - smooth(1, 1.94, y));
    },
  };
}
