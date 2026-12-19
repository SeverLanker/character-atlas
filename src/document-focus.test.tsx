// @vitest-environment happy-dom
import "fake-indexeddb/auto";
import { afterEach, describe, expect, it } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { readFileSync } from "node:fs";
import App from "./App";
import { clearOpticalMemory } from "./document-optical";
import {
  createDocument,
  type DocumentField,
  type DocumentType,
} from "./documents";
import { createCharacter } from "./model";
import { saveLibrary } from "./storage";

/** The focus stylesheet, read as text: the grid-stacking fix lives in CSS, so the regression guard reads the rules themselves (?raw is emptied by this repo's vitest setup). Tests run from the repo root. */
const focusCss = readFileSync("src/styles/document-focus.css", "utf8").replace(/\r\n/g, "\n");
const opticalCss = readFileSync("src/styles/document-optical.css", "utf8").replace(/\r\n/g, "\n");

afterEach(cleanup);

it("聚焦和翻面后的 Tab 只经过可见控件，退出后回到聚焦入口", async () => {
  const wallet = await openWallet();
  const entry = wallet.getByRole("button", { name: "聚焦查看" });
  fireEvent.click(entry);
  const focus = within(wallet.getByRole("dialog", { name: "聚焦查看证件" }));
  const flip = focus.getByRole("button", { name: "查看背面" });
  const reveal = focus.getByRole("button", { name: "切换身份档案" });
  reveal.focus();
  fireEvent.keyDown(reveal, { key: "Tab" });
  expect(document.activeElement).toBe(flip);
  fireEvent.keyDown(flip, { key: "Tab", shiftKey: true });
  expect(document.activeElement).toBe(reveal);
  fireEvent.click(flip);
  expect(reveal.closest("[inert]")).not.toBeNull();
  const close = focus.getByRole("button", { name: "关闭聚焦查看，返回证件列表" });
  close.focus();
  fireEvent.keyDown(close, { key: "Tab" });
  expect(document.activeElement).toBe(flip);
  fireEvent.keyDown(flip, { key: "Escape" });
  await waitFor(() => expect(document.activeElement).toBe(entry));
  expect(screen.getByRole("dialog", { name: "证件夹" })).toBeTruthy();
});

async function openWallet(
  type: DocumentType = "identity",
  fields: Partial<Record<DocumentField, string>> = {},
) {
  const character = createCharacter("聚焦角色");
  const version = character.versions[0];
  const doc = createDocument(type, version.profile);
  doc.fields = { ...doc.fields, ...fields };
  version.profile.documents = [doc];
  version.secret.enabled = true;
  await saveLibrary({ schemaVersion: 2, characters: [character] });
  render(<App />);
  fireEvent.click(
    await screen.findByRole("button", { name: "打开聚焦角色的档案" }),
  );
  fireEvent.click(screen.getByRole("button", { name: "证件夹" }));
  await screen.findByRole("button", { name: "聚焦查看" });
  return within(screen.getByRole("dialog", { name: "证件夹" }));
}

function openFocus(wallet: ReturnType<typeof within>) {
  fireEvent.click(wallet.getByRole("button", { name: "聚焦查看" }));
  return within(wallet.getByRole("dialog", { name: "聚焦查看证件" }));
}

/** The declaration block for `selector` in the focus stylesheet. */
function cssBlock(selector: string): string {
  const start = focusCss.indexOf(selector);
  if (start < 0) return "";
  const open = focusCss.indexOf("{", start);
  const close = focusCss.indexOf("}", open);
  return focusCss.slice(open + 1, close);
}

