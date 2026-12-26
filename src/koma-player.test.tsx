// @vitest-environment happy-dom
import "fake-indexeddb/auto";
import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import App from "./App";
import { KomaPlayer } from "./components/KomaPlayer";
import { PortraitWork, type PortraitActivity } from "./components/portrait-activity";
import type { AvatarModel, RigParams } from "./koma/types/rig";
import { createCharacter } from "./model";
import { applyReduceMotion } from "./motion";
import { saveLibrary } from "./storage";

const mock = vi.hoisted(() => ({
  read: vi.fn(async () => new Uint8Array()),
  decode: vi.fn(async () => new Image()),
  create: vi.fn(),
  upload: vi.fn(),
  draw: vi.fn((_alternate: boolean, _pose: RigParams) => {}),
  dispose: vi.fn(),
}));
vi.mock("./storage", async importOriginal => ({
  ...await importOriginal<typeof import("./storage")>(),
  readAsset: mock.read,
  imageUrl: async () => "blob:cover",
}));
vi.mock("./koma/archive", async importOriginal => ({
  ...await importOriginal<typeof import("./koma/archive")>(),
  openKomaArchive: () => ({
    model: { parts: [
      { id: "lip", role: "mouth_open", imageUrl: "lip", visible: true },
      { id: "alt_layer_glasses", role: "accessory", imageUrl: "glasses", name: "戴眼镜", visible: false },
    ] },
    files: { lip: [], glasses: [] },
  }),
  decodeKomaImage: mock.decode,
}));
vi.mock("./koma/engine/live2dRenderer", () => ({
  Live2DWebGLRenderer: class {
    constructor(canvas: HTMLCanvasElement) { mock.create(canvas); }
    addPart = mock.upload;
    resize() {}
    render(model: AvatarModel, params: RigParams) { mock.draw(model.parts[1].visible, { ...params }); }
    dispose = mock.dispose;
  },
}));

const pending = new Map<number, FrameRequestCallback>();
let observe: (visible: boolean) => void;
function frame(ms: number) {
  const callbacks = [...pending.values()];
  pending.clear();
  act(() => { callbacks.forEach(cb => cb(ms)); });
}
beforeEach(() => {
  vi.clearAllMocks();
  let sequence = 0;
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    pending.set(++sequence, cb);
    return sequence;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => pending.delete(id));
  vi.stubGlobal("IntersectionObserver", class {
    constructor(cb: (entries: { isIntersecting: boolean }[]) => void) {
      observe = visible => cb([{ isIntersecting: visible }]);
    }
    observe() {}
    disconnect() {}
  });
});
afterEach(() => {
  cleanup();
  applyReduceMotion(false);
  localStorage.clear();
  pending.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const player = <KomaPlayer assetRef="hero.komarig" living controls />;
const ready = () => screen.findByRole("button", { name: "试播口型" });

it("预检覆盖画幅时暂停排帧，关闭后延续相同上下文、造型和时间", async () => {
  const activity = (state: PortraitActivity) =>
    <PortraitWork.Provider value={{ activity: state, report: () => {} }}>{player}</PortraitWork.Provider>;
  const view = render(activity("idle"));
  await ready();
  fireEvent.click(screen.getByRole("button", { name: "戴眼镜" }));
  frame(0);
  frame(80);
  const pose = mock.draw.mock.calls.at(-1)!;
  view.rerender(activity("inspecting"));
  expect(pending.size).toBe(0);
  view.rerender(activity("idle"));
  frame(9000);
  expect(mock.draw.mock.calls.at(-1)).toEqual(pose);
  expect(mock.create).toHaveBeenCalledTimes(1);
  expect(mock.dispose).not.toHaveBeenCalled();
});

it("解码中丢失上下文立即释放，迟到的图层不会上传到旧画布，重试使用新画布", async () => {
  let finish!: (image: HTMLImageElement) => void;
  mock.decode.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const view = render(player);
  await waitFor(() => expect(mock.decode).toHaveBeenCalled());
  const old = view.container.querySelector("canvas")!;
  fireEvent(old, new Event("webglcontextlost"));
  await act(async () => { finish(new Image()); });
  expect(mock.dispose).toHaveBeenCalledTimes(1);
  expect(mock.upload).not.toHaveBeenCalled();
  expect(mock.draw).not.toHaveBeenCalled();
  expect(pending.size).toBe(0);
  expect(view.container.querySelector(".koma-player[data-koma-status=fallback] .portrait")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "重试播放" }));
  await ready();
  expect(view.container.querySelector("canvas")).not.toBe(old);
  view.unmount();
  expect(mock.dispose).toHaveBeenCalledTimes(2);
  expect(pending.size).toBe(0);
});

it("加载与后续任意帧出错均停止并支持手动重试", async () => {
  mock.decode.mockRejectedValueOnce(new Error("decode"));
  const view = render(player);
  await waitFor(() => expect(mock.dispose).toHaveBeenCalledTimes(1));
  fireEvent.click(screen.getByRole("button", { name: "重试播放" }));
  await ready();
  mock.draw.mockImplementationOnce(() => { throw new Error("draw"); });
  frame(100);
  expect(mock.dispose).toHaveBeenCalledTimes(2);
  expect(screen.getByRole("button", { name: "重试播放" })).toBeTruthy();
  expect(pending.size).toBe(0);
  view.unmount();
  expect(mock.dispose).toHaveBeenCalledTimes(2);
});

