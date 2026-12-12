import { readFileSync } from "node:fs";
import { strFromU8, strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { asaeTurn } from "./engine/asaeTurn";
import { calibratedZip, checkedRig, inspectionGrid, inspectionMotion, inspectionPose } from "./inspection";

const original = checkedRig(readFileSync("examples/komarig/asae.zip"));
const profile = "asae-45-v1";
function withProfile(id: string, turnProfile: string) {
  const manifest = JSON.parse(strFromU8(original.files["rig.model.json"]));
  const bytes = strToU8(JSON.stringify({ ...manifest, id, turnProfile }));
  return checkedRig(zipSync({ ...original.files, "rig.model.json": bytes }, { level: 0 }));
}

describe("浅江常大角度转头", () => {
  it("仅明确指定的正面包启用，校准另存后保留配置", () => {
    expect(original.model.turnProfile).toBeUndefined();
    expect(withProfile("other", profile).model.turnProfile).toBeUndefined();
    expect(withProfile(original.model.id, "other").model.turnProfile).toBeUndefined();
    const sample = withProfile(original.model.id, profile);
    expect(sample.model.turnProfile).toBe(profile);
    const saved = checkedRig(calibratedZip(sample, new Map(), true));
    expect(saved.model.turnProfile).toBe(profile);
    expect(saved.model.hairPerspective).toBe(true);
    expect(inspectionGrid(original.model.turnProfile).poses).toHaveLength(25);
  });

  it("连续动作与 35 格共用端点，视线不越界", () => {
    const { poses, center } = inspectionGrid(profile);
    expect(new Set(poses.map(p => p.x + "/" + p.y)).size).toBe(35);
    expect(center).toEqual({ x: 0, y: 0 });
    for (const { x, y } of poses) {
      const pose = inspectionPose(x, y, true, true, profile);
      expect(Math.abs(pose.eyeBallX)).toBeLessThanOrEqual(1);
      expect(pose).toMatchObject({ eyeLOpen: 0, eyeROpen: 0, mouthOpenY: 1 });
    }
    [17, 0, 6, 34, 28, 17].forEach((index, i) => {
      expect(inspectionMotion(2 * i, profile)).toMatchObject({ angleX: poses[index].x, angleY: poses[index].y });
    });
    expect(inspectionMotion(12, profile)).toEqual(inspectionMotion(0, profile));
  });

  it("极限侧转保留远眼宽度，双眼中心间距随转向收窄", () => {
    for (const sign of [-1, 1]) {
      const turn = asaeTurn(sign * 45, 0);
      const project = (local: number) => turn.x("lids", (456 + local * sign) / 900, .385) * 900 * sign;
      const near = project(-56) - project(-116);
      const far = project(116) - project(56);
      expect(far / near).toBeGreaterThan(.7);
      expect(far / near).toBeLessThan(.85);
      expect((project(86) - project(-86)) / 172).toBeCloseTo(.73, 2);
      expect(turn.irisOffset("l_iris")).toBeLessThan(0);
      expect(turn.irisOffset("r_iris")).toBeGreaterThan(0);
      expect(turn.verticalTravel).toBeGreaterThan(0);
      expect(turn.verticalTravel).toBeLessThan(.6);
    }
  });

  it("跟随视线平滑趋缓，只在转头后裁去睫毛外缘", () => {
    const front = asaeTurn(0, 0);
    expect(front.irisOffset("r_iris")).toBe(0);
    expect(front.verticalTravel).toBe(1);
    expect(front.lashTrim("r_lash")).toBe(0);
    for (const sign of [-1, 1]) {
      let last = 0;
      for (let x = 1; x <= 45; x++) {
        const gaze = inspectionPose(x * sign, 0, false, false, profile).eyeBallX * sign;
        expect(gaze).toBeGreaterThan(last);
        expect(gaze).toBeLessThan(.34);
        last = gaze;
      }
      const extreme = asaeTurn(45 * sign, 0);
      expect(extreme.lashTrim("r_lash")).toBe(1);
      expect(extreme.lashTrim("l_lash")).toBe(1);
      expect(extreme.lashTrim("lids")).toBe(-1);
      expect(extreme.lashTrim("l_eye")).toBe(0);
      expect(extreme.lashTrim("crown")).toBe(0);
      expect(inspectionPose(18 * sign, 0).eyeBallX).toBe(18 * sign / 22);
    }
  });

  it("正面每层保持原位，极限时近眼宽于远眼，眼部共享投影", () => {
    for (const { id } of original.model.parts) {
      const front = asaeTurn(0, 0);
      expect(front.x(id, .49, .48)).toBe(.49);
      expect(front.y(id, .49, .48)).toBe(.48);
    }
    for (const sign of [-1, 1]) {
      const turn = asaeTurn(sign * 45, 12);
      const width = (x: number) => turn.x("lids", (x + 30) / 900, .38) - turn.x("lids", (x - 30) / 900, .38);
      expect(width(456 - sign * 86)).toBeGreaterThan(width(456 + sign * 86));
      for (const side of ["l", "r"]) {
        const u = side === "l" ? .41 : .60;
        for (const suffix of ["eye", "lash", "iris", "clip"]) {
          expect(turn.x(side + "_" + suffix, u, .38)).toBe(turn.x("lids", u, .38));
          expect(turn.y(side + "_" + suffix, u, .38)).toBe(turn.y("lids", u, .38));
        }
      }
      expect(turn.x("face", .5, .45)).toBe(asaeTurn(sign * 90, 12).x("face", .5, .45));
      expect(turn.x("uniform", .5, .55)).toBe(.5);
      for (const y of [394, 463, 540, 585, 624, 644]) {
        const line = Array.from({ length: 311 }, (_, i) => turn.x("face", (300 + i) / 900, y / 1200));
        expect(line.every((u, i) => !i || u > line[i - 1])).toBe(true);
      }
    }
  });
});
