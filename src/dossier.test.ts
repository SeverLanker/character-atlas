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
