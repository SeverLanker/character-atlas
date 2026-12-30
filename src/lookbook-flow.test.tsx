// @vitest-environment happy-dom
import "fake-indexeddb/auto";
import { afterEach, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import App from "./App";
import { migrateLibrary } from "./model";
import { seedLibrary } from "./seed";
import { loadLibrary, saveLibrary } from "./storage";

afterEach(cleanup);
const button = (name: string) => screen.getByRole("button", { name });
const click = (name: string) => fireEvent.click(button(name));
const fill = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });

async function enter() {
  await saveLibrary(migrateLibrary(seedLibrary()));
  render(<App/>);
  fireEvent.click(await screen.findByRole("button", { name: "打开林弥的档案" }));
  click("角色造型库");
  await screen.findByRole("dialog", { name: "角色造型库" }, { timeout: 4000 });
}

it("未保存的造型点继续编辑不能意外提交，放弃后不入库", async () => {
  await enter();
  click("新建造型");
  fill("造型名称", "未完成的造型");
  fireEvent.keyDown(screen.getByLabelText("造型名称"), { key: "Escape" });
  click("继续编辑");
  expect(screen.getByDisplayValue("未完成的造型")).toBeTruthy();
  click("取消");
  click("放弃修改");
  expect(screen.queryByText("未完成的造型")).toBeNull();
  expect((await loadLibrary())?.characters[0].looks).toBeUndefined();
});

it("收录、检索、应用到指定版本、删除和撤销", async () => {
  await enter();
  click("收录当前造型");
  fill("造型名称", "港口礼服");
  fill("配饰", "银色怀表");
  click("保存到造型库");
  click("收藏造型");
  click("只看收藏");
  fill("搜索造型", "怀表");
  expect(button("应用到当前版本")).toBeTruthy();
  click("关闭窗口");
  const lib = (await loadLibrary())!;
  fill("当前剧情版本", lib.characters[0].versions[1].id);
  click("角色造型库");
  click("应用到当前版本");
  await waitFor(async () => {
    const c = (await loadLibrary())!.characters[0];
    expect(c.versions[1].profile.look?.accessories).toBe("银色怀表");
    expect(c.versions[0].profile.look).toBeUndefined();
    expect(c.looks?.[0].favorite).toBe(true);
  });
  click("角色造型库");
  click("删除造型");
  click("确认删除造型");
  click("关闭窗口");
  expect(screen.getByRole("heading", { name: "港口礼服" })).toBeTruthy();
  click("撤销修改");
  click("角色造型库");
  expect(within(screen.getByRole("dialog")).getByRole("button", { name: "已应用" })).toBeTruthy();
});
