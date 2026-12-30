// @vitest-environment happy-dom
import "fake-indexeddb/auto";
import { expect, it } from "vitest";
import { assetRefs, createCharacter, duplicateVersion, effectiveProfile, migrateLibrary, validateLibrary, type Library } from "./model";
import { captureLook, changeLook, wearing, type LookAction } from "./lookbook";
import { dossierCommands } from "./dossier";
import { characterToMarkdown } from "./export/markdown";
import { buildSearchIndex } from "./search";
import { compareVersions } from "./compare";
import { appendLibraryImport, exportBackup, loadLibrary, parseBackup, parseLibraryImport, readAsset, restoreBackup, saveLibrary } from "./storage";
import { encodeBackup } from "./backup-codec";

function fixture() {
  const c = createCharacter("同名");
  const v = c.versions[0];
  v.profile.portrait = "builtin:0";
  v.profile.appearance = "墨色眼睛";
  v.secret.enabled = true;
  c.versions.push(duplicateVersion(v, "第二章"));
  const look = { ...captureLook(v.profile, false), name: "夜行", outfit: "靛青斗篷", portrait: "night.png" };
  let lib: Library = { schemaVersion: 2, characters: [c, createCharacter("同名")] };
  const edit = (action: LookAction, secret = false, version = v.id) =>
    lib = changeLook(lib, lib.characters[0], version, secret, action);
  return { c, v, look, edit, read: () => lib };
}

it("造型按角色共享，应用时保留原图，编辑删除不改变既有版本", () => {
  const { c, v, look, edit, read } = fixture();
  edit({ type: "add", look, apply: true });
  const applied = read().characters[0];
  expect(applied.looks?.[1].portrait).toBe("builtin:0");
  expect(applied.versions[0].profile).toMatchObject({ portrait: "night.png", appearance: "墨色眼睛", look: { outfit: "靛青斗篷" } });
  expect(applied.versions[1]).toBe(c.versions[1]);
  expect(v.profile.look).toBeUndefined();
  expect(read().characters[1].looks).toBeUndefined();
  edit({ type: "edit", look: { ...look, outfit: "白色长裙" } });
  edit({ type: "apply", id: look.id }, false, c.versions[1].id);
  edit({ type: "delete", id: look.id });
  const [a, b] = read().characters[0].versions;
  expect(wearing(a.profile, look)).toBe(true);
  expect(wearing(b.profile, look)).toBe(false);
  expect(compareVersions(a,b)).toContainEqual({ path: "当前造型 / 服装", before: "靛青斗篷", after: "白色长裙" });
  expect(buildSearchIndex(read()).some(d => d.ref === "look" && d.text.includes("靛青斗篷"))).toBe(true);
  expect(assetRefs(read())).toEqual(["night.png"]);
  edit({ type: "clear" });
  expect(read().characters[0].versions[0].profile.portrait).toBe("night.png");
  expect(read().characters[0].versions[0].profile.look).toBeUndefined();
});

it("秘密造型不会被表层应用、检索或导出，可以恢复继承", () => {
  const { look, edit, read } = fixture();
  edit({ type: "add", look, apply: true });
  const other = { ...look, secret: true, name: "密使", id: "hidden", portrait: "masked.komarig" };
  edit({ type: "add", look: other, apply: true }, true);
  const role = read().characters[0];
  expect(effectiveProfile(role.versions[0], true).portrait).toBe(other.portrait);
  expect(() => edit({ type: "apply", id: other.id })).toThrow();
  expect(() => edit({ type: "edit", look: { ...other, secret: false } })).toThrow();
  expect(characterToMarkdown(role, read())).not.toContain("密使");
  expect(characterToMarkdown(role, read(), { includeSecret: true })).toContain("密使");
  expect(JSON.stringify(buildSearchIndex(read()))).not.toContain("密使");
  expect(JSON.stringify(buildSearchIndex(read(), true))).toContain("密使");
  edit({ type: "inherit" }, true);
  expect(wearing(effectiveProfile(read().characters[0].versions[0], true), look)).toBe(true);
});

it("纯文字造型不替换立绘，手动更换照片清除旧造型说明", () => {
  const { look, edit, v } = fixture();
  let lib = edit({ type: "add", look: { ...look, portrait: "" }, apply: true });
  const role = lib.characters[0];
  expect(role.versions[0].profile.portrait).toBe(v.profile.portrait);
  const cmd = dossierCommands(update => { if (typeof update === "function") lib = update(lib)!; }, role.id, v.id, false);
  cmd.patchSecret({ overrides: { portrait: "secret.png" } });
  expect(effectiveProfile(lib.characters[0].versions[0], true).look).toBeUndefined();
  cmd.patchProfile({ portrait: "new.png" });
  expect(lib.characters[0].versions[0].profile.look).toBeUndefined();
  expect(lib.characters[0].looks).toHaveLength(1);
});

it("未应用的造型随 ZIP 保存，恢复与追加复制时重映射素材", async () => {
  const { c, look, edit } = fixture();
  edit({ type: "add", look });
  const lib = edit({ type: "add", look: { ...look, id: "private", secret: true, portrait: "other.mavatar" } }, true);
  const bytes = await encodeBackup(lib, async ref => new Uint8Array([ref === "night.png" ? 1 : 2]));
  const restored = await restoreBackup(bytes);
  expect(await loadLibrary()).toEqual(restored);
  const refs = assetRefs(restored);
  expect(refs).toHaveLength(2);
  expect(refs).not.toContain(look.portrait);
  expect(await readAsset(refs[1])).toEqual(new Uint8Array([2]));
  const payload = parseBackup(await exportBackup(restored));
  const merged = await appendLibraryImport(restored, payload, { [c.id]: "copy" });
  expect(merged.characters[2].id).not.toBe(c.id);
  const copy = merged.characters[2].looks![0];
  expect(copy.portrait).not.toBe(refs[0]);
  expect(await readAsset(copy.portrait)).toEqual(new Uint8Array([1]));
  expect(await loadLibrary()).toEqual(merged);
  expect(() => parseLibraryImport(new TextEncoder().encode(JSON.stringify(lib)), "bad.json")).toThrow(/外部图片/);
});

it("旧档无须迁移，失效表单、重复编号、错误范围和非法素材无法写入", async () => {
  const { c, v, look, read, edit } = fixture();
  const old = migrateLibrary({ ...read(), schemaVersion: 1 });
  await saveLibrary(old);
  expect((await loadLibrary())!.characters[0].looks).toBeUndefined();
  edit({ type: "add", look });
  expect(() => changeLook(read(), c, v.id, false, { type: "delete", id: look.id })).toThrow(/已变化/);
  expect(() => edit({ type: "add", look })).toThrow();
  expect(() => edit({ type: "edit", look: { ...look, name: " " } })).toThrow();
  for (const patch of [{ portrait: "../file.png" }, { secret: 0 }, { outfit: "甲".repeat(2001) }, { id: "" }]) {
    expect(() => validateLibrary({ schemaVersion: 2, characters: [{ ...c, looks: [{ ...look, ...patch }] }] })).toThrow();
  }
});
