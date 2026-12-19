// Conservative front-facing eye split. Search for white sclera on BOTH
// sides of a darker central iris. Reject ambiguous / stylised eyes as a pair.
export function splitEye(data: Uint8ClampedArray, w: number, h: number) {
  if (w < 20 || h < 16 || data.length !== w * h * 4) return;
  const gaps: { left: number; right: number; min: number; max: number }[] = [];
  function white(i: number) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    return data[i + 3] > 195 && Math.min(r,g,b) > 148 && Math.max(r,g,b) - Math.min(r,g,b) < 42;
  }
  for (let y = Math.floor(h * .47); y < h * .73; y++) {
    const spans: [number, number][] = [];
    let start = -1;
    for (let x = 0; x <= w; x++) {
      if (x < w && white((y * w + x) * 4)) {
        if (start < 0) start = x;
      } else if (start >= 0) {
        if (x - start >= w * .045) spans.push([start, x - 1]);
        start = -1;
      }
    }
    if (spans.length < 2) continue;
    const [min, left] = spans[0], [right, max] = spans[spans.length - 1];
    if (left < w * .49 && right > w * .51 && right - left > .24 * w &&
        right - left < .58 * w && max - min > .55 * w) gaps.push({ left, right, min, max });
  }
  if (gaps.length < Math.max(4, h * .08)) return;
  function median(key: keyof typeof gaps[number]) {
    const values = gaps.map(gap => gap[key]).sort((a,b) => a - b);
    return values[Math.floor(values.length / 2)];
  }
  const left = median("left"), right = median("right");
  const cx = (left + right) / 2;
  const radius = (right - left) / 2;
  const lo = median("min"), hi = median("max");
  const mid = (lo + hi) / 2;
  if (Math.abs(cx - w / 2) > w * .17 || Math.abs(cx - mid) > w * .105) return;

  // Follow the opaque eye opening, excluding disconnected crease lines and
  // lower lashes. Estimate the upper rim from the dark-to-colour transition.
  const at = (x: number, y: number) => (y * w + x) * 4;
  const lum = (x: number, y: number) => {
    const i = at(x, y);
    return (data[i] + data[i + 1] + data[i + 2]) / 3;
  };
  const medianOf = (a: number[]) => a.sort((a,b) => a - b)[Math.floor(a.length / 2)];
  const centerY = Math.floor(h * .58);
  const tops: number[] = [], ends: number[] = [];
  for (let x = Math.ceil(cx - radius * .8); x <= cx + radius * .8; x++) {
    if (data[at(x, centerY) + 3] < 210) return;
    let end = centerY;
    while (end < h && data[at(x, end) + 3] > 175) end++;
    ends.push(end);
    for (let y = Math.floor(h * .24); y < h * .46; y++) {
      if (data[at(x, y) + 3] > 200 && lum(x, y) > 38 && lum(x, y) - lum(x, y - 3) > 14) {
        tops.push(y);
        break;
      }
    }
  }
  const roof = Math.round(Math.max(.28 * h, Math.min(.36 * h, tops.length > radius * .45 ? medianOf(tops) : h * .3)));
  const floor = medianOf(ends);
  if (floor - roof < h * .38) return;
  const lowerLine = ends.filter((end,i) =>
    lum(Math.ceil(cx - radius * .8) + i, end - 2) < 85).length > ends.length * .52;
  const lower = floor - (lowerLine ? Math.round(h * .05) : 1);
  const base = data.slice(), iris = new Uint8ClampedArray(data.length), mask = new Uint8ClampedArray(data.length);
  // Expand behind the lids, but never stretch a highlight or a lash across
  // the whole sprite. A curved border closes the iris below the lower lid.
  const cy = centerY - .09 * h;
  const ry = lower - cy + (lowerLine ? .105 : 0) * h;
  for (let x = lo; x <= hi; x++) {
    const u = (x - mid) / ((hi - lo) / 2);
    const dx = Math.abs(x - cx);
    const top = Math.round(roof + h * .19 * u * u);
    const bottom = Math.round(lower - h * .14 * Math.pow(u, 4));
    for (let y = top; y < bottom; y++) {
      const i = at(x, y);
      if (data[i + 3] < 200) continue;
      if (dx > radius + w * .035 && !white(i)) continue;
      mask.fill(255, i, i + 4);
      const t = Math.min(1, (y - top) / (h * .27));
      const value = Math.round(170 + 76 * t);
      base.set([value + 4, value, value, 255], i);
    }
    if (dx > radius + 2) continue;
    for (let y = 0; y < h; y++) {
      const i = at(x, y);
      const vertical = Math.abs((y - cy) / ry);
      if (vertical >= 1) continue;
      const edge = (radius + 1) * Math.sqrt(1 - vertical ** (lowerLine ? 2.35 : 2));
      const sy = Math.max(top, Math.min(bottom - 1, y));
      const sample = at(x, sy);
      if (data[sample + 3] < 195 || dx > edge || (dx > radius * .76 && white(sample) && lum(x, sy) > 158)) continue;
      if (y < top || y >= bottom) {
        const shade = Math.max(0, Math.min(1, (edge - dx) / 5, (ry - Math.abs(y - cy)) / 6));
        for (let c = 0; c < 3; c++) iris[i + c] = 30 + shade * (data[sample + c] - 30);
      } else {
        iris.set(data.subarray(sample, sample + 3), i);
      }
      iris[i + 3] = Math.round(255 * Math.min(1, (edge - dx) * .6));
    }
  }
  return { base, iris, mask };
}
