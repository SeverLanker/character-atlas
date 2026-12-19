import type { AvatarLandmarks, PartRole, RigPart } from "../types/rig";

const fallback: Partial<Record<PartRole, number>> = {
  back_hair: -.55, front_hair: .42, twin_tail_l: .34, twin_tail_r: .34, accessory: .36,
};

// Additional parallax after the common warp, before roll. Legacy rigs often
// supply zero depth on every part. Bind each lock near its own root.
export function hairWarp(part: RigPart, lm: AvatarLandmarks, ax: number, ay: number) {
  const role = part.role;
  const defaultZ = fallback[role];
  if (typeof defaultZ !== "number" || (!ax && !ay)) return;
  const z = Math.min(1, Math.max(-1, part.depth || defaultZ));
  const side = role === "twin_tail_l" || role === "twin_tail_r";
  const rx = lm.faceRadius.rx;
  const lateral = Math.min(1, Math.max(-1, (part.pivot.x - lm.headCenter.x) / Math.max(rx, .04)));
  const span = Math.max(.04, lm.faceRadius.ry);
  return {
    pivot: part.pivot.x,
    dx: ax * z * rx * .16,
    dy: -ay * z * span * .085,
    scaleX: -ax * lateral * Math.abs(z) * .19 - ax * ax * .035,
    amount(y: number) {
      const t = Math.max(0, Math.min(1, (y - part.pivot.y) / span));
      if (role === "accessory") return .35;
      if (role === "back_hair") return 1 - .62 * t;
      return (side ? 0 : .2) + .8 * t * t * (3 - 2 * t);
    },
  };
}
