// @vitest-environment happy-dom
import "fake-indexeddb/auto";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import App from "./App";
import { createCharacter } from "./model";
import { createDocument } from "./documents";
import { loadLibrary, putImage, saveLibrary } from "./storage";
import { portraitMediaKind } from "./portrait-media";
import { Portrait } from "./components/Portrait";

afterEach(() => {
  cleanup();
  delete document.documentElement.dataset.theme;
  localStorage.clear();
});

describe("V3 双舞台实体设定集交互", () => {
  it("书脊色点可一键切换四套主题，悬停目录条目实时更新左侧书封海报", async () => {
    const a = createCharacter("林弥", "雾港来信");
    a.versions[0].profile.quote = "第一句扉页引言";
    const b = createCharacter("沈砚", "雾港来信");
    b.versions[0].profile.quote = "第二句扉页引言";
    b.versions[0].secret.enabled = true;
    await saveLibrary({ schemaVersion: 2, characters: [a, b] });

    render(<App />);
    await screen.findByRole("button", { name: "打开林弥的档案" });

    // Quick theme dot on 56px bookcloth binding rail
    fireEvent.click(screen.getByRole("button", { name: "快捷切换主题：採风宣纸" }));
    expect(document.documentElement.dataset.theme).toBe("xuan");
    fireEvent.click(screen.getByRole("button", { name: "快捷切换主题：林间档案" }));
    expect(document.documentElement.hasAttribute("data-theme")).toBe(false);

    // Hovering second character updates Left Artbook Cover Stage
    const coverStage = screen.getByRole("complementary", { name: "画册封面预览" });
    const shenCard = screen.getByRole("button", { name: "打开沈砚的档案" }).closest("article")!;
    fireEvent.mouseEnter(shenCard);
    expect(within(coverStage).getByText("第二句扉页引言")).toBeTruthy();
    expect(within(coverStage).queryByText("含暗档")).toBeNull();
  });

  it("桌面散落证件点击后无边框拿起，支持 3D 翻转与 Esc 放回桌面", async () => {
    const role = createCharacter("证件测试角色", "雾港");
    const v = role.versions[0];
    const idDoc = createDocument("identity", v.profile, "doc-id");
    const workDoc = createDocument("work", v.profile, "doc-work");
    v.profile.documents = [idDoc, workDoc];
    await saveLibrary({ schemaVersion: 2, characters: [role] });

    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "打开证件测试角色的档案" }));

    // Switch Left Visual Stage to scattered desk documents
    fireEvent.click(screen.getByRole("tab", { name: /桌面证件/ }));
    const pickBtn = await screen.findByRole("button", { name: /拿起证件：身份证/ });
    fireEvent.click(pickBtn);

    // Frameless Pick-Up Overlay opens
    const overlay = await screen.findByRole("dialog", { name: /检视证件：身份证/ });
    expect(overlay.classList.contains("pickup-backdrop")).toBe(true);

    // Flip front -> back
    fireEvent.click(within(overlay).getByRole("button", { name: "翻转背面" }));
    expect(within(overlay).getByRole("button", { name: "翻回正面" })).toBeTruthy();

    // Put back down on desk via Escape
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: /检视证件/ })).toBeNull();
    });
  });

  it("页内轻编辑直接在纸页修改引言并同步左侧画幅与存储", async () => {
    const role = createCharacter("轻编辑角色", "雾港");
    role.versions[0].profile.quote = "原始引言";
    await saveLibrary({ schemaVersion: 2, characters: [role] });

    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "打开轻编辑角色的档案" }));

    fireEvent.click(screen.getByRole("button", { name: "页内轻编辑" }));
    const quoteBox = screen.getByLabelText("扉页引言");
    fireEvent.change(quoteBox, { target: { value: "修改后的新引言" } });

    const leftStage = screen.getByRole("complementary", { name: "角色视觉画幅台" });
    expect(within(leftStage).getByText("修改后的新引言")).toBeTruthy();

    await waitFor(async () => {
      const lib = await loadLibrary();
      expect(lib?.characters[0].versions[0].profile.quote).toBe("修改后的新引言");
    });
  });

  it("多介质立绘支持 MP4 / WebM 视频存储渲染及 .mavatar 扩展位识别", async () => {
    expect(portraitMediaKind("a.gif")).toBe("gif");
    expect(portraitMediaKind("loop.mp4")).toBe("video");
    expect(portraitMediaKind("loop.webm")).toBe("video");
    expect(portraitMediaKind("lin.mavatar")).toBe("mavatar");

    const ref = await putImage(new File([new Uint8Array([0, 0, 0, 24])], "loop.mp4", { type: "video/mp4" }));
    expect(ref.endsWith(".mp4")).toBe(true);

    const { container } = render(<Portrait image={ref} label="动态测试立绘" />);
    await waitFor(() => {
      const video = container.querySelector("video.portrait-video");
      expect(video).toBeTruthy();
      expect(video?.getAttribute("aria-label")).toBe("动态测试立绘");
    });
  });
});