it("聚焦查看：进入后只剩证件本身，关闭按钮可退出", async () => {
  const wallet = await openWallet();
  fireEvent.click(wallet.getByRole("button", { name: "聚焦查看" }));
  expect(
    wallet.getByRole("dialog", { name: "聚焦查看证件" }),
  ).toBeTruthy();
  expect(
    wallet.getByText("点击空白处或按 Esc 返回证件列表"),
  ).toBeTruthy();
  // The whole picker (list, tools, actions, editor) is hidden in focus view.
  expect(
    wallet.queryByRole("navigation", { name: "角色证件列表" }),
  ).toBeNull();
  expect(wallet.queryByRole("button", { name: "编辑证件" })).toBeNull();
  fireEvent.click(
    wallet.getByRole("button", { name: "关闭聚焦查看，返回证件列表" }),
  );
  expect(wallet.queryByRole("dialog", { name: "聚焦查看证件" })).toBeNull();
  expect(
    wallet.getByRole("navigation", { name: "角色证件列表" }),
  ).toBeTruthy();
});

it("聚焦查看：点背景空白处退出", async () => {
  const wallet = await openWallet();
  fireEvent.click(wallet.getByRole("button", { name: "聚焦查看" }));
  fireEvent.click(wallet.getByLabelText("点击空白处返回证件列表"));
  expect(wallet.queryByRole("dialog", { name: "聚焦查看证件" })).toBeNull();
  expect(
    wallet.getByRole("navigation", { name: "角色证件列表" }),
  ).toBeTruthy();
});

it("聚焦查看：Esc 只退出聚焦，不关闭整个证件夹", async () => {
  const wallet = await openWallet();
  fireEvent.click(wallet.getByRole("button", { name: "聚焦查看" }));
  const close = wallet.getByRole("button", {
    name: "关闭聚焦查看，返回证件列表",
  });
  fireEvent.keyDown(close, { key: "Escape" });
  expect(wallet.queryByRole("dialog", { name: "聚焦查看证件" })).toBeNull();
  expect(screen.getByRole("dialog", { name: "证件夹" })).toBeTruthy();
});

it("聚焦查看：编辑态下进入先关编辑器", async () => {
  const wallet = await openWallet();
  fireEvent.click(wallet.getByRole("button", { name: "编辑证件" }));
  expect(
    wallet.getByRole("region", { name: "编辑证件资料" }),
  ).toBeTruthy();
  fireEvent.click(wallet.getByRole("button", { name: "聚焦查看" }));
  expect(
    wallet.queryByRole("region", { name: "编辑证件资料" }),
  ).toBeNull();
  fireEvent.click(
    wallet.getByRole("button", { name: "关闭聚焦查看，返回证件列表" }),
  );
  expect(
    wallet.queryByRole("region", { name: "编辑证件资料" }),
  ).toBeNull();
});

it("聚焦查看：点卡面空白进入，点秘密触发点不进入", async () => {
  const wallet = await openWallet();
  // The holder name is plain text on the face: clicking it enters focus.
  fireEvent.click(wallet.getByRole("heading", { name: "聚焦角色" }));
  expect(
    wallet.getByRole("dialog", { name: "聚焦查看证件" }),
  ).toBeTruthy();
  fireEvent.click(
    wallet.getByRole("button", { name: "关闭聚焦查看，返回证件列表" }),
  );
  // The portrait is the secret trigger (default trigger=portrait): it switches
  // identity instead of entering focus.
  fireEvent.click(wallet.getByRole("button", { name: "切换身份档案" }));
  expect(wallet.queryByRole("dialog", { name: "聚焦查看证件" })).toBeNull();
  expect(wallet.getByRole("button", { name: "返回公开身份" })).toBeTruthy();
});

it("聚焦查看：翻面显示真实编号与条形码，再翻回来", async () => {
  const wallet = await openWallet();
  fireEvent.click(wallet.getByRole("button", { name: "聚焦查看" }));
  const focus = within(
    wallet.getByRole("dialog", { name: "聚焦查看证件" }),
  );
  fireEvent.click(focus.getByRole("button", { name: "查看背面" }));
  expect(focus.getByLabelText(/背面$/)).toBeTruthy();
  expect(focus.getByText("芯片与磁条为装饰图案，不代表真实签发信息。")).toBeTruthy();
  fireEvent.click(focus.getByRole("button", { name: "查看正面" }));
  expect(
    wallet.getByRole("button", { name: "查看背面" }),
  ).toBeTruthy();
  expect(
    document.querySelector(".focus-flip-inner.is-flipped"),
  ).toBeNull();
});

