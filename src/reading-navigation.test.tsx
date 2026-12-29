// @vitest-environment happy-dom
import { afterEach, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createCharacter, duplicateVersion, type Profile } from "./model";
import { buildSearchIndex, searchDocuments } from "./search";
import { readingPane } from "./components/reading-target";
import { BookPages } from "./components/BookPages";
import { ReadingView } from "./components/ReadingView";
import { VersionCompare } from "./components/VersionCompare";

afterEach(() => { cleanup(); localStorage.clear(); });

function openResult(setup: (p: Profile) => void, query: string) {
  const c = createCharacter("寻访者");
  const profile = c.versions[0].profile;
  setup(profile);
  const index = buildSearchIndex({ schemaVersion: 2, characters: [c] });
  const hit = searchDocuments(index, query)[0].hits[0];
  const view = (active: boolean) => <ReadingView hit={active ? hit : null} storageKey="test" page={hit.page} onPage={() => {}}>
    <BookPages profile={profile} hidden={false} page={hit.page} onPreview={() => {}}/>
  </ReadingView>;
  const { container, rerender } = render(view(true));
  const entry = container.querySelector<HTMLElement>(".reading-hit")!;
  expect(document.activeElement).toBe(entry);
  expect(entry.textContent).toContain(query);
  return { entry, clear: () => rerender(view(false)) };
}

it("同名经历按 ID 定位，长文只展开命中项，取消后去掉标注", () => {
  const { entry, clear } = openResult(p => {
    p.events = ["早期", "雨声[1]"].map((suffix, i) => ({
      id: "row-" + i, title: "同一晚", text: "她走进书店。".repeat(100) + suffix,
    }));
  }, "雨声[1]");
  expect(entry.dataset.target).toBe("events:row-1");
  expect(entry.querySelector(".reading-text-collapsed")).toBeNull();
  expect(screen.getAllByText(/展开全文/)).toHaveLength(1);
  clear();
  expect(entry.classList.contains("reading-hit")).toBe(false);
});

it("定位分页之外的低阶能力，自动打开说明，仍可手动收起", () => {
  const { entry } = openResult(p => {
    p.skills = Array.from({ length: 12 }, (_, i) => ({
      id: "skill-" + i, rank: "入门", title: "抄录", text: "第" + i + "道工序",
    }));
  }, "第11道工序");
  expect(entry.querySelector("details")?.open).toBe(true);
  fireEvent.click(screen.getByText("仅看精选能力"));
  expect(screen.queryByText("第11道工序")).toBeNull();
});

it("数值技能命中已选列表第二批，切换回精选时不强制保留", () => {
  openResult(p => {
    p.coc!.skills.slice(0, 12).forEach((skill, i) => {
      skill.selected = true; skill.value = 1; skill.notes = "笔记" + i;
    });
  }, "笔记11");
  expect(screen.getByText("全部已选").getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(screen.getByText("精选技能"));
  expect(screen.queryByText(/笔记11/)).toBeNull();
});

it("窄窗使用整页滚动区，切回双栏后恢复正文独立滚动", () => {
  const { container } = render(<div className="is-dossier"><div className="folio-scroll" style={{ overflowY: "visible" }}><p>故事</p></div></div>);
  const text = screen.getByText("故事");
  expect(readingPane(text)).toBe(container.firstElementChild);
  text.parentElement!.style.overflowY = "auto";
  expect(readingPane(text)).toBe(text.parentElement);
});

it("字号重开保留，返回目录恢复焦点", () => {
  const view = <ReadingView storageKey="sample" page="archive" onPage={() => {}}><h2>正文</h2></ReadingView>;
  const first = render(view);
  fireEvent.change(screen.getByLabelText("字号"), { target: { value: "larger" } });
  first.unmount();
  render(view);
  expect(document.querySelector(".book-spread")?.getAttribute("data-reading-size")).toBe("larger");
  fireEvent.click(screen.getByText(/返回本页目录/));
  expect(document.activeElement).toBe(screen.getByRole("navigation", { name: "页内目录" }));
});

it("对比按同一物品、技能和伤势聚合，交换方向反转数值与得失，秘密立绘默认隔离", () => {
  const c = createCharacter("旅人");
  const a = c.versions[0];
  a.profile.portrait = "builtin:0";
  a.profile.attributes = [{ id: "power", name: "气力", value: 0 }];
  const b = duplicateVersion(a, "远行");
  c.versions.push(b);
  b.profile.attributes[0].value = 6;
  b.profile.items.push({ id: "map", title: "旧地图", text: "沿海路线", image: "" });
  b.profile.conditions.push({ id: "leg", title: "擦伤", text: "已处理", area: "左腿", severity: "notice" });
  Object.assign(b.profile.coc!.skills[0], { value: 65, notes: "复习" });
  b.secret.enabled = true;
  b.secret.overrides.portrait = "builtin:2";
  const { container } = render(<VersionCompare character={c} currentId={b.id}/>);
  expect(container.querySelectorAll(".comparison-change")).toHaveLength(4);
  expect(screen.getByText("0 → 6（+6）")).toBeTruthy();
  expect(screen.getByText("获得")).toBeTruthy();
  expect(screen.getByText(/立绘无变化/)).toBeTruthy();
  fireEvent.click(screen.getByText("身体状态 1"));
  expect(screen.getByText("需要关注")).toBeTruthy();
  expect(screen.queryByText("获得")).toBeNull();
  fireEvent.click(screen.getByLabelText("交换对比版本"));
  expect(screen.getByText("失去")).toBeTruthy();
  expect(screen.getByText("6 → 0（-6）")).toBeTruthy();
  fireEvent.click(screen.getByLabelText("对比秘密身份"));
  expect(screen.getByText(/立绘已更换/)).toBeTruthy();
  fireEvent.click(screen.getByLabelText("对比秘密身份"));
  expect(screen.getByText(/立绘无变化/)).toBeTruthy();
});
