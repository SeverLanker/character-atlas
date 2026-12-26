import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { openKomaArchive } from "./archive";
import { DEFAULT_RIG_PARAMS } from "./defaults";
import { asaeV2 } from "./engine/asaeV2";
import { computePartDeformation } from "./engine/live2dDeform";
import type { LoadedPartGPU } from "./engine/live2dMesh";
import { buildHeadWarpCage } from "./engine/live2dWarp";
import { createInitialPhysicsState } from "./engine/physics";
import type { AvatarModel, RigPart } from "./types/rig";

const asae = openKomaArchive(readFileSync("examples/komarig/asae.zip")).model;
const botanist = openKomaArchive(readFileSync("examples/komarig/botanist.zip")).model;

// Exercise the same layer and per-vertex alpha multiplication as the renderer.
function sample(model: AvatarModel, role: "mouth" | "mouth_open", opening: number, angle?: number, opacity = 1) {
  const part: RigPart = { ...model.parts.find(p => p.role === role)!, opacity };
  const lm = model.landmarks;
  // The lower lip strokes in the two Asae textures sit on different rows.
  const stroke = (role === "mouth" ? 835 : 840) / 1680;
  const gpu = {
    basePos: Float32Array.of(lm.mouth.x, lm.mouth.y, lm.mouth.x, 540 / 1200, lm.mouth.x, stroke),
    deformedPos: new Float32Array(6),
    vertexAlphas: Float32Array.of(1, 1, 1),
  } as LoadedPartGPU;
  const result = computePartDeformation(
    gpu, part, lm, { ...DEFAULT_RIG_PARAMS, angleX: angle ?? 0, mouthOpenY: opening },
    createInitialPhysicsState(), buildHeadWarpCage(lm, 0, 0, .62), model.width / model.height,
    false, undefined, angle === undefined ? undefined : asaeV2(angle, 0),
  );
  return { lip: result.opacity * gpu.vertexAlphas[0], nose: result.opacity * gpu.vertexAlphas[1], strokeY: gpu.deformedPos[5] };
}

describe("口型交接", () => {
  it("普通绑定与 V2 从闭口到开口始终有清晰的一层，原有图层透明度仍生效", () => {
    for (const model of [botanist, asae]) {
      for (const angle of model === asae ? [undefined, -30, -15, 0, 7.5, 15, 30] : [undefined]) {
        let previous = 0;
        for (const opening of [0, .05, .08, .1, .115, .13, .15, .18, .24, .5, 1]) {
          const closed = sample(model, "mouth", opening, angle).lip;
          const open = sample(model, "mouth_open", opening, angle).lip;
          expect(open + closed).toBeCloseTo(1);
          expect(open).toBeGreaterThanOrEqual(previous);
          expect(sample(model, "mouth_open", opening, angle, .4).lip).toBeCloseTo(.4 * open);
          if (opening === 0 || opening === 1) expect(open).toBe(opening);
          previous = open;
        }
      }
    }
  });

  it("浅江常 V2 在正面和侧转时固定微笑层鼻尖，普通包不按图层 ID 套用该规则", () => {
    for (const angle of [-45, -15, -5, 0, 5, 15, 45]) {
      for (const opening of [.1, .115, .13, .24, .5, .8]) {
        expect(sample(asae, "mouth", opening, angle).nose).toBe(1);
        expect(sample(asae, "mouth_open", opening, angle).nose).toBe(0);
      }
    }
    expect(sample(botanist, "mouth_open", .24).nose).toBe(1);
    expect(sample(asae, "mouth_open", .24).nose).toBe(1);
  });

  it("浅江常 V2 在两层等权时对齐下唇标记，保留闭口时的原图坐标", () => {
    expect(sample(asae, "mouth", 0, 0).strokeY * asae.height).toBeCloseTo(835);
    for (const angle of [-45, -30, -15, 0, 15, 30, 45]) {
      const smile = sample(asae, "mouth", .115, angle);
      const speech = sample(asae, "mouth_open", .115, angle);
      expect(smile.lip).toBeCloseTo(.5);
      expect(Math.abs(smile.strokeY - speech.strokeY) * asae.height).toBeLessThan(1);
    }
  });
});
