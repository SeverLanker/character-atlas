// @vitest-environment happy-dom
import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { packAvatar } from "mesh-avatar";
import { strToU8 } from "fflate";
import { seedLibrary } from "./seed";
import { defaultVersion, effectiveProfile } from "./model";
import { exportBackup, parseBackup, putImage, putMavatarFolder } from "./storage";
import {
  AvatarPointerFollow,
  clearMavatarPreviewCache,
  inspectMavatarArchive,
  nextMavatarReaction,
  normalizeAvatarPointer,
  packMavatarFolderEntries,
  validateMavatarBytes,
} from "./mavatar";
import {
  isMavatarAsset,
  MAVATAR_LIGHTING_PRESETS,
  mavatarMotionLabel,
  portraitMediaKind,
  secretDefaultExpression,
} from "./portrait-media";
import { Portrait } from "./components/Portrait";
import { MavatarControlDeck } from "./components/MavatarPlayer";
import { DossierVisualStage } from "./components/VisualStage";
import { ImageInput } from "./components/Editor";

// Minimal valid 1x1 transparent PNG (67 bytes, synthetic, zero external artwork).
const TINY_PNG = Uint8Array.from([
  137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82,
  0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196,
  137, 0, 0, 0, 13, 73, 68, 65, 84, 120, 156, 99, 248, 255, 255, 63,
  0, 5, 254, 2, 254, 167, 53, 129, 132, 0, 0, 0, 0, 73, 69, 78,
  68, 174, 66, 96, 130,
]);

function buildSyntheticMavatar(options: { withOverlays?: boolean } = {}): Uint8Array {
  const topCurve = Array.from({ length: 24 }, () => 90);
  const botCurve = Array.from({ length: 24 }, () => 110);
  const eye0 = {
    opening: [[60, 90], [100, 90], [80, 110]],
    roi: [[50, 80], [110, 80], [80, 120]],
    x0: 60,
    x1: 100,
    top: topCurve,
    bot: botCurve,
  };
  const eye1 = {
    opening: [[156, 90], [196, 90], [176, 110]],
    roi: [[146, 80], [206, 80], [176, 120]],
    x0: 156,
    x1: 196,
    top: topCurve,
    bot: botCurve,
  };
  const rig = {
    version: 1,
    image: { width: 256, height: 256 },
    head: {
      cx: 128, cy: 100, rx: 64, ry: 72,
      shiftX: 8, shiftY: 6, pivotX: 128, pivotY: 168, maxRoll: 12,
      weightBand: [20, 180], turnBand: [40, 170],
    },
    body: {
      pivotX: 128, pivotY: 240, maxRoll: 4,
      breathBand: [150, 240], rollBand: [140, 240],
      chest: { cx: 128, cy: 196, rx: 48, ry: 32 },
      shoulders: [{ cx: 88, cy: 184, rx: 22, ry: 18 }, { cx: 168, cy: 184, rx: 22, ry: 18 }],
    },
    face: {
      nose: { cx: 128, cy: 118, rx: 10, ry: 12 },
      mouth: { cx: 128, cy: 142, rx: 22, ry: 12 },
      eyeA: { cx: 80, cy: 100, rx: 24, ry: 14 },
      eyeB: { cx: 176, cy: 100, rx: 24, ry: 14 },
      earL: { cx: 64, cy: 112, rx: 10, ry: 18 },
      earR: { cx: 192, cy: 112, rx: 10, ry: 18 },
      brow: { cx: 128, cy: 82, rx: 56, ry: 10, band: [70, 92] },
      jaw: { cx: 128, cy: 152, rx: 44, ry: 20, band: [130, 172] },
    },
    eyes: [eye0, eye1],
    mouth: {
      cx: 128, cy: 142, angle: 0, halfLen: 18, bow: 2,
      area: { cx: 128, cy: 142, rx: 24, ry: 14, angle: 0 },
    },
    cheeks: [[88, 126], [168, 126]],
    mesh: {
      baseCell: 16,
      fine: { x0: 48, x1: 208, y0: 48, y1: 180, cell: 8 },
      handCell: 16,
      tasselCell: 16,
      eyeBallCell: 8,
      eyeCell: 8,
      spriteCell: 8,
    },
    view: { padTop: 0.08, padSide: 0.06 },
  };

  const layerRects = {
    eye0_ball: [56, 86, 48, 28],
    eye0_low: [56, 86, 48, 28],
    eye0_crease: [56, 86, 48, 28],
    eye0_lash: [56, 86, 48, 28],
    eye1_ball: [152, 86, 48, 28],
    eye1_low: [152, 86, 48, 28],
    eye1_crease: [152, 86, 48, 28],
    eye1_lash: [152, 86, 48, 28],
  };

  const layersJson = {
    version: 1,
    build: "synthetic-test",
    size: [256, 256],
    layers: layerRects,
    eyes: [
      { x0: 60, x1: 100, top: topCurve, bot: botCurve },
      { x0: 156, x1: 196, top: topCurve, bot: botCurve },
    ],
  };

  const files: Record<string, Uint8Array> = {
    "avatar.json": strToU8(
      JSON.stringify({
        format: "mesh-avatar",
        version: 1,
        name: "合成测试模型",
        author: "Character Atlas Test",
      }),
    ),
    "rig.json": strToU8(JSON.stringify(rig)),
    "built/layers.json": strToU8(JSON.stringify(layersJson)),
    "built/base.png": TINY_PNG,
    "built/hairmask.png": TINY_PNG,
  };
  for (const name of Object.keys(layerRects)) {
    files[`built/${name}.png`] = TINY_PNG;
  }
  if (options.withOverlays) {
    files["built/overlays/overlays.json"] = strToU8(
      JSON.stringify({
        version: 1,
        overlays: [{ name: "glasses", file: "glasses.png", label: "金丝眼镜" }],
      }),
    );
    files["built/overlays/glasses.png"] = TINY_PNG;
  }
  return packAvatar(files);
}