it("聚焦查看：删除确认框打开时不进入", async () => {
  const wallet = await openWallet();
  fireEvent.click(wallet.getByRole("button", { name: "移除证件" }));
  expect(wallet.getByRole("button", { name: "确认移除" })).toBeTruthy();
  fireEvent.click(wallet.getByRole("heading", { name: "聚焦角色" }));
  expect(wallet.queryByRole("dialog", { name: "聚焦查看证件" })).toBeNull();
});

describe("聚焦查看：小册子开合（护照 / 警官证）", () => {
  const cases = [
    {
      type: "passport" as const,
      fields: {
        holder: "浅上京子",
        romanName: "KYOKO ASAGAMI",
        gender: "女",
        birthday: "2000-01-01",
        nationality: "新迦南",
        birthplace: "新迦南市",
        number: "P123456",
        issuer: "新迦南市政厅",
        issued: "2020-01-01",
        expires: "2030-01-01",
      },
      coverName: "护照",
      firstPage: "个人资料页",
      issuer: "新迦南市政厅",
    },
    {
      type: "police" as const,
      fields: {
        holder: "浅上京子",
        organization: "新迦南市警局",
        department: "重案组",
        rank: "警督",
        position: "探长",
        number: "K-01",
        issuer: "市政厅",
        issued: "2020-01-01",
        expires: "2030-01-01",
      },
      coverName: "警官证",
      firstPage: "内页",
      issuer: "市政厅",
    },
  ];
  for (const { type, fields, coverName, firstPage, issuer } of cases) {
    it(`${coverName}：打开证件而非查看背面，翻页到签发页，合上回到封面`, async () => {
      const wallet = await openWallet(type, fields);
      const focus = openFocus(wallet);
      // Booklets open around the spine; there is no card-back flip.
      expect(
        focus.getByRole("button", { name: "打开证件" }),
      ).toBeTruthy();
      expect(
        focus.queryByRole("button", { name: "查看背面" }),
      ).toBeNull();
      expect(focus.queryByRole("button", { name: "下一页" })).toBeNull();
      const sheets = document.querySelectorAll(".focus-booklet-page");
      expect(sheets).toHaveLength(2);
      for (const sheet of sheets) {
        expect(sheet.getAttribute("aria-hidden")).toBe("true");
        expect(sheet.hasAttribute("inert")).toBe(true);
      }

      fireEvent.click(focus.getByRole("button", { name: "打开证件" }));
      expect(
        focus.getByRole("button", { name: "合上证件" }),
      ).toBeTruthy();
      expect(focus.getByText(/第 1 \/ 2 页/)).toBeTruthy();
      expect(
        focus.getByLabelText(`${coverName} · ${firstPage}`),
      ).toBeTruthy();

      fireEvent.click(focus.getByRole("button", { name: "下一页" }));
      expect(focus.getByText(/第 2 \/ 2 页/)).toBeTruthy();
      const issuePage = within(
        focus.getByLabelText(`${coverName} · 签发页`),
      );
      expect(issuePage.getByText(issuer)).toBeTruthy();
      expect(
        focus.queryByRole("article", { name: `${coverName} · ${firstPage}` }),
      ).toBeNull();
      // All sheets stay mounted, so the tallest page sets the closed/open size.
      expect(document.querySelectorAll(".focus-booklet-page")[0]).toBe(sheets[0]);
      expect(document.querySelectorAll(".focus-booklet-page")[1]).toBe(sheets[1]);

      fireEvent.click(focus.getByRole("button", { name: "合上证件" }));
      expect(
        focus.getByRole("button", { name: "打开证件" }),
      ).toBeTruthy();
      expect(focus.queryByRole("button", { name: "下一页" })).toBeNull();
      expect(
        focus.queryByRole("article", { name: `${coverName} · 签发页` }),
      ).toBeNull();
      expect(document.querySelectorAll(".focus-booklet-page")).toHaveLength(2);
    });
  }

  it("护照：签发信息全空时只有一页", async () => {
    const wallet = await openWallet("passport", {
      holder: "浅上京子",
      number: "P123456",
    });
    const focus = openFocus(wallet);
    fireEvent.click(focus.getByRole("button", { name: "打开证件" }));
    expect(focus.getByText(/第 1 \/ 1 页/)).toBeTruthy();
    expect(
      focus.getByRole("button", { name: "下一页" }),
    ).toHaveProperty("disabled", true);
  });
});

