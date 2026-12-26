import { readFileSync } from "node:fs";
import { strFromU8, strToU8 } from "fflate";
import { describe, expect, it } from "vitest";
import { calibratedZip, checkedRig, inspectionMotion, inspectionPose } from "./inspection";
import { eyeCamera } from "./inspection-render";
import { eyeChecks, eyeGrid, eyeMotion, rehearsal, rehearsalFrames, withExpression } from "./rehearsal";
import { editHistory, originalEdit, recallEdit, recordEdit, sameEdit } from "./rig-edits";

const source = checkedRig(readFileSync("examples/komarig/asae.zip"));

describe("KomaRig 眼部参数与原包", () => {
  it("切换到旧版仅移除上睑字段，显式零值和扩展字段可以回读，校准不触碰图层", () => {
    const name = "rig.model.json";
    const extra = { custom: { tint: "a", tags: ["keep"] }, irisDownTravel: .42 };
    const manifest = { ...JSON.parse(strFromU8(source.files[name])), ...extra };
    const input = {
      model: { ...source.model, irisDownTravel: .42 },
      files: { ...source.files, [name]: strToU8(JSON.stringify(manifest)) },
    };
    const zero = checkedRig(calibratedZip(input, new Map(), true, { upperLidFollow: 0 }));
    expect(zero.model).toMatchObject({ upperLidFollow: 0, hairPerspective: true, irisDownTravel: .42 });
    const legacy = checkedRig(calibratedZip(zero, new Map(), true, { upperLidFollow: undefined }));
    expect(JSON.parse(strFromU8(legacy.files[name]))).toEqual({ ...manifest, hairPerspective: true });
    for (const [file, png] of Object.entries(source.files)) {
      if (file !== name) expect(Buffer.from(legacy.files[file]).equals(png)).toBe(true);
    }
    expect(input.model.upperLidFollow).toBeUndefined();
    expect(JSON.parse(strFromU8(input.files[name]))).toEqual(manifest);
  });

  it("只修订明确改动的眼部字段，拒绝无效参数", () => {
    const manifest = { ...JSON.parse(strFromU8(source.files["rig.model.json"])), upperLidFollow: "unknown" };
    const input = { model: source.model, files: { ...source.files, "rig.model.json": strToU8(JSON.stringify(manifest)) } };
    const copy = checkedRig(calibratedZip(input, new Map(), false, { irisDownTravel: 0, upperLidFollow: undefined }));
    expect(JSON.parse(strFromU8(copy.files["rig.model.json"]))).toEqual({ ...manifest, irisDownTravel: 0 });
    for (const invalid of [{ irisDownTravel: .51 }, { upperLidFollow: .351 }, { upperLidFollow: NaN }, { irisDownTravel: -.01 }]) {
      expect(() => calibratedZip(source, new Map(), false, invalid)).toThrow("超出");
    }
  });

  it("独立视线和半闭叠加在原姿态上，不改变默认镜头注视", () => {
    const pose = inspectionPose(-30, 6, false, false, "portrait-v1");
    const changed = withExpression(pose, { gaze: { x: 1, y: -.5 }, open: .5, mouth: .13 });
    expect(changed).toMatchObject({ angleX: -30, angleY: 6, eyeBallX: 1, eyeBallY: -.5, eyeLOpen: .5, eyeROpen: .5, mouthOpenY: .13 });
    expect(pose).toEqual(withExpression(pose, { open: 1, mouth: 0 }));
    expect(pose).toMatchObject({ eyeBallX: 0, eyeBallY: 0 });
  });

  it("每种绑定均有三列眼部特写，方向与日常极值相符", () => {
    for (const profile of [undefined, "asae-45-v1", "asae-45-v2", "portrait-v1"] as const) {
      const grid = eyeGrid(profile);
      const yaw = profile ? 30 : 18;
      expect(grid).toHaveLength(24);
      for (const { name, x, y, open } of eyeChecks) {
        expect(grid.filter(p => p.label === name)).toEqual([-yaw, 0, yaw].map(angleX => ({
          angleX, label: name, eyeBallX: x, eyeBallY: y, open,
        })));
      }
      expect(eyeMotion(3, profile)).toMatchObject({ angleX: -yaw, eyeBallY: -1, eyeBallX: -1 });
      expect(eyeMotion(9, profile)).toMatchObject({ angleX: yaw, eyeLOpen: .5, eyeROpen: .5 });
      expect(eyeMotion(11, profile).eyeLOpen).toBe(0);
      expect(eyeMotion(12, profile)).toEqual(eyeMotion(0, profile));
      expect(eyeCamera({ ...source.model, turnProfile: profile }, 480, 164).zoom).toBeGreaterThan(1);
    }
  });
});

describe("试播与校准历史", () => {
  it("直接拖动、顺播、后退和回环得到相同的眼睑和发丝状态", () => {
    for (const sample of [inspectionMotion, eyeMotion]) {
      const play = rehearsal(t => sample(t, "portrait-v1"));
      const first = structuredClone(play(0));
      const target = structuredClone(play(246));
      expect(play(246)).toEqual(target);
      play(671);
      expect(play(246)).toEqual(target);
      const forward = rehearsal(t => sample(t, "portrait-v1"));
      for (let frame = 0; frame <= 246; frame++) forward(frame);
      expect(forward(246)).toEqual(target);
      const end = play(rehearsalFrames - 1);
      expect(Math.abs(end.physics.hairL.angle)).toBeLessThan(.001);
      expect(end.params.wind).toBeLessThan(.001);
      expect(play(rehearsalFrames)).toEqual(first);
      expect(play(-1)).toEqual(first);
    }
  });

  it("一次拖动只撤销一步，替换与复位可逆，分支编辑清除重做", () => {
    const start = originalEdit(source.model);
    const tune = (value: number) => ({ ...start, tuning: { ...start.tuning, upperLidFollow: value } });
    let history = editHistory(start);
    for (let i = 0; i <= 18; i++) history = recordEdit(history, tune(i / 100), 1);
    expect(history.past).toHaveLength(1);
    history = recallEdit(history, false);
    expect(history.present).toBe(start);
    history = recallEdit(history, true);
    const eyes = history.present;
    expect(eyes.tuning.upperLidFollow).toBe(.18);
    const bytes = Uint8Array.of(1);
    const edit = { ...eyes, changes: new Map([["p", { x: 0, y: 0, bytes, replacement: bytes }]]) };
    history = recordEdit(history, edit);
    history = recordEdit(history, eyes);
    expect(recallEdit(history, false).present).toBe(edit);
    history = recordEdit(recallEdit(history, false), tune(0));
    expect(history.future).toEqual([]);
    expect(sameEdit(history.present, start)).toBe(false);
    expect(start.changes.size).toBe(0);
  });

  it("保留最近三十步，历史不会因连续移动而无限累积 PNG", () => {
    const start = originalEdit(source.model);
    let history = editHistory(start);
    for (let x = 1; x <= 36; x++) {
      const bytes = Uint8Array.of(x);
      history = recordEdit(history, { ...start, changes: new Map([["p", { x, y: 0, bytes }]]) });
    }
    expect(history.past).toHaveLength(30);
    for (let x = 37; x <= 39; x++) {
      const bytes = new Uint8Array(10 * 1024 * 1024);
      history = recordEdit(history, { ...start, changes: new Map([["p", { x, y: 0, bytes }]]) });
    }
    expect(history.past[0].changes.get("p")?.x).toBe(38);
    history = recordEdit(history, start);
    expect(history.past).toHaveLength(2);
  });
});
