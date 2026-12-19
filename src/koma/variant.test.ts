import { expect, it } from "vitest";
import { variantTrack } from "./variant";
import type { RigPart } from "./types/rig";

it("plays only opted-in layers and restarts on reentry", () => {
  const parts = ["alt_layer_color", "alt_frame_a", "alt_frame_b", "hair"].map(id =>
    ({ id, visible: false, name: "variant" } as RigPart));
  expect(variantTrack(parts.slice(3))).toBeUndefined();
  const track = variantTrack(parts)!;
  const visible = () => parts.filter(p => p.visible).map(p => p.id);
  track.update(true, 10);
  expect(visible()).toEqual(["alt_layer_color", "alt_frame_a"]);
  track.update(true, 10.1);
  expect(visible()).toEqual(["alt_layer_color", "alt_frame_b"]);
  track.update(false, 11);
  expect(visible()).toEqual([]);
  track.update(true, 12);
  expect(visible()).toEqual(["alt_layer_color", "alt_frame_a"]);
});
