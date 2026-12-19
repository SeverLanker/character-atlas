// @vitest-environment happy-dom
import "fake-indexeddb/auto";
import { afterEach, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within, waitFor } from "@testing-library/react";
import { anatomy, heightOf, layer, levelOf, locate, partIds, targets, templateFor, visible } from "./anatomy";
import { figure } from "./atlas/figure";
import { pose } from "./atlas/rig";
import { createCharacter, effectiveProfile, validateLibrary, type Condition, type Library } from "./model";
import sample from "../examples/anatomy/wenxi.json";
import { parseLibraryImport, exportBackup, restoreBackup, loadLibrary, saveLibrary } from "./storage";
import { characterToMarkdown } from "./export/markdown";
import { buildSearchIndex } from "./search";
import App from "./App";

afterEach(cleanup);
function fixture() {
  const c = createCharacter("手稿样例"), v = c.versions[0];
  const p = v.profile;
  p.bodyImages = { front: "", back: "", layered: true, heartRateBpm: 72 };
  p.conditions = [
    { id: "heart", area: "胸部", partId: "visc_heart", severity: "stable", category: "implant", title: "齿轮心脏", text: "铸造",
      integrity: { label: "同步率", current: 70, max: 100 }, tags: ["精密传动"], pinOffset: { x: .2, y: -.2 } },
    { id: "fault", area: "胸部", partId: "visc_heart", severity: "danger", category: "injury", title: "裂纹", text: "暂缓活动" },
    { id: "rib", area: "胸部", partId: "skel_ribcage", severity: "notice", title: "修复肋骨", text: "" },
    { id: "back", area: "背部", partId: "ext_upper_back", severity: "stable", title: "羽纹", text: "" },
    { id: "hand", area: "左手", partId: "ext_hand_l", preferredSide: "back", severity: "stable", title: "手背印记", text: "" },
    { id: "system", area: "恢复力", severity: "stable", title: "旧条目", text: "" },
  ];
  v.secret.enabled = true;
  v.secret.overrides.conditions = [{ id:"secret", area:"躯干", title:"隐藏炉心", text:"", severity:"notice", partId:"visc_core" }];
  const library: Library = { schemaVersion: 2, characters: [c] };
  return { library, c, v, p };
}

it("离线样例通过本地资料库的追加导入入口，完整保留两段剧情", () => {
  const { library } = parseLibraryImport(new TextEncoder().encode(JSON.stringify(sample)), "闻汐-追加导入.json");
  const [early, later] = library.characters[0].versions;
  expect(early.profile.conditions.some(c => c.partId === "visc_core")).toBe(false);
  expect(effectiveProfile(early, true).conditions.filter(c => c.partId === "visc_heart")).toHaveLength(2);
  expect(effectiveProfile(later, true).conditions.filter(c => c.partId === "visc_heart")).toHaveLength(1);
});

it("33 个部位在男女正背均有对应的唯一图形，翻面互换画面左右而不交换角色左右", () => {
  expect(partIds).toHaveLength(33);
  expect(["ext","skel","visc"].map(k => partIds.filter(id => layer(id)===k).length)).toEqual([18,8,7]);
  for (const template of ["female","male"] as const) for (const side of ["front","back"] as const) {
    const pieces = figure(template,side);
    expect(pieces.map(p => p.id).sort()).toEqual(partIds.filter(id => visible(id,side,"xray")).sort());
    for (const p of pieces) {
      if (p.id.endsWith("_l")) expect(Math.sign(p.x)).toBe(side === "front" ? 1 : -1);
      if (p.id.endsWith("_r")) expect(Math.sign(p.x)).toBe(side === "front" ? -1 : 1);
      expect(p.shape).not.toMatch(/NaN|undefined/);
    }
  }
});

it("兼容旧部位和系统记录，明确定位优先，性别与身高尊重隐藏设置", () => {
  const { p } = fixture();
  const old: Condition = { id:"a", area:"左臂", title:"旧伤", text:"", severity:"notice" };
  expect(targets(old,"ext_forearm_l")).toBe(true);
  expect(locate(old)).toBeUndefined();
  expect(locate({ ...old, area:"左腕" })).toBe("ext_hand_l");
  expect(locate({ ...old, area:"左肩" })).toBe("ext_upper_arm_l");
  expect(locate({ ...old, area:"全身" })).toBeUndefined();
  expect(targets(p.conditions[0],"ext_thorax")).toBe(false);
  expect(levelOf(p.conditions)).toBe("danger");
  p.basics.gender = "男"; p.basics.height = "1.78 m";
  expect(heightOf(p)).toBe(178); expect(templateFor(p)).toBe("male");
  p.display = { hideEmpty:true, hiddenBasics:["height","gender"] };
  expect(heightOf(p)).toBeUndefined(); expect(templateFor(p)).toBe("female");
});

it("心率独立于呼吸，锚点局部变换可复现，零心率不收缩", () => {
  const systole = pose("visc_heart",.12,60);
  expect(systole.sx).toBeLessThan(.9);
  expect(pose("visc_heart",.06,120).sx).toBeCloseTo(systole.sx);
  expect(pose("visc_heart",.12,0).sx).toBe(1);
  expect(pose("visc_lungs",2,72).sx).toBeGreaterThan(1);
  expect(pose("ext_hand_r",2,72).sx).toBe(1);
});

