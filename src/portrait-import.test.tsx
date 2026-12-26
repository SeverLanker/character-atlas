// @vitest-environment happy-dom
import type { ComponentProps } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ImageInput } from "./components/ImageInput";
import type { RigInspection } from "./components/RigInspection";
import { EditorSecret } from "./components/editor/EditorSecret";
import { EditorArchive } from "./components/editor/EditorArchive";
import { createCharacter } from "./model";
import { bindSheet } from "./koma/flow-rig";
import { readAsset } from "./storage";

vi.mock("./storage", () => ({ readAsset: vi.fn(), imageUrl: async (ref: string) => "blob:" + ref }));
vi.mock("./koma/flow-rig", () => ({ fitDefaults: { eyeGap: 100 }, readSheet: vi.fn(async () => ({})), bindSheet: vi.fn() }));
vi.mock("./koma/inspection", () => ({ portraitLimit: 12 * 1024 * 1024, checkedRig: (bytes: Uint8Array) => {
  if (!bytes.length) throw new Error("角色包无效");
  return { model: { name: String(bytes[0]) } };
} }));
vi.mock("./components/RigInspection", () => ({
  RigInspection: ({ source, onApply, onClose }: ComponentProps<typeof RigInspection>) =>
    <div role="dialog">预检包 {source.model.name}
      <button onClick={async () => {
        try { await onApply(new File(["data"], "portrait.komarig")); onClose(); }
        catch (error) { failure(String(error)); }
      }}>用作立绘</button>
      <button onClick={onClose}>关闭预检</button>
    </div>,
}));

const failure = vi.fn();
afterEach(() => {
  cleanup();
  vi.mocked(bindSheet).mockReset();
  vi.mocked(readAsset).mockReset();
  vi.clearAllMocks();
});
function delayed<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}
function choose(input: Element, filename = "角色.zip") {
  fireEvent.change(input, { target: { files: [new File([Uint8Array.of(7)], filename)] } });
}
const picker = () => document.querySelector('.image-input > input[type="file"]')!;
async function workflow() {
  fireEvent.click(await screen.findByText("制作 Live2D 立绘"));
  return screen.getByLabelText("选择预检拆件包");
}

it("关闭预检后键盘焦点回到原按钮，下一次 Tab 不会跳到书架", async () => {
  vi.mocked(readAsset).mockResolvedValueOnce(Uint8Array.of(4));
  render(<ImageInput value="current.komarig" onChange={vi.fn()} onUpload={vi.fn()} allowMavatar />);
  await workflow();
  const opener = screen.getByRole("button", { name: "预检当前立绘" });
  opener.focus();
  fireEvent.click(opener);
  const close = await screen.findByRole("button", { name: "关闭预检" });
  close.focus();
  fireEvent.click(close);
  expect(document.activeElement === opener).toBe(true);
});

it("照片上传期间禁止重复导入和移除，关闭编辑器后不写回", async () => {
  const upload = delayed<string>();
  const onChange = vi.fn(), onUpload = vi.fn((_file: File) => upload.promise);
  const view = render(<ImageInput value="old.png" onChange={onChange} onUpload={onUpload} allowMavatar />);
  expect(picker().getAttribute("accept")).toContain(".komarig");
  choose(picker());
  choose(picker());
  expect(onUpload).toHaveBeenCalledTimes(1);
  expect(onUpload.mock.calls[0][0].name).toBe("角色.komarig");
  expect(screen.getByRole("button", { name: "移除" }).hasAttribute("disabled")).toBe(true);
  view.unmount();
  await act(async () => upload.resolve("late.komarig"));
  expect(onChange).not.toHaveBeenCalled();
});