describe("聚焦查看：翻面不再用绝对定位的背面", () => {
  it("身份证仍走翻面，没有打开证件按钮", async () => {
    const wallet = await openWallet();
    const focus = openFocus(wallet);
    expect(
      focus.getByRole("button", { name: "查看背面" }),
    ).toBeTruthy();
    expect(
      focus.queryByRole("button", { name: "打开证件" }),
    ).toBeNull();
  });

  it("正反两面同占一个网格单元，背面不再绝对定位", async () => {
    const wallet = await openWallet();
    const focus = openFocus(wallet);
    fireEvent.click(focus.getByRole("button", { name: "查看背面" }));
    const inner = document.querySelector(".focus-flip-inner");
    expect(inner).toBeTruthy();
    const faces = inner!.querySelectorAll(".focus-flip-face");
    expect(faces).toHaveLength(2);
    expect(faces[1].classList.contains("focus-flip-back")).toBe(true);
    // The grid stacking itself lives in the stylesheet: the inner is a grid,
    // both faces share grid-area 1/1, and the back is not absolute anymore.
    expect(cssBlock(".focus-flip-inner")).toContain("display: grid");
    expect(cssBlock(".focus-flip-face")).toContain("grid-area: 1 / 1");
    expect(cssBlock(".focus-flip-face")).toContain("display: grid");
    expect(cssBlock(".focus-flip-face")).toContain("align-self: stretch");
    expect(cssBlock(".focus-booklet-page,\n.focus-booklet-cover")).toContain("align-self: stretch");
    expect(cssBlock(".focus-flip-face > .document-face,")).toContain("align-self: stretch");
    expect(cssBlock(".focus-flip-back")).not.toContain("absolute");
  });
});