it("身份覆盖、关键词与 Markdown 隔离，备份恢复保留定位和条目", async () => {
  const { library, c, v } = fixture();
  const restored = (await restoreBackup(await exportBackup(library))).characters[0].versions[0];
  expect(restored.profile.conditions).toEqual(v.profile.conditions);
  expect(restored.profile.bodyImages).toEqual(v.profile.bodyImages);
  expect(effectiveProfile(restored,true).conditions).toEqual(v.secret.overrides.conditions);
  expect(characterToMarkdown(c,library)).toContain("同步率 70/100");
  expect(characterToMarkdown(c,library)).not.toContain("隐藏炉心");
  expect(characterToMarkdown(c,library,{includeSecret:true})).toContain(anatomy.visc_core.name);
  expect(buildSearchIndex(library).some(d => d.text.includes("精密传动"))).toBe(true);
  expect(buildSearchIndex(library).some(d => d.text.includes("隐藏炉心"))).toBe(false);
});

it("拒绝损坏的部位、分类、数值、动画及图钉", () => {
  for (const bad of [{ partId:"constructor" }, { category:"wrong" }, { tags:[1] }, { integrity:{ current:1, max:0 } },
    { integrity:{ current:2, max:1 } }, { pinOffset:{ x:0,y:-2 } }, { preferredSide:"left" }]) {
    const { library, p } = fixture();
    Object.assign(p.conditions[0],bad);
    expect(() => validateLibrary(library)).toThrow("状态无效");
  }
  const { library,p } = fixture();
  p.bodyImages!.heartRateBpm = -1;
  expect(() => validateLibrary(library)).toThrow("心率");
});

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const go = (name: RegExp) => fireEvent.click(within(screen.getByRole("navigation",{ name:"档案目录" })).getByRole("button",{ name }));
async function read() {
  render(<App/>);
  fireEvent.click(await screen.findByRole("button",{name:"打开手稿样例的档案"}));
  go(/身体状态/);
  await waitFor(() => expect(document.querySelector(".anatomy-study, .body-artwork, .body-diagram")).toBeTruthy());
}
it("实页联动区分透视重叠，悬停不翻面，记录定位保留列表，秘密核心不越界", async () => {
  await saveLibrary(fixture().library);
  await read();
  const plate = () => document.querySelector(".anatomy-study")!;
  const clickRow = (name: string) => fireEvent.click(screen.getByRole("heading",{name}));
  fireEvent.mouseEnter(screen.getByRole("heading",{ name:"羽纹" }).closest("article")!);
  expect(plate().getAttribute("data-side")).toBe("front");
  clickRow("羽纹"); expect(plate().getAttribute("data-side")).toBe("back");
  expect((button("内脏") as HTMLButtonElement).disabled).toBe(true);
  clickRow("齿轮心脏"); expect(plate().getAttribute("data-side")).toBe("front");
  expect(plate().getAttribute("data-mode")).toBe("visc");
  fireEvent.click(button("透视"));
  fireEvent.click(button("定位内脏 · 心脏"));
  expect(screen.queryByRole("heading",{name:"修复肋骨"})).toBeNull();
  fireEvent.click(button("定位内脏 · 心脏"));
  expect(screen.queryByRole("heading",{name:"修复肋骨"})).toBeTruthy();
  expect(plate().querySelector('[data-part="visc_core"]')).toBeNull();
  expect(plate().querySelector('[data-part="visc_heart"][data-level="danger"][data-implant="true"]')).not.toBeNull();
  fireEvent.click(button("定位骨骼 · 胸廓肋骨"));
  expect(screen.queryByRole("heading",{name:"齿轮心脏"})).toBeNull();
  fireEvent.click(button("定位内脏 · 心脏"));
  expect(screen.getByRole("heading",{name:"裂纹"})).toBeTruthy();
  expect(screen.queryByRole("heading",{name:"修复肋骨"})).toBeNull();
  fireEvent.click(button("清除部位筛选"));
  clickRow("手背印记");
  expect(plate().getAttribute("data-side")).toBe("back");
  expect(plate().getAttribute("data-mode")).toBe("xray");
  expect(plate().querySelector('[data-part^="visc"]')).toBeNull();
  go(/详细档案/); fireEvent.click(button("手稿样例 · 切换秘密档案")); go(/医疗记录/);
  clickRow("隐藏炉心");
  expect(plate().querySelector('[data-part="visc_core"]')).not.toBeNull();
  fireEvent.click(button("返回表层档案"));
  expect(plate().querySelector('[data-part="visc_core"]')).toBeNull();
  expect(screen.queryByText("隐藏炉心")).toBeNull();
});

it("真实编辑入口保存图谱样式和记录，重新打开后可临时返回旧图", async () => {
  const { library, p } = fixture();
  delete p.bodyImages;
  p.conditions = [p.conditions[5]];
  await saveLibrary(library); await read();
  fireEvent.click(button("编辑档案"));
  await screen.findByRole("region", { name: "编辑角色档案" });
  const change = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), {target:{value}});
  change(/身体图样式/, "layered");
  change("图谱模板","male");
  change("图谱定位","ext_foot_l");
  change("记录分类","mark");
  fireEvent.click(screen.getByLabelText("显示数值条"));
  change("当前值","48");
  await waitFor(async () => expect((await loadLibrary())?.characters[0].versions[0].profile.conditions[0]).toMatchObject({
    area:"恢复力", partId:"ext_foot_l", category:"mark", integrity:{current:48,max:100},
  }));
  cleanup(); await read();
  expect(document.querySelector('.anatomy-study[data-template="male"]')).toBeTruthy();
  fireEvent.click(button("返回原图"));
  expect(document.querySelector(".body-artwork")).toBeTruthy();
});