beforeEach(() => {
  clearMavatarPreviewCache();
  if (!URL.createObjectURL) {
    Object.defineProperty(URL, "createObjectURL", {
      writable: true,
      value: vi.fn(() => "blob:synthetic-mavatar"),
    });
  }
});

afterEach(() => {
  cleanup();
});

describe("Phase 2: .mavatar 2D 网格动态立绘支持", () => {
  it("校验合法 .mavatar 归档、提取静态预览与饰品图层，并拒绝损坏归档", async () => {
    const validBytes = buildSyntheticMavatar({ withOverlays: true });
    const manifest = await validateMavatarBytes(validBytes);
    expect(manifest.name).toBe("合成测试模型");

    const info = await inspectMavatarArchive(validBytes);
    expect(info.manifest.name).toBe("合成测试模型");
    expect(info.overlays).toEqual([{ name: "glasses", label: "金丝眼镜" }]);
    expect(info.previewBytes?.byteLength).toBe(TINY_PNG.byteLength);

    await expect(validateMavatarBytes(new Uint8Array([1, 2, 3, 4]))).rejects.toThrow(
      /无效的 \.mavatar 动态立绘包/,
    );
  });

  it("putImage 与 ZIP 备份导入导出完整支持 .mavatar 资产，且拒绝伪造后缀文件", async () => {
    const validBytes = buildSyntheticMavatar();
    const file = new File([new Uint8Array(validBytes)], "linmi.mavatar", {
      type: "",
    });
    const ref = await putImage(file);
    expect(ref.endsWith(".mavatar")).toBe(true);
    expect(isMavatarAsset(ref)).toBe(true);
    expect(portraitMediaKind(ref)).toBe("mavatar");

    const lib = seedLibrary();
    defaultVersion(lib.characters[0]).profile.portrait = ref;
    const backup = await exportBackup(lib);
    const parsed = parseBackup(backup);
    expect(parsed.assets[ref]).toBeDefined();
    expect(parsed.assets[ref].byteLength).toBe(validBytes.byteLength);

    const bogus = new File([new Uint8Array([0, 1, 2, 3])], "fake.mavatar", {
      type: "application/octet-stream",
    });
    await expect(putImage(bogus)).rejects.toThrow(/无效的 \.mavatar 动态立绘包/);
  });

  it("AvatarPointerFollow 平滑计算视线与头部偏转并在静置后平滑归零", () => {
    const norm = normalizeAvatarPointer(260, 100, { left: 0, top: 0, width: 200, height: 200 });
    expect(norm.x).toBeGreaterThan(0);
    expect(norm.y).toBe(0);

    const follow = new AvatarPointerFollow();
    follow.move({ x: 0.8, y: -0.5 }, 100);
    const active = follow.step(120, 0.05);
    expect(active && active !== "clear").toBe(true);
    if (active && active !== "clear") {
      expect(active.parameters.angleX).toBeGreaterThan(0);
      expect(active.parameters.gazeX).toBeGreaterThan(0);
      expect(active.weight).toBeGreaterThan(0);
    }

    expect(follow.reset()).toBe("clear");
    expect(follow.reset()).toBeUndefined();

    const motions = [
      { id: "idle_a", idle: true },
      { id: "nod", idle: false },
      { id: "tilt", idle: false },
    ];
    expect(nextMavatarReaction(motions, null)).toBe("nod");
    expect(nextMavatarReaction(motions, "nod")).toBe("tilt");
    expect(nextMavatarReaction(motions, "tilt")).toBe("nod");
  });

  it("Portrait 缩略图安全渲染 .mavatar 静态预览并标记 2D 网格徽章", async () => {
    const ref = await putImage(
      new File([new Uint8Array(buildSyntheticMavatar())], "thumb.mavatar", {
        type: "application/octet-stream",
      }),
    );
    const { container } = render(<Portrait image={ref} label="林弥缩略图" />);
    await waitFor(() => {
      const img = container.querySelector("img");
      expect(img).toBeTruthy();
      expect(img?.getAttribute("src")).toContain("blob:");
    });
    expect(container.querySelector(".portrait-mavatar-badge")?.textContent).toBe("2D 网格");
  });

  it("DossierVisualStage 挂载 MavatarPlayer，支持表情切换、无 WebGL 静态降级及里档案表情联动", async () => {
    expect(secretDefaultExpression("noir")).toBe("halfLidded");
    expect(secretDefaultExpression("prison")).toBe("sad");
    expect(secretDefaultExpression("clinical")).toBe("neutral");

    const ref = await putImage(
      new File([new Uint8Array(buildSyntheticMavatar({ withOverlays: true }))], "hero.mavatar", {
        type: "application/octet-stream",
      }),
    );
    const lib = seedLibrary();
    const char = lib.characters[0];
    const ver = defaultVersion(char);
    ver.profile.portrait = ref;
    ver.secret.theme = "noir";
    const profile = effectiveProfile(ver, false);
    const onPreview = vi.fn();

    const { rerender } = render(
      <DossierVisualStage
        character={char}
        version={ver}
        profile={profile}
        secret={ver.secret}
        hidden={false}
        mode="portrait"
        onModeChange={() => {}}
        documents={[]}
        pickedDocId={null}
        onPickupDoc={() => {}}
        onOpenWalletManager={() => {}}
        onPreview={onPreview}
        selectedBodyArea="全部"
        onSelectBodyArea={() => {}}
      />,
    );

    expect(screen.getByText("2D 网格立绘")).toBeTruthy();
    const smileBtn = await screen.findByRole("button", { name: "微笑" });
    fireEvent.click(smileBtn);
    expect(smileBtn.getAttribute("aria-pressed")).toBe("true");

    // In Happy-DOM without WebGL, MavatarPlayer gracefully degrades to static preview image.
    await waitFor(() => {
      expect(screen.getByText("静态预览")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "放大" }));
    expect(onPreview).toHaveBeenCalledWith(ref, expect.stringContaining("动态立绘"));

    // Toggling secret mode automatically updates default expression to match secret theme (`noir` -> `半眯`).
    rerender(
      <DossierVisualStage
        character={char}
        version={ver}
        profile={profile}
        secret={ver.secret}
        hidden={true}
        mode="portrait"
        onModeChange={() => {}}
        documents={[]}
        pickedDocId={null}
        onPickupDoc={() => {}}
        onOpenWalletManager={() => {}}
        onPreview={onPreview}
        selectedBodyArea="全部"
        onSelectBodyArea={() => {}}
      />,
    );
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "半眯" }).getAttribute("aria-pressed")).toBe("true");
    });
  });

  it("Editor ImageInput 开启 allowMavatar 时允许选择 .mavatar 文件与 Studio 项目文件夹", async () => {
    const { container } = render(
      <ImageInput value="" onChange={() => {}} onUpload={async () => ""} allowMavatar />,
    );
    const inputs = container.querySelectorAll('.image-input > input[type="file"]');
    expect(inputs.length).toBe(2);
    expect((await screen.findByLabelText("选择预检拆件包")).getAttribute("accept")).toBe(".zip,.komarig");
    expect((inputs[0] as HTMLInputElement).accept).toContain(".mavatar");
    expect((inputs[1] as HTMLInputElement).hasAttribute("webkitdirectory")).toBe(true);
    expect(screen.getByRole("button", { name: "导入 Studio 文件夹" })).toBeTruthy();
  });

  it("packMavatarFolderEntries 与 putMavatarFolder 自动打包项目文件夹、跳过草稿并补全草稿眼曲线", async () => {
    const validBytes = buildSyntheticMavatar({ withOverlays: true });
    const { unpackAvatar } = await import("mesh-avatar");
    const rawFiles = unpackAvatar(validBytes);
    // Simulate a mesh-avatar-studio folder: omit avatar.json, strip draft eye curves from rig.json,
    // and include extraneous variants/ and source.png that must be excluded from playback pack.
    const rigObj = JSON.parse(new TextDecoder().decode(rawFiles["rig.json"]));
    for (const eye of rigObj.eyes) {
      delete eye.x0;
      delete eye.x1;
      delete eye.top;
      delete eye.bot;
    }

    const folderEntries = [
      { path: "my-oc-avatar/rig.json", readBytes: async () => strToU8(JSON.stringify(rigObj)) },
      { path: "my-oc-avatar/source.png", readBytes: async () => TINY_PNG },
      { path: "my-oc-avatar/variants/eyes_closed.png", readBytes: async () => TINY_PNG },
      ...Object.entries(rawFiles)
        .filter(([k]) => k.startsWith("built/"))
        .map(([k, v]) => ({ path: `my-oc-avatar/${k}`, readBytes: async () => v })),
    ];

    const packed = await packMavatarFolderEntries(folderEntries);
    expect(packed.name).toBe("my-oc-avatar");
    const unpacked = unpackAvatar(packed.bytes);
    expect(unpacked["avatar.json"]).toBeDefined();
    expect(unpacked["source.png"]).toBeUndefined();
    expect(unpacked["variants/eyes_closed.png"]).toBeUndefined();
    expect(unpacked["built/overlays/overlays.json"]).toBeDefined();

    // Test putMavatarFolder with simulated webkitRelativePath files.
    const fileObjs = await Promise.all(
      folderEntries.map(async (entry) => {
        const bytes = await entry.readBytes();
        const f = new File([new Uint8Array(bytes)], entry.path.split("/").pop() || "file");
        Object.defineProperty(f, "webkitRelativePath", { value: entry.path });
        return f;
      }),
    );
    const ref = await putMavatarFolder(fileObjs);
    expect(ref.endsWith(".mavatar")).toBe(true);

    // Reject missing rig.json and ambiguous multi-project folders.
    await expect(
      packMavatarFolderEntries([{ path: "empty/readme.txt", readBytes: async () => strToU8("hi") }]),
    ).rejects.toThrow(/未在文件夹中找到 rig\.json/);
    await expect(
      packMavatarFolderEntries([
        { path: "a/rig.json", readBytes: async () => rawFiles["rig.json"] },
        { path: "b/rig.json", readBytes: async () => rawFiles["rig.json"] },
      ]),
    ).rejects.toThrow(/检测到多个项目/);
  });

  it("MavatarControlDeck 支持切换表情、全部动作列表（含待机展开）与布光预设", () => {
    expect(MAVATAR_LIGHTING_PRESETS.length).toBe(5);
    expect(mavatarMotionLabel({ id: "nod", label: "Nod" })).toBe("点头");
    expect(mavatarMotionLabel({ id: "spaceOut", label: "Daydream" })).toBe("走神");

    const onExpr = vi.fn();
    const onLight = vi.fn();
    const onPlay = vi.fn();
    const onOverlay = vi.fn();

    render(
      <MavatarControlDeck
        expression="neutral"
        onExpressionChange={onExpr}
        lighting="off"
        onLightingChange={onLight}
        overlays={[{ name: "glasses", label: "金丝眼镜" }]}
        activeOverlays={[]}
        onToggleOverlay={onOverlay}
        motions={[
          { id: "nod", label: "点头", idle: false },
          { id: "greet", label: "问候", idle: false },
          { id: "sigh", label: "轻叹", idle: true },
        ]}
        activeMotionId="nod"
        onPlayMotion={onPlay}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "金丝眼镜" }));
    expect(onOverlay).toHaveBeenCalledWith("glasses");

    // Switch to 动作 tab and trigger both active & idle motions.
    fireEvent.click(screen.getByRole("tab", { name: /动作/ }));
    expect(screen.getByRole("button", { name: "点头" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "问候" }));
    expect(onPlay).toHaveBeenCalledWith("greet");
    fireEvent.click(screen.getByRole("button", { name: /待机动作/ }));
    fireEvent.click(screen.getByRole("button", { name: "轻叹" }));
    expect(onPlay).toHaveBeenCalledWith("sigh");

    // Switch to 布光 tab and select a lighting preset.
    fireEvent.click(screen.getByRole("tab", { name: /布光/ }));
    fireEvent.click(screen.getByRole("button", { name: "夜读冷月" }));
    expect(onLight).toHaveBeenCalledWith("moonlight");
  });
});