it("已就绪的上下文丢失时只释放一次，不再响应迟到的可见性变化", async () => {
  const view = render(player);
  await ready();
  const canvas = view.container.querySelector("canvas")!;
  fireEvent(canvas, new Event("webglcontextlost"));
  fireEvent(canvas, new Event("webglcontextlost"));
  observe(true);
  fireEvent(document, new Event("visibilitychange"));
  expect(pending.size).toBe(0);
  expect(mock.dispose).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("button", { name: "重试播放" })).toBeTruthy();
});

it("离屏与后台页面停止排帧，恢复后口型和呼吸接续，首帧时钟不会倒退", async () => {
  render(player);
  await ready();
  frame(0);
  const pose = () => mock.draw.mock.calls.at(-1)![1];
  expect(pose().breath).toBe(.5);
  fireEvent.click(screen.getByRole("button", { name: "试播口型" }));
  frame(100);
  const before = pose();
  expect(before.mouthOpenY).toBeGreaterThan(0);
  observe(false);
  expect(pending.size).toBe(0);
  const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
  fireEvent(document, new Event("visibilitychange"));
  observe(true);
  expect(pending.size).toBe(0);
  hidden.mockReturnValue(false);
  fireEvent(document, new Event("visibilitychange"));
  expect(pending.size).toBe(1);
  frame(60000);
  expect(pose().breath).toBe(before.breath);
  expect(pose().mouthOpenY).toBe(before.mouthOpenY);
  frame(60016);
  expect(pose().breath).toBeGreaterThan(before.breath);
});

it("画幅台与放大预览复用画布和差分，不触发秘密身份，响应动效偏好和静态试播", async () => {
  const role = createCharacter("测试立绘");
  const v = role.versions[0];
  v.profile.portrait = "hero.komarig";
  v.secret.enabled = true;
  v.secret.trigger = "portrait";
  v.secret.overrides = { basics: { name: "秘密身份" }, portrait: "other.komarig" };
  await saveLibrary({ schemaVersion: 2, characters: [role] });
  const view = render(<StrictMode><App /></StrictMode>);
  fireEvent.click(await screen.findByRole("button", { name: "打开测试立绘的档案" }));
  fireEvent.click(await screen.findByRole("button", { name: "戴眼镜" }));
  frame(80);
  expect(mock.draw.mock.calls.at(-1)![0]).toBe(true);
  const canvas = view.container.querySelector(".dossier-portrait-frame canvas")!;
  const enlarge = screen.getByRole("button", { name: "放大" });
  enlarge.focus();
  fireEvent.click(enlarge);
  const dialog = screen.getByRole("dialog");
  expect(dialog.querySelector("canvas")).toBe(canvas);
  expect(view.container.querySelectorAll(".koma-player canvas")).toHaveLength(1);
  expect(within(dialog).getByRole("button", { name: "恢复常态" })).toBeTruthy();
  fireEvent.click(canvas);
  const talk = within(dialog).getByRole("button", { name: "试播口型" });
  fireEvent.click(talk);
  talk.focus();
  fireEvent.keyDown(talk, { key: "Tab" });
  expect(document.activeElement).toBe(within(dialog).getByRole("button", { name: "关闭窗口" }));
  fireEvent.keyDown(talk, { key: "Escape" });
  expect(document.activeElement).toBe(enlarge);
  expect(view.container.querySelector(".dossier-portrait-frame canvas")).toBe(canvas);
  expect(mock.create).toHaveBeenCalledTimes(1);
  expect(mock.read).toHaveBeenCalledTimes(1);
  expect(mock.dispose).not.toHaveBeenCalled();
  fireEvent.click(enlarge);
  const reopened = screen.getByRole("dialog");
  within(reopened).getByRole("button", { name: "试播口型" }).focus();
  act(() => applyReduceMotion(true));
  fireEvent.keyDown(document.body, { key: "Tab" });
  expect(document.activeElement).toBe(within(reopened).getByRole("button", { name: "关闭窗口" }));
  act(() => applyReduceMotion(false));
  await ready();
  fireEvent.keyDown(reopened, { key: "Escape" });
  expect(document.activeElement).toBe(enlarge);
  expect(view.container.querySelector(".dossier-portrait-frame canvas")).toBeTruthy();
  expect(mock.create).toHaveBeenCalledTimes(2);
  expect(mock.read).toHaveBeenCalledTimes(2);
  expect(mock.dispose).toHaveBeenCalledTimes(1);
  act(() => applyReduceMotion(true));
  expect(mock.dispose).toHaveBeenCalledTimes(2);
  expect(view.container.querySelector(".koma-player canvas")).toBeNull();
  fireEvent.click(enlarge);
  expect(screen.queryByRole("button", { name: "仅本次试播" })).toBeNull();
  act(() => applyReduceMotion(false));
  await ready();
  fireEvent.click(screen.getByRole("button", { name: "关闭窗口" }));
  fireEvent.click(screen.getByRole("button", { name: "灵动开" }));
  fireEvent.click(enlarge);
  expect(view.container.querySelector(".koma-player canvas")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "仅本次试播" }));
  await ready();
  fireEvent.click(screen.getByRole("button", { name: "关闭窗口" }));
  expect(view.container.querySelector(".koma-player canvas")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "静态" }));
  await screen.findByRole("button", { name: "戴眼镜" });
  fireEvent.click(view.container.querySelector(".dossier-portrait-frame canvas")!);
  await waitFor(() => expect(mock.read).toHaveBeenLastCalledWith("other.komarig"));
  expect(screen.queryByRole("dialog")).toBeNull();
});
