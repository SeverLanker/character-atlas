import { expect, it } from "vitest";
import { dossierCommands } from "./dossier";
import { historyReducer, type HistoryState, type Update } from "./history";
import { createCharacter, effectiveProfile, type Library } from "./model";
import { encodeBackup, parseBackup } from "./backup-codec";
import { parseCharacterZip } from "./character-import";

function fixture() {
  const character = createCharacter("示例");
  const version = character.versions[0];
  version.secret.enabled = true;
  const library: Library = { schemaVersion: 2, characters: [character] };
  let state: HistoryState = { current: library, past: [], future: [], time: 0, group: false };
  const send = (update: Update, checkpoint = false) => {
    state = historyReducer(state, { type: "set", update, checkpoint, time: 1 });
  };
  const commands = (hidden: boolean) => dossierCommands(send, character.id, version.id, hidden);
  return { library, send, commands, read: () => state };
}

it("公开与隐藏编辑按执行时的版本合并，继承可撤销", () => {
  const { commands, read } = fixture();
  const secret = commands(true);
  commands(false).patchProfile({ portrait: "a.komarig" });
  secret.patchProfile({ portrait: "b.komarig" });
  secret.inherit(["portrait"], true);
  expect(effectiveProfile(read().current!.characters[0].versions[0], true).portrait).toBe("a.komarig");
  const previous = historyReducer(read(), { type: "undo" }).current!.characters[0].versions[0];
  expect(previous.profile.portrait).toBe("a.komarig");
  expect(effectiveProfile(previous, true).portrait).toBe("b.komarig");
});

it("排队的秘密照片更新保留编辑期间更改的字段，恢复继承只清除照片", () => {
  const { library, commands, read, send } = fixture();
  const character = library.characters[0], version = character.versions[0];
  const queue: Update[] = [];
  const deferred = dossierCommands(update => queue.push(update), character.id, version.id, false);
  deferred.patchSecret({ overrides: { portrait: "new.komarig" } });
  commands(false).patchProfile({ portrait: "public.komarig" });
  commands(true).patchProfile({ summary: "新简介", basics: { name: "保留" } });
  send(queue[0]);
  const current = () => read().current!.characters[0].versions[0];
  expect(current().secret.overrides).toEqual({ summary: "新简介", basics: { name: "保留" }, portrait: "new.komarig" });
  commands(false).inherit(["portrait"]);
  expect(current().secret.overrides).toEqual({ summary: "新简介", basics: { name: "保留" } });
  expect(effectiveProfile(current(), true).portrait).toBe("public.komarig");
});

it("排队期间目标版本被替换时不写入其他版本，不产生撤销记录", () => {
  const { commands, send, read } = fixture();
  const stale = commands(true);
  const current = read().current!;
  const character = current.characters[0];
  send({ ...current, characters: [{ ...character, defaultVersionId: "new", versions: [{ ...character.versions[0], id: "new" }] }] });
  const before = read();
  stale.patchProfile({ portrait: "removed.png" });
  expect(read()).toBe(before);
});

it("异步提交立绘若已失去原角色或版本则报错，不把无操作当作保存成功", () => {
  const { library, read, send } = fixture();
  const character = library.characters[0], version = character.versions[0];
  const stale = dossierCommands(send, character.id, version.id, false, version);
  const other = createCharacter("其他角色");
  for (const characters of [[{ ...character, versions: other.versions }], [other]]) {
    send({ ...library, characters });
    const before = read();
    expect(() => stale.patchProfile({ portrait: "new.komarig" })).toThrow("已移除");
    expect(() => stale.patchSecret({ overrides: { portrait: "new.komarig" } })).toThrow("已移除");
    expect(read()).toBe(before);
  }
});

it("界面备份与 Agent 角色导入复用同一解析规则", async () => {
  const { commands, read } = fixture();
  commands(false).patchProfile({ portrait: "a.png" });
  commands(true).patchProfile({ portrait: "b.komarig" });
  const bytes = await encodeBackup(read().current!, async ref => Uint8Array.of(ref === "a.png" ? 1 : 2));
  const ui = parseBackup(bytes);
  const agent = parseCharacterZip(bytes);
  expect(agent.library.characters).toEqual(ui.library.characters);
  expect(agent.assets).toEqual(ui.assets);
  expect(Array.from(agent.assets["b.komarig"])).toEqual([2]);
});