describe("聚焦查看：光学材质", () => {
  function resetOptical() {
    localStorage.removeItem("atlas-doc-optical");
    localStorage.removeItem("atlas-doc-holo");
    localStorage.removeItem("atlas-doc-float");
    clearOpticalMemory();
    delete document.documentElement.dataset.docOptical;
    delete document.documentElement.dataset.holo;
  }

  it("默认升级版与中等强度，可切回原版并改强度", async () => {
    resetOptical();
    const wallet = await openWallet();
    expect(wallet.getByRole("button", { name: "升级版光学材质", pressed: true })).toBeTruthy();
    expect(wallet.getByRole("button", { name: "中等", pressed: true })).toBeTruthy();
    expect(wallet.getByText(/FROSTED POLYCARBONATE/)).toBeTruthy();
    fireEvent.click(wallet.getByRole("button", { name: "华丽" }));
    expect(document.documentElement.dataset.holo).toBe("lavish");
    expect(document.documentElement.style.getPropertyValue("--holo-opacity")).toBe("1.25");
    fireEvent.click(wallet.getByRole("button", { name: "原版平淡对比" }));
    expect(document.documentElement.dataset.docOptical).toBe("original");
    fireEvent.click(wallet.getByRole("button", { name: "升级版光学材质" }));
    expect(document.documentElement.dataset.docOptical).toBe("upgraded");
  });

  it("聚焦层带四层光学、厚度，Space 翻面且不离开证件夹", async () => {
    resetOptical();
    const wallet = await openWallet();
    const focus = openFocus(wallet);
    const scene = document.querySelector(".focus-flip-scene");
    expect(scene?.querySelector(".fx-holo")).toBeTruthy();
    expect(scene?.querySelector(".fx-grating")).toBeTruthy();
    expect(scene?.querySelector(".fx-sheen")).toBeTruthy();
    expect(scene?.querySelector(".fx-bevel")).toBeTruthy();
    expect(scene?.querySelector(".card-thickness")).toBeTruthy();
    expect(focus.getByText(/按 Space 翻面/)).toBeTruthy();
    fireEvent.keyDown(wallet.getByRole("dialog", { name: "聚焦查看证件" }), { key: " " });
    expect(document.querySelector(".focus-flip-inner.is-flipped")).toBeTruthy();
    expect(focus.getByRole("button", { name: "查看正面" })).toBeTruthy();
    expect(screen.getByRole("dialog", { name: "证件夹" })).toBeTruthy();
    expect(focus.getByText("芯片与磁条为装饰图案，不代表真实签发信息。")).toBeTruthy();
  });

  it("关闭按钮持有焦点时 Space 翻面，不退出聚焦", async () => {
    resetOptical();
    const wallet = await openWallet();
    const focus = openFocus(wallet);
    const close = focus.getByRole("button", { name: "关闭聚焦查看，返回证件列表" });
    close.focus();
    fireEvent.keyDown(close, { key: " " });
    expect(document.querySelector(".focus-flip-inner.is-flipped")).toBeTruthy();
    expect(screen.getByRole("dialog", { name: "聚焦查看证件" })).toBeTruthy();
    expect(screen.getByRole("dialog", { name: "证件夹" })).toBeTruthy();
    expect(focus.getByText("芯片与磁条为装饰图案，不代表真实签发信息。")).toBeTruthy();
  });

  it("护照按 Space 开合小册子，不出现翻面", async () => {
    resetOptical();
    const wallet = await openWallet("passport", { holder: "浅上京子", number: "P123456" });
    const focus = openFocus(wallet);
    expect(focus.queryByRole("button", { name: "查看背面" })).toBeNull();
    expect(focus.getByText(/按 Space 开合证件/)).toBeTruthy();
    fireEvent.keyDown(wallet.getByRole("dialog", { name: "聚焦查看证件" }), { key: " " });
    expect(focus.getByRole("button", { name: "合上证件" })).toBeTruthy();
    expect(focus.queryByRole("button", { name: "查看背面" })).toBeNull();
    expect(document.querySelector(".focus-booklet.is-open")).toBeTruthy();
  });

  it("样式表包含四层光学、原版开关、ID-1 与减少动态", () => {
    for (const layer of [".fx-holo", ".fx-grating", ".fx-sheen", ".fx-bevel"]) {
      expect(opticalCss).toContain(layer);
    }
    expect(opticalCss).toContain('html[data-doc-optical="original"]');
    expect(opticalCss).toContain("1.586");
    expect(opticalCss).toContain('html[data-reduce-motion="true"]');
    expect(opticalCss).toContain("prefers-reduced-motion");
    expect(opticalCss).toContain(".card-thickness");
    expect(opticalCss).toContain(".focus-tilt-rig:has(.focus-flip-inner.is-flipped) > .card-thickness");
    expect(opticalCss).toContain(".focus-tilt-rig:has(.focus-booklet.is-open) > .card-thickness");
    expect(focusCss).toContain(".wallet-focus[role=\"dialog\"]");
    expect(cssBlock(".wallet-focus[role=\"dialog\"]")).toContain("max-width: none");
  });
});

it("工作证反复翻面：隐藏面不可访问且长背面字段保留", async () => {
  const wallet = await openWallet("work", { holder: "长姓名".repeat(40), organization: "长单位".repeat(60), position: "长职务".repeat(60) });
  const focus = openFocus(wallet);
  for (let count = 0; count < 2; count++) {
    fireEvent.click(focus.getByRole("button", { name: "查看背面" }));
    const back = focus.getByRole("article", { name: "工作证背面" });
    expect(within(back).getByText("长单位".repeat(60))).toBeTruthy();
    expect(focus.queryByRole("button", { name: "切换身份档案" })).toBeNull();
    fireEvent.click(focus.getByRole("button", { name: "查看正面" }));
    expect(focus.queryByRole("article", { name: "工作证背面" })).toBeNull();
    expect(focus.getByRole("button", { name: "切换身份档案" })).toBeTruthy();
  }
});
