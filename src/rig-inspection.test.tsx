// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { StrictMode } from "react";
import { act, cleanup, fireEvent, render as mount, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { RigInspection } from "./components/RigInspection";
import { checkedRig } from "./koma/inspection";
import type { AvatarModel, PhysicsState, RigParams } from "./koma/types/rig";

const mock = vi.hoisted(() => ({
  save: vi.fn(async (_bytes: Uint8Array) => true),
  draw: vi.fn((_model: AvatarModel, _params: RigParams, _physics: PhysicsState) => {}),
  dispose: vi.fn(),
}));
vi.mock("./storage", () => ({ downloadExport: mock.save }));
vi.mock("./koma/archive", async importOriginal => ({
  ...await importOriginal<typeof import("./koma/archive")>(),
  decodeKomaImage: async () => new Image(),
}));
vi.mock("./koma/engine/live2dRenderer", () => ({
  Live2DWebGLRenderer: class {
    resize() {}
    addPart() {}
    render(model: AvatarModel, params: RigParams, physics: PhysicsState) { mock.draw(model, params, physics); }
    dispose = mock.dispose;
  },
}));

const original = readFileSync("examples/komarig/asae.zip");
const source = checkedRig(original);
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const change = (label: string, value: number | string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value: String(value) } });
const last = () => mock.draw.mock.calls.at(-1)!;
const key = (key: string, ctrlKey = false) => fireEvent.keyDown(document.body, { key, ctrlKey });

async function inspect() {
  const onClose = vi.fn();
  const onApply = vi.fn(async (_file: File) => {});
  mount(<StrictMode><RigInspection source={source} original={original} onClose={onClose} onApply={onApply} /></StrictMode>);
  await waitFor(() => expect(mock.draw).toHaveBeenCalled());
  return { onClose, onApply };
}
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it("独立视线和试播只供预览，逐帧后能回到定姿，另存仍是原包", async () => {
  const { onClose } = await inspect();
  click("X 18 Y 12");
  change("垂直视线", -70);
  change("口型幅度", 13);
  click("半闭");
  const params = last()[1];
  expect(params).toMatchObject({ angleX: 18, angleY: 12, eyeBallY: -.7, mouthOpenY: .13, eyeLOpen: .5 });
  click("仅转眼");
  expect(last()[1]).toMatchObject({ angleX: 0, angleY: 0, eyeBallY: -.7 });
  click("仅转眼");
  change("试播内容", "eyes");
  change("试播时间轴", 120);
  expect(last()[1]).toMatchObject({ angleX: 0, eyeBallY: -1 });
  click("下一帧");
  expect((screen.getByLabelText("试播时间轴") as HTMLInputElement).valueAsNumber).toBe(121);
  click("回到定姿");
  expect(last()[1]).toEqual(params);
  await act(async () => { click("另存角色包"); });
  expect(mock.save.mock.calls[0][0]).toBe(original);
  key("Escape");
  expect(onClose).toHaveBeenCalledOnce();
});

it("试播转定姿时保留这一帧，微调眼神不会把头部、风或口型复位", async () => {
  await inspect();
  change("试播时间轴", 259);
  const before = last()[1];
  expect(before.mouthOpenY).toBeGreaterThan(.5);
  expect(before.angleZ).not.toBe(0);
  click("转为定姿");
  expect(last()[1]).toEqual(before);
  change("水平视线", 77);
  expect(last()[1]).toEqual({ ...before, eyeBallX: .77 });
  change("试播时间轴", 500);
  click("回到定姿");
  expect(last()[1]).toEqual({ ...before, eyeBallX: .77 });
  expect(screen.getByLabelText("试播时间轴").getAttribute("aria-valuetext")).toContain("帧 259");
  expect(last()[2].lidDown).toBeDefined();
  change("垂直视线", -100);
  expect(last()[2].lidDown).toBeUndefined();
  click("回正");
  expect(last()[1]).toMatchObject({ angleZ: 0, mouthOpenY: 0, wind: 0 });
});

it("同一次拖动只撤销一步，对比原值与恢复眼部保留头发透视", async () => {
  await inspect();
  click("眼部校准");
  click("下视半闭");
  click("右转");
  expect(last()[1]).toMatchObject({ angleX: 18, eyeBallY: -1, eyeROpen: .5 });
  click("逐层头发透视");
  const lid = screen.getByLabelText("上睑跟随");
  fireEvent.pointerDown(lid);
  change("上睑跟随", 10);
  change("上睑跟随", 24);
  fireEvent.pointerUp(lid);
  expect(last()[0].upperLidFollow).toBe(.24);
  key("z", true);
  expect(last()[0].upperLidFollow).toBeUndefined();
  expect(last()[0].hairPerspective).toBe(!source.model.hairPerspective);
  key("y", true);
  change("虹膜下移", 0);
  click("对比原值");
  expect(last()[0].upperLidFollow).toBeUndefined();
  expect(last()[0].hairPerspective).toBe(!source.model.hairPerspective);
  click("查看调整");
  expect(last()[0]).toMatchObject({ upperLidFollow: .24, irisDownTravel: 0 });
  click("恢复原值");
  expect(last()[0].irisDownTravel).toBeUndefined();
  expect(last()[0].hairPerspective).toBe(!source.model.hairPerspective);
  click("撤销");
  expect(last()[0]).toMatchObject({ upperLidFollow: .24, irisDownTravel: 0 });
});

it("搜索不到图层禁止误改，上下文丢失重试后保留校准、时间和撤销记录", async () => {
  await inspect();
  click("眼部校准");
  change("虹膜下移", 31);
  change("试播时间轴", 400);
  click("图层返修");
  change("搜索图层", "no_such_layer");
  expect(screen.getByRole("button", { name: "右移" }).closest("fieldset")?.disabled).toBe(true);
  const canvas = screen.getByLabelText("拆件实时预览");
  fireEvent(canvas, new Event("webglcontextlost"));
  expect(mock.dispose).toHaveBeenCalledOnce();
  const draws = mock.draw.mock.calls.length;
  click("重新载入");
  await waitFor(() => expect(mock.draw.mock.calls.length).toBeGreaterThan(draws));
  expect(screen.getByLabelText("拆件实时预览")).not.toBe(canvas);
  expect(last()[0].irisDownTravel).toBe(.31);
  expect((screen.getByLabelText("试播时间轴") as HTMLInputElement).valueAsNumber).toBe(400);
  key("z", true);
  expect(last()[0].irisDownTravel).toBeUndefined();
});

it("取消另存、写入失败都保留编辑，重试成功后才关闭", async () => {
  const { onApply, onClose } = await inspect();
  click("眼部校准");
  change("上睑跟随", 0);
  mock.save.mockResolvedValueOnce(false);
  await act(async () => { click("另存角色包"); });
  key("Escape");
  expect(screen.getByText("放弃尚未另存的调整？")).toBeTruthy();
  key("Escape");
  expect(onClose).not.toHaveBeenCalled();
  onApply.mockRejectedValueOnce(new Error("资料已变更"));
  await act(async () => { click("用作立绘"); });
  expect(screen.getByText("资料已变更")).toBeTruthy();
  expect(onClose).not.toHaveBeenCalled();
  await act(async () => { click("用作立绘"); });
  expect(onClose).toHaveBeenCalledOnce();
  const applied = checkedRig(new Uint8Array(await onApply.mock.calls[1][0].arrayBuffer()));
  expect(applied.model.upperLidFollow).toBe(0);
  expect(source.model.upperLidFollow).toBeUndefined();
});