it("资料页中同一张照片也不会在表层与秘密身份间串用上传结果", async () => {
  const character = createCharacter("示例"), version = character.versions[0];
  version.profile.portrait = "both.komarig";
  version.secret.enabled = true;
  const upload = delayed<string>(), patch = vi.fn();
  const props = { characterId: character.id, version, profile: version.profile, characters: [character],
    patch, onUpload: () => upload.promise, onBasicInherit: vi.fn() };
  const view = render(<EditorArchive {...props} hidden={false} />);
  choose(picker());
  view.rerender(<EditorArchive {...props} hidden />);
  await act(async () => upload.resolve("late.komarig"));
  expect(patch).not.toHaveBeenCalled();
  view.rerender(<EditorArchive {...props} hidden onUpload={async () => "secret.komarig"} />);
  await act(async () => choose(picker()));
  expect(patch).toHaveBeenCalledWith({ portrait: "secret.komarig" });
});

it("Studio 导入等待期间照片已变化，保留新照片且允许再次上传", async () => {
  const folder = delayed<string>();
  const props = { onUploadFolder: () => folder.promise, onChange: vi.fn(), onUpload: vi.fn(async () => "retry.komarig"), allowMavatar: true };
  const view = render(<ImageInput value="old.png" {...props} />);
  choose(screen.getByLabelText("选择 mesh-avatar-studio 项目文件夹"), "rig.json");
  view.rerender(<ImageInput value="new.png" {...props} />);
  await act(async () => folder.resolve("late.mavatar"));
  expect(props.onChange).not.toHaveBeenCalled();
  expect(screen.getByText(/未覆盖/)).toBeTruthy();
  await act(async () => choose(picker()));
  expect(props.onChange).toHaveBeenCalledWith("retry.komarig");
});

it("同图恢复继承、切换同名剧情版本或更换角色时丢弃晚到上传，秘密照片只提交照片字段", async () => {
  const role = createCharacter("示例"), version = role.versions[0];
  version.profile.portrait = "shared.png";
  version.secret.enabled = true;
  version.secret.overrides = { portrait: "shared.png", summary: "保留" };
  const upload = delayed<string>();
  const props = { characterId: role.id, version, hidden: false, onSecret: vi.fn(), onSetHidden: vi.fn(), onUpload: () => upload.promise,
    onInherit: vi.fn(), onEnterContent: vi.fn() };
  const view = render(<EditorSecret {...props} />);
  choose(picker());
  const inherited = { ...version, secret: { ...version.secret, overrides: { summary: "保留" } } };
  view.rerender(<EditorSecret {...props} version={inherited} />);
  await act(async () => upload.resolve("late.komarig"));
  expect(props.onSecret).not.toHaveBeenCalled();
  const other = delayed<string>();
  view.rerender(<EditorSecret {...props} onUpload={() => other.promise} />);
  choose(picker());
  view.rerender(<EditorSecret {...props} version={{ ...version, id: "new-version" }} />);
  await act(async () => other.resolve("different.komarig"));
  expect(props.onSecret).not.toHaveBeenCalled();
  const next = delayed<string>();
  view.rerender(<EditorSecret {...props} onUpload={() => next.promise} />);
  choose(picker());
  view.rerender(<EditorSecret {...props} characterId="other" />);
  await act(async () => next.resolve("different.komarig"));
  expect(props.onSecret).not.toHaveBeenCalled();
  await act(async () => choose(picker()));
  expect(props.onSecret).toHaveBeenCalledWith({ overrides: { portrait: "late.komarig" } });
});

it("九宫格初绑、直接导入、ZIP 和当前立绘预检互斥，反向操作也不替换已打开的草稿", async () => {
  const binding = delayed<Uint8Array<ArrayBuffer>>();
  vi.mocked(bindSheet).mockImplementationOnce(() => binding.promise);
  const onUpload = vi.fn(async () => "direct.komarig");
  render(<ImageInput value="old.komarig" onChange={vi.fn()} onUpload={onUpload} allowMavatar />);
  const zip = await workflow();
  const flow = screen.getByLabelText("Flow 九宫格 PNG");
  choose(flow, "sheet.png");
  expect(screen.getByRole("button", { name: "预检当前立绘" }).hasAttribute("disabled")).toBe(true);
  expect(screen.getByRole("button", { name: "预检单角色 ZIP" }).hasAttribute("disabled")).toBe(true);
  await act(async () => { choose(zip); choose(picker()); });
  expect(onUpload).not.toHaveBeenCalled();
  expect(screen.queryByRole("dialog")).toBeNull();
  await act(async () => binding.resolve(Uint8Array.of(4)));
  expect(screen.getByRole("dialog").textContent).toContain("预检包 4");
  fireEvent.click(screen.getByText("关闭预检"));
  await act(async () => choose(zip));
  await act(async () => choose(flow, "other.png"));
  expect(bindSheet).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("dialog").textContent).toContain("预检包 7");
});

