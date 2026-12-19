import type { AvatarModel, PartRole, RigPart, TurnKeyforms } from "../types/rig";

// These sparse rows register the actual drawing to measured -30 and +30 views.
// Each view must preserve column order. Check all authored positions against the artwork bounds.
function validRows(rows: unknown, width: number, height: number) {
  if (!Array.isArray(rows) || rows.length < 2 || rows.length > 48) return false;
  let last = -1;
  for (const row of rows) {
    if (!Array.isArray(row) || row.length < 7 || row.length > 145 || row.length % 3 !== 1 ||
        !row.every(Number.isFinite) || row[0] <= last || row[0] < 0 || row[0] > height) return false;
    last = row[0];
    for (let i = 1; i < row.length; i += 3) {
      for (let k = i; k < i + 3; k++) {
        if (row[k] < 0 || row[k] > width) return false;
      }
      if (i === 1) continue;
      const span = row[i] - row[i - 3];
      if (span <= 0) return false;
      // Leave room for the extra 8.2% of travel at the inspection limit.
      for (const delta of [1, 2]) {
        const target = row[i + delta] - row[i + delta - 3];
        if (target < .1 * span || target > 4 * span) return false;
      }
    }
  }
  return true;
}

export function validKeyforms(keys: TurnKeyforms, width: number, height: number, parts: RigPart[]) {
  if (!keys || !validRows(keys.head, width, height)) return false;
  if (keys.neck !== undefined && !validRows(keys.neck, width, height)) return false;
  if (keys.rear !== undefined && !validRows(keys.rear, width, height)) return false;
  if (keys.reveals === undefined) return true;
  const ids = new Set<string>();
  if (!Array.isArray(keys.reveals) || keys.reveals.length > 12) return false;
  for (const layer of keys.reveals) {
    if (!layer || typeof layer.id !== "string" || (layer.side !== -1 && layer.side !== 1) || !Number.isFinite(layer.start) ||
        !Number.isFinite(layer.end) || layer.start < 0 || layer.end > 45 || layer.end <= layer.start ||
        ids.has(layer.id) || layer.id.startsWith("alt_") ||
        !parts.some(p => p.id === layer.id && !p.visible && p.role === "custom")) return false;
    ids.add(layer.id);
  }
  return true;
}

export function revealOpacity(keys: TurnKeyforms | undefined, id: string, angle: number) {
  const layer = keys?.reveals?.find(item => item.id === id);
  if (!layer) return 0;
  const t = Math.min(1, Math.max(0, (layer.side * angle - layer.start) / (layer.end - layer.start)));
  return t * t * (3 - 2 * t);
}

function projectRow(row: number[], x: number, side: number) {
  const last = row.length - 3;
  if (x <= row[1]) return row[1 + side] - row[1];
  for (let i = 4; i <= last; i += 3) {
    if (x > row[i]) continue;
    const t = (x - row[i - 3]) / (row[i] - row[i - 3]);
    return row[i - 3 + side] * (1 - t) + row[i + side] * t - x;
  }
  return row[last + side] - row[last];
}

export function projectKeyforms(keys: TurnKeyforms, model: Pick<AvatarModel, "width" | "height">, angle: number) {
  const { width, height } = model;
  const side = angle < 0 ? 1 : 2;
  // Keep some travel after the measured endpoint without extrapolating a narrow
  // far-side feature through its neighbour. At 30 the target is exact.
  const amount = Math.min(45, Math.abs(angle)) / 30;
  const weight = amount <= 1 ? amount * (1.18 - .18 * amount)
    : 1 + .082 * (1 - Math.exp(-10 * (amount - 1)));
  return (role: PartRole | undefined, u: number, v: number) => {
    const rows = role === "body" ? keys.neck : role === "back_hair" ? keys.rear : keys.head;
    if (!weight || !rows || role?.startsWith("skirt")) return u;
    const x = u * width, y = v * height;
    let i = 1;
    while (i < rows.length - 1 && rows[i][0] < y) i++;
    const a = rows[i - 1], b = rows[i];
    const t = Math.max(0, Math.min(1, (y - a[0]) / (b[0] - a[0])));
    let dx = (1 - t) * projectRow(a, x, side) + t * projectRow(b, x, side);
    // Match the left and right tangents through centre without blunting the
    // alignment at +/-15 and +/-30. The cross term vanishes at 10 degrees.
    if (amount < 1 / 3) {
      const opposite = (1 - t) * projectRow(a, x, 3 - side) + t * projectRow(b, x, 3 - side);
      dx -= .5 * (dx + opposite) * (1 - amount * 3) ** 2;
    }
    return u + weight * dx / width;
  };
}
