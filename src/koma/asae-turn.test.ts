import { readFileSync } from "node:fs";
import { strFromU8, strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { asaeV2 } from "./engine/asaeV2";
import { turnSettings } from "./defaults";
import { asaeTurn } from "./engine/asaeTurn";
import { calibratedZip, checkedRig, inspectionGrid, inspectionMotion, inspectionPose } from "./inspection";

const original = checkedRig(readFileSync("examples/komarig/asae.zip"));
const profile = "asae-45-v1";
function withProfile(id: string, turnProfile: string, omit?: string) {
  const manifest = JSON.parse(strFromU8(original.files["rig.model.json"]));
  if (omit) manifest.parts = manifest.parts.filter((part: { id: string }) => part.id !== omit);
  const bytes = strToU8(JSON.stringify({ ...manifest, id, turnProfile }));
  return checkedRig(zipSync({ ...original.files, "rig.model.json": bytes }, { level: 0 }));
}

it("日常跟随在两端平滑收至 30，预检保留 45，原包保留呼吸摆动", () => {
  for (const version of ["asae-45-v1", "asae-45-v2"] as const) {
    const { liveYaw } = turnSettings(version);
    expect(liveYaw(0, 1)).toBe(0);
    for (const sign of [-1, 1]) {
      expect(liveYaw(2 * sign, 0)).toBe(30 * sign);
      expect(liveYaw(sign, 1)).toBe(30 * sign);
      expect(Math.abs(liveYaw(.99 * sign, 0))).toBeGreaterThan(29.99);
      const yaw = Array.from({ length: 101 }, (_, i) => liveYaw(sign * i / 100, 0) * sign);
      expect(yaw.every((a, i) => !i || a > yaw[i - 1])).toBe(true);
    }
    expect(inspectionGrid(version).limit).toBe(45);
    expect(inspectionMotion(2, version).angleX).toBe(-45);
    expect(inspectionMotion(4, version).angleX).toBe(45);
  }
  expect(turnSettings(undefined).liveYaw(1, 0)).toBe(18);
  expect(turnSettings(undefined).liveYaw(0, Math.PI / 1.8)).toBeCloseTo(2);
});

describe("浅江常九方向校准", () => {
  const v2 = "asae-45-v2";

  it("需要完整眼部拆层，另存保留 V2，不自动升级旧包", () => {
    expect(withProfile("other", v2).model.turnProfile).toBeUndefined();
    expect(withProfile(original.model.id, v2, "r_clip").model.turnProfile).toBeUndefined();
    const rig = withProfile(original.model.id, v2);
    expect(rig.model.turnProfile).toBe(v2);
    expect(checkedRig(calibratedZip(rig, new Map(), true)).model.turnProfile).toBe(v2);
    expect(withProfile(original.model.id, profile).model.turnProfile).toBe(profile);
    expect(original.model.turnProfile).toBeUndefined();
  });

  it("正脸不动，侧转时远眼收窄，眼距保留参考图的比例", () => {
    const centre = asaeV2(0, 0);
    for (const { id } of original.model.parts) {
      expect(centre.x(id, .43, .38)).toBe(.43);
      expect(centre.y(id, .43, .38)).toBe(.38);
    }
    for (const sign of [-1, 1]) {
      const turn = asaeV2(sign * 45, 0);
      const gap = turn.right.x(543) - turn.left.x(369);
      expect(gap).toBeCloseTo(153);
      const [near, far] = sign === 1 ? [turn.left, turn.right] : [turn.right, turn.left];
      const width = (x: number) => turn.x("lids", (x + 30) / 900, .38) - turn.x("lids", (x - 30) / 900, .38);
      const ratio = width(456 + sign * 87) / width(456 - sign * 87);
      expect(ratio).toBeCloseTo(.75);
      expect(far.irisWidth).toBeGreaterThan(ratio);
      expect(far.irisWidth).toBeLessThan(near.irisWidth);
    }
  });

  it("微笑和说话共用唇中线，收短远侧嘴角，极限时嘴比下巴更靠转向侧", () => {
    for (const sign of [-1, 1]) {
      for (const pitch of [-12, 0, 12]) {
        let previous = 0;
        for (let angle = 1; angle <= 45; angle++) {
          const turn = asaeV2(angle * sign, pitch);
          const x = (id: string, offset: number, y = 579) =>
            (turn.x(id, (458 + offset * sign) / 900, y / 1200) * 900 - 458) * sign;
          const centre = x("lip0", 0);
          expect(x("lip1", 0)).toBe(centre);
          expect(centre).toBeGreaterThan(previous);
          expect(centre - previous).toBeLessThan(3);
          previous = centre;
          if (angle === 45) {
            const far = x("lip0", 34) - centre;
            const near = centre - x("lip0", -34);
            expect(far / near).toBeGreaterThan(.5);
            expect(far / near).toBeLessThan(.7);
            expect(centre).toBeGreaterThan(x("face", -2 * sign, 647) + 10);
            expect(centre).toBeLessThan(x("lip0", 0, 540) - 4);
          }
        }
      }
    }
  });

  it("侧转时保留微笑层鼻尖，开口层仅影响嘴部", () => {
    expect(asaeV2(0, 0).mouth("lip0", 1, 0)).toBeUndefined();
    for (const angle of [-45, -15, 15, 45]) {
      const turn = asaeV2(angle, 0);
      for (const open of [0, .1, .25, .5, 1]) {
        const smile = turn.mouth("lip0", open, 0)!;
        const speech = turn.mouth("lip1", open, 1)!;
        expect(smile.closedMotion).toBe(0);
        expect(smile.alpha(540 / 1200)).toBe(1);
        expect(speech.alpha(549 / 1200)).toBe(0);
        expect(smile.alpha(580 / 1200) + speech.alpha(580 / 1200)).toBeCloseTo(1);
        if (open === 0 || open === 1) expect(speech.alpha(580 / 1200)).toBe(open);
      }
    }
  });

  it("各档共享眼眶与裁剪投影，闭眼层经过鼻梁处保持单调", () => {
    for (const { x, y } of inspectionGrid(v2).poses) {
      const turn = asaeV2(x, y);
      for (const side of ["l", "r"]) {
        const u = (side === "l" ? 369 : 543) / 900;
        for (const part of ["eye", "iris", "clip", "lash"]) {
          expect(turn.x(side + "_" + part, u, .38)).toBe(turn.x("lids", u, .38));
          expect(turn.y(side + "_" + part, u, .38)).toBe(turn.y("lids", u, .38));
        }
      }
      const line = Array.from({ length: 311 }, (_, i) => turn.x("lids", (300 + i) / 900, .38));
      expect(line.every((u, i) => !i || u > line[i - 1])).toBe(true);
      expect(inspectionPose(x, y, false, false, v2)).toMatchObject({ eyeBallX: 0, eyeBallY: 0 });
    }
  });

  it("中间档平滑相接，循环含左右极限附近的眨眼与说话", () => {
    for (const y of [-12, 0, 12]) {
      for (const x of [-30, -15, 0, 15, 30]) {
        const sample = (dx: number) => asaeV2(x + dx, y).left.x(369);
        expect(sample(-.01) + sample(.01)).toBeCloseTo(sample(0) * 2, 4);
      }
    }
    for (const t of [1.92, 4.16, 7.94, 10.5, 10.9]) {
      const pose = inspectionMotion(t, v2);
      expect(pose).toMatchObject({ eyeLOpen: 0, eyeROpen: 0, eyeBallX: 0, eyeBallY: 0 });
      if (t < 8) expect(Math.abs(pose.angleX)).toBeGreaterThan(44);
    }
    expect(inspectionMotion(4.16, v2).mouthOpenY).toBeGreaterThan(.5);
    expect(inspectionMotion(12, v2)).toEqual(inspectionMotion(0, v2));
  });
});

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
