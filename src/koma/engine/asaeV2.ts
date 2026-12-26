import { asaeTurn } from "./asaeTurn";

// Asae front-03, drawing coordinates (900 × 1200). Each row is a set of
// keyforms, not a set of replacement images. Pitch offsets are residuals
// on top of the shared head cage. Positive pitch looks up.
// Left/right socket centres, vertical offsets, widths, then corrections
// to the projected nose, mouth, chin and fringe in the original rig.
type Key = [number, number, number, number, number, number, number, number, number, number];
const up: Key[] = [
  [318, 470, -11, -27, .72, .97, 19, 7, 12, 10],
  [366, 545, -21, -21, 1, 1, 0, 0, 0, 0],
  [422, 574, -27, -11, .97, .72, -19, -7, -12, -10],
];
const level: Key[] = [
  [316, 469, 2, -1, .75, 1, 21, 8, 12, 14],
  [331, 497, 1, -1, .86, 1.01, 13, 5, 9, 8],
  [349, 521, 0, 0, .95, 1.01, 6, 2, 3, 3],
  [369, 543, 0, 0, 1, 1, 0, 0, 0, 0],
  [391, 562, 0, 0, 1.01, .95, -6, -2, -3, -3],
  [414, 579, -1, 1, 1.01, .86, -13, -5, -9, -8],
  [440, 593, -1, 2, 1, .75, -21, -8, -12, -14],
];
const down: Key[] = [
  [322, 474, 13, 19, .76, .98, 23, 10, 19, 16],
  [370, 542, 17, 17, .99, .99, 0, 0, 0, 0],
  [435, 587, 19, 13, .98, .76, -23, -10, -19, -16],
];

function sample(row: Key[], t: number, column: number) {
  const i = Math.min(row.length - 2, Math.floor(t));
  const a = row[i][column], b = row[i + 1][column];
  const from = i === 0 ? b - a : (b - row[i - 1][column]) * .5;
  const to = i + 2 === row.length ? b - a : (row[i + 2][column] - a) * .5;
  const u = t - i;
  return a + u * (from + u * (3 * (b - a) - 2 * from - to + u * (2 * (a - b) + from + to)));
}

function smooth(t: number) {
  const s = Math.max(0, Math.min(1, t));
  return s * s * (3 - 2 * s);
}

// Each socket bends around its own centre. The lids, white and clipping
// mask share this space, while the iris texture is sampled separately.
function socket(origin: number, target: number, dy: number, width: number, side: number, yaw: number, pitch: number) {
  const far = Math.max(0, side * yaw);
  const height = 1 - .035 * Math.abs(yaw) - .09 * far - .05 * Math.abs(pitch);
  return {
    x(x: number) {
      const u = x - origin;
      return target + u * width - yaw * (.0011 + .0007 * far) * u * u;
    },
    y(x: number, y: number) {
      const u = x - origin, v = y - 462;
      const arc = Math.min(1, (u / 48) ** 2);
      const lid = smooth((484 - y) / 40);
      return 462 + dy + v * height + yaw * u * (.026 + .078 * pitch)
        + (1 - arc) * ((.7 - lid) * 3.2 * far - pitch * 2.1);
    },
    // Correct stretching of the iris inside the curved socket. A partial
    // blink narrows the aperture, without flattening the pupil or glint.
    irisWidth: 1 - .105 * far,
    irisHeight: height,
  };
}

