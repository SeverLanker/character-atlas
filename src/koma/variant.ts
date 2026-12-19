import type { RigPart } from "./types/rig";

// Optional v1 extension. Keep alternate layers hidden for older players.
export function variantTrack(parts: RigPart[]) {
  const layers = parts.filter(p => !p.visible && /^alt_(layer|frame)_/.test(p.id));
  const frames = layers.filter(p => p.id.startsWith("alt_frame_"));
  const stills = layers.filter(p => p.id.startsWith("alt_layer_"));
  const label = stills[0]?.name;
  if (typeof label !== "string" || !label.trim()) return;
  let start = -1;
  return {
    label: label.slice(0, 24),
    update(enabled: boolean, time: number) {
      if (!enabled) start = -1;
      else if (start < 0) start = time;
      for (const layer of stills) layer.visible = enabled;
      const frame = Math.floor((time - start) * 12) % frames.length;
      frames.forEach((part, i) => { part.visible = enabled && frame === i; });
    },
  };
}
