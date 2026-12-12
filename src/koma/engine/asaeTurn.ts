// Asae front-03. Author in the 900 × 1200 drawing space, never in texture
// pixels. Positive local x points toward the receding side of the face.
// Values are control lines on the original ArtMeshes, not replacement frames.
const centre = 456;
const face = [[-180, -149], [-148, -116], [-90, -47], [-38, 48], [0, 101], [42, 129], [90, 153], [150, 183], [180, 202]];
const jaw = [[-155, -127], [-102, -83], [-64, -19], [-20, 42], [0, 68], [20, 88], [65, 122], [111, 154], [155, 183]];
const fringe = [[-220, -179], [-165, -113], [-132, -76], [-85, -7], [0, 94], [74, 141], [126, 177], [182, 197], [222, 213]];

function ramp(a: number, b: number, value: number) {
  const t = Math.max(0, Math.min(1, (value - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function curve(points: number[][], x: number) {
  let i = 1;
  while (i < points.length - 1 && x > points[i][0]) i++;
  const [x0, a] = points[i - 1], [x1, b] = points[i];
  return a + (b - a) * (x - x0) / (x1 - x0);
}

function endpoint(id: string, x: number, y: number, sign: number) {
  switch (id) {
    case "face": {
      const chin = ramp(522, 647, y);
      const cheek = curve(face, x);
      const nose = 14 * (1 - ramp(0, 66, Math.abs(x))) * (1 - ramp(0, 48, Math.abs(y - 541)));
      return cheek + (curve(jaw, x) - cheek) * chin + nose;
    }
    case "lip0":
    case "lip1":
      return 85 + (x - sign * 2) * .78 + 26 * (1 - ramp(538, 571, y));
    case "ears":
      return x < 0 ? -164 + (x + (sign === 1 ? 211 : 190)) * 1.36 : 128 + (x - 190) * .55;
    case "crown":
      return x + (curve(fringe, x) - x) * ramp(142, 409, y);
    case "lock0":
    case "lock1": {
      const near = (id === "lock0") === (sign === 1);
      // The original lock includes a square patch that ends at cheek level.
      // Compress just this hidden margin as it crosses the near cheek.
      const edge = x + (sign === 1 ? 151 : 136);
      const nearX = -76 - 10 * ramp(501, 610, y) + Math.min(0, edge) + .06 * Math.max(0, edge);
      const target = near ? nearX : 182 + (x - (sign === 1 ? 136 : 151)) * .58;
      return x + (target - x) * (1 - .79 * ramp(522, 951, y));
    }
    case "rear":
      return x - 9 * (1 - ramp(390, 770, y));
    case "neck":
      return x + 10 * (1 - ramp(540, 591, y));
    case "l_eye": case "r_eye":
    case "l_iris": case "r_iris":
    case "l_lash": case "r_lash":
    case "l_clip": case "r_clip":
    case "l_brow": case "r_brow":
    case "lids":
      // Eye whites, masks, lash lines, pupils and closed lids share the
      // same projection. Keep the centre bridge monotone on the paired lid.
      return x < -28 ? -3 + (x + 86) * .99
        : x > 28 ? 135 + (x - 86) * .59 : 54.42 + (x + 28) * (46.36 / 56);
    default:
      return x;
  }
}

// Project a single, shared pose once per frame. The pitch cage and spring
// simulation still act on the original meshes. Keep zero yaw an identity.
export function asaeTurn(angle: number, pitch: number) {
  const sign = Math.sign(angle);
  const t = Math.sin(Math.min(45, Math.abs(angle)) * Math.PI / 180) / Math.SQRT1_2;
  return {
    x(id: string, u: number, v: number) {
      if (!t) return u;
      const x = (u * 900 - centre) * sign;
      return u + sign * (endpoint(id, x, v * 1200, sign) - x) * t / 900;
    },
    y(id: string, u: number, v: number) {
      if (!t || id === "uniform" || id === "neck" || id === "rear") return v;
      if (id === "ears") return v + t * 4 / 1200;
      // Perspective compresses the receding eye around the eye line. Blend
      // through the nose bridge and fade out at the scalp and under the chin.
      const x = (u * 900 - centre) * sign;
      const y = v * 1200;
      const side = ramp(-62, 62, x) - .5;
      const weight = ramp(260, 397, y) * (1 - ramp(522, 666, y));
      return v + t * weight * side * (pitch * .65 - (y - 462) * .085) / 1200;
    },
  };
}