export function asaeV2(angle: number, pitch: number) {
  const a = Math.max(-1, Math.min(1, angle / 45));
  const b = Math.max(-1, Math.min(1, pitch / 12));
  const original = asaeTurn(a * 45, b * 12);
  const key = (i: number) => {
    const mid = sample(level, 3 + a * 3, i);
    const high = sample(up, 1 + a, i), low = sample(down, 1 + a, i);
    return mid + .5 * b * ((high - low) + b * (high + low - 2 * mid));
  };
  const left = socket(369, key(0), key(2), key(4), -1, a, b);
  const right = socket(543, key(1), key(3), key(5), 1, a, b);
  const nose = key(6), lip = key(7), chin = key(8), fringe = key(9);
  const sidePin = smooth(Math.abs(angle) / 15);
  const lips = (y: number) => smooth((y - 548) / 21);
  const open = Math.abs(a), front = a === 0 && b === 0;
  // Both closed eyelids share a single mesh. Interpolate across the blank
  // gap so the two orbital curves never overlap above the nose.
  const bridge = {
    x(x: number) {
      const start = left.x(422);
      return start + (right.x(490) - start) * (x - 422) / 68;
    },
    y(x: number, y: number) {
      const start = left.y(422, y);
      return start + (right.y(490, y) - start) * (x - 422) / 68;
    },
  };
  function eye(id: string, x: number) {
    if (id === "lids") return x <= 422 ? left : x >= 490 ? right : bridge;
    switch (id) {
      case "l_eye": case "l_lash": case "l_clip": case "l_iris": case "l_brow": return left;
      case "r_eye": case "r_lash": case "r_clip": case "r_iris": case "r_brow": return right;
    }
  }
  return {
    ...original,
    left, right,
    verticalTravel: 1 - .42 * open,
    mouth(id: string, opening: number, opacity: number) {
      if (id !== "lip0" && id !== "lip1") return;
      // Both cels contain nose ink. The compressed speaking cel pulls its copy
      // down even at zero yaw. Only release it near full opening in front view.
      const pin = 1 - (1 - sidePin) * smooth((opening - .8) / .2);
      if (!pin) return;
      const mix = smooth((opening - .08) / .07);
      // Match the lower lip marks by mid-fade. Leave the nose and both endpoints intact.
      const fit = smooth((opening - .06) / .055) * (1 - smooth((opening - .15) / .09));
      return {
        closedMotion: 1 - pin,
        smileFit(v: number) { return fit * lips(v * 1200); },
        alpha(v: number) {
          const speech = mix * smooth((v * 1200 - 555) / 9);
          return opacity + pin * ((id === "lip0" ? 1 - speech : speech) - opacity);
        },
      };
    },
    irisOffset(id: string) {
      // Counter-rotate slightly to hold camera contact; the gaze controls
      // remain a separate input and can move in either direction.
      return original.irisOffset(id) - a * 2.3 / 900;
    },
    x(id: string, u: number, v: number) {
      if (front) return u;
      const x = u * 900, y = v * 1200;
      const orbit = eye(id, x);
      if (orbit) return orbit.x(x) / 900;
      const base = original.x(id, u, v);
      const offset = x - 456;
      let dx = 0;
      if (id === "face") {
        const weight = 1 - smooth((Math.abs(offset) - 15) / 121);
        dx = weight * (nose + (chin - nose) * smooth((y - 540) / 106));
      } else if (id === "lip0" || id === "lip1") {
        // The lip centre follows the cheek curve between the chin
        // and nose. Shorten the far half and wrap the near corner back.
        const local = x - 458;
        const wrap = a * (.0055 * local * local + 3 * smooth((y - 583) / 21));
        dx = nose + (lip - nose - wrap) * lips(y);
      } else if (id === "crown") {
        dx = fringe * smooth((y - 163) / 245) * (1 - smooth((Math.abs(offset) - 75) / 120));
      } else if (id === "lock0" || id === "lock1") {
        const near = id === "lock0" ? a > 0 : a < 0;
        // The flat edge at y=550 must stay behind the far cheek, even
        // while bowing. Let the near lock follow the jaw towards the collar.
        const towardJaw = 4 + 19 * smooth((y - 416) / 192);
        const inner = 1 - smooth((Math.abs(offset) - 134) / 77);
        const behindCheek = -6 + 23 * smooth((y - 452) / 70) * inner;
        dx = (near ? towardJaw : behindCheek) * a * (1 - smooth((y - 590) / 335));
      } else if (id === "ears" && offset * a < 0) {
        const local = offset + (a > 0 ? 211 : -190);
        dx = (local * .49 + 5 * Math.sign(a)) * open;
      }
      return base + dx / 900;
    },
    y(id: string, u: number, v: number) {
      if (front) return v;
      const x = u * 900, y = v * 1200;
      const orbit = eye(id, x);
      if (orbit) return orbit.y(x, y) / 1200;
      const base = original.y(id, u, v);
      if (id === "crown") return base - b * 14 * smooth((y - 160) / 241) / 1200;
      if (id === "ears") return base + b * 13 / 1200;
      if (id !== "face" && id !== "lip0" && id !== "lip1") return base;
      const chinWeight = smooth((y - 555) / 92);
      const lift = b * (20 - (b > 0 ? 5 : 16) * chinWeight);
      const lower = open * (3 - 6 * smooth((y - 541) / 102));
      const corner = id === "face" ? 0 : a * .074 * (x - 458) * lips(y);
      return base + corner / 1200 - (lift + lower) * smooth((y - 225) / 185) / 1200;
    },
  };
}
