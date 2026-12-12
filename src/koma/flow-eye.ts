// Conservative front-facing eye split. Search for white sclera on BOTH
// sides of a darker central iris. Reject ambiguous / stylised eyes as a pair.
export function splitEye(data: Uint8ClampedArray, w: number, h: number) {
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

  // Keep the eyelids on the base. Limit movement to the opening, with
  // a continuation behind the lids so vertical gaze doesn't reveal a seam.
  const base = data.slice(), iris = new Uint8ClampedArray(data.length), mask = new Uint8ClampedArray(data.length);
  for (let x = lo; x <= hi; x++) {
    const u = (x - mid) / ((hi - lo) / 2);
    const top = Math.round(h * (.355 + .21 * u * u));
    const bottom = Math.round(h * (.85 - .18 * u * u));
    for (let y = top; y < bottom; y++) {
      const i = (y * w + x) * 4;
      if (data[i + 3] < 185) continue;
      const t = (y - top) / (bottom - top);
      const value = Math.round(178 + 72 * Math.min(1, t * 2.6));
      base[i] = value + 3; base[i + 1] = value; base[i + 2] = value;
      mask[i] = mask[i + 1] = mask[i + 2] = mask[i + 3] = 255;
    }
    if (Math.abs(x - cx) > radius + w * .035) continue;
    for (let y = 0; y < h; y++) {
      const i = (y * w + x) * 4;
      const sample = (Math.max(top, Math.min(bottom - 1, y)) * w + x) * 4;
      iris.set(data.subarray(sample, sample + 4), i);
    }
  }
  return { base, iris, mask };
}