it("预检失败可以重新打开，应用失败保留当前校准直至成功", async () => {
  vi.mocked(readAsset).mockResolvedValueOnce(new Uint8Array()).mockResolvedValueOnce(Uint8Array.of(8));
  const onUpload = vi.fn().mockRejectedValueOnce(new Error("保存失败")).mockResolvedValueOnce("new.komarig");
  const onChange = vi.fn();
  render(<ImageInput value="old.komarig" onChange={onChange} onUpload={onUpload} allowMavatar />);
  await workflow();
  const current = screen.getByText("预检当前立绘");
  fireEvent.click(current);
  await screen.findByText("角色包无效");
  fireEvent.click(current);
  await screen.findByRole("dialog");
  await act(async () => fireEvent.click(screen.getByText("用作立绘")));
  expect(failure).toHaveBeenCalledWith(expect.stringContaining("保存失败"));
  expect(onChange).not.toHaveBeenCalled();
  expect(screen.getByRole("dialog").textContent).toContain("预检包 8");
  await act(async () => fireEvent.click(screen.getByText("用作立绘")));
  expect(onChange).toHaveBeenCalledWith("new.komarig");
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("新九宫格初绑失败后可从上一次成功的 PNG 和调整参数重试", async () => {
  vi.mocked(bindSheet).mockResolvedValueOnce(Uint8Array.of(1)).mockRejectedValueOnce(new Error("拆件缺失")).mockResolvedValueOnce(Uint8Array.of(3));
  render(<ImageInput value="" allowMavatar onUpload={vi.fn()} onChange={vi.fn()} />);
  await workflow();
  const flow = screen.getByLabelText("Flow 九宫格 PNG");
  await act(async () => choose(flow, "old.png"));
  fireEvent.click(screen.getByText("关闭预检"));
  fireEvent.click(screen.getByText("调整初绑比例 · old.png"));
  fireEvent.change(screen.getByLabelText(/眼距/), { target: { value: "97" } });
  await act(async () => choose(flow, "bad.png"));
  expect(screen.getByText("拆件缺失")).toBeTruthy();
  expect(screen.getByText("调整初绑比例 · old.png")).toBeTruthy();
  await act(async () => { fireEvent.click(screen.getByText("重新初绑")); });
  expect(vi.mocked(bindSheet).mock.calls[2][2]).toMatchObject({ eyeGap: 97 });
  expect(screen.getByRole("dialog").textContent).toContain("预检包 3");
});

it("打开预检后或应用期间被别处更新，不覆盖新照片也不关闭当前校准", async () => {
  const upload = delayed<string>();
  const props = { allowMavatar: true, onChange: vi.fn(), onUpload: vi.fn(() => upload.promise) };
  const view = render(<ImageInput {...props} value="first.komarig" />);
  const zip = await workflow();
  await act(async () => choose(zip));
  fireEvent.click(screen.getByText("用作立绘"));
  view.rerender(<ImageInput {...props} value="second.komarig" />);
  await act(async () => upload.resolve("late.komarig"));
  expect(props.onChange).not.toHaveBeenCalled();
  expect(failure).toHaveBeenCalledWith(expect.stringContaining("未覆盖"));
  expect(screen.getByRole("dialog").textContent).toContain("预检包 7");
  await act(async () => fireEvent.click(screen.getByText("用作立绘")));
  expect(props.onUpload).toHaveBeenCalledTimes(1);
  expect(props.onChange).not.toHaveBeenCalled();
});
