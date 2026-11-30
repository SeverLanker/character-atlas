// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { OpticalControls } from "./components/OpticalControls";
import { MotionToggle } from "./components/MotionToggle";
import { clearDocStyleMemory } from "./doc-style";
import { clearOpticalMemory } from "./document-optical";

beforeEach(() => {
  localStorage.clear();
  clearOpticalMemory();
  clearDocStyleMemory();
  delete document.documentElement.dataset.docOptical;
  delete document.documentElement.dataset.holo;
  delete document.documentElement.dataset.reduceMotion;
});
afterEach(cleanup);

describe("证件外观", () => {
  it("设置里只有一个面板，默认升级版、中等强度和掌声皮肤", () => {
    render(<OpticalControls variant="settings" />);
    const panel = screen.getByRole("region", { name: "证件外观" });
    expect(within(panel).getByRole("heading", { name: "证件外观" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "证件样式" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "证件光学材质" })).toBeNull();
    expect(within(panel).getByRole("button", { name: "升级版光学材质", pressed: true })).toBeTruthy();
    expect(within(panel).getByRole("button", { name: "中等", pressed: true })).toBeTruthy();
    const skin = within(panel).getByRole("combobox", { name: "视频皮肤" }) as HTMLSelectElement;
    expect(skin.value).toBe("ko-hands");
    expect(within(skin).getByRole("option", { name: "霓虹" })).toBeTruthy();
    fireEvent.change(skin, { target: { value: "classic" } });
    expect(localStorage.getItem("atlas-doc-style")).toBe("classic");
    fireEvent.click(within(panel).getByRole("button", { name: "原版平淡对比" }));
    expect(localStorage.getItem("atlas-doc-optical")).toBe("original");
    expect(document.documentElement.dataset.holo).toBe("medium");
  });

  it("减少动态效果时停用悬浮，皮肤仍可切换", () => {
    document.documentElement.dataset.reduceMotion = "true";
    render(<OpticalControls variant="wallet" />);
    expect(screen.getByRole("button", { name: "轻柔悬浮中" }).hasAttribute("disabled")).toBe(true);
    fireEvent.change(screen.getByRole("combobox", { name: "视频皮肤" }), { target: { value: "ko-neon" } });
    expect(localStorage.getItem("atlas-doc-style")).toBe("ko-neon");
  });

  it("勾选减少动态效果后立刻停用悬浮", () => {
    render(<><OpticalControls variant="settings" /><MotionToggle /></>);
    const float = screen.getByRole("button", { name: "轻柔悬浮中" });
    expect(float.hasAttribute("disabled")).toBe(false);
    fireEvent.click(screen.getByRole("checkbox", { name: /减少动态效果/ }));
    expect(float.hasAttribute("disabled")).toBe(true);
    expect(document.documentElement.dataset.reduceMotion).toBe("true");
  });
});
