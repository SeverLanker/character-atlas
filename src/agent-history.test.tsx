// @vitest-environment happy-dom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { useLibraryHistory, historyReducer } from "./useLibraryHistory";
import type { Library } from "./model";
import { createCharacter } from "./model";
import { dossierCommands } from "./dossier";
afterEach(cleanup);

it("照片导入不排队覆盖 Agent 替换的版本，普通文字编辑仍会合并", () => {
  const { result } = renderHook(useLibraryHistory);
  const role = createCharacter("示例");
  const version = role.versions[0];
  version.profile.portrait = "old.png";
  version.secret.enabled = true;
  const initial: Library = { schemaVersion: 2, characters: [role] };
  act(() => result.current.setLibrary(initial));
  const commands = dossierCommands(result.current.setLibrary, role.id, version.id, false, version);
  const hidden = dossierCommands(result.current.setLibrary, role.id, version.id, true, version);
  const release = result.current.lock();
  expect(() => commands.patchProfile({ portrait: "local.komarig" })).toThrow("尚未应用");
  expect(() => commands.patchSecret({ overrides: { portrait: "local.komarig" } })).toThrow("尚未应用");
  expect(() => hidden.patchProfile({ portrait: "local.komarig" })).toThrow("尚未应用");
  commands.patchProfile({ summary: "保留" });
  const incoming = structuredClone(initial);
  const next = incoming.characters[0].versions[0];
  next.profile.portrait = "new.png";
  next.secret.overrides.portrait = "new-secret.png";
  act(() => {
    result.current.publish({ ...result.current.getState(), current: incoming });
    release();
  });
  const saved = result.current.library!.characters[0].versions[0];
  expect(saved.profile).toMatchObject({ portrait: "new.png", summary: "保留" });
  expect(saved.secret.overrides.portrait).toBe("new-secret.png");
  // A completed write may already be visible to history, before the new input mounts.
  expect(() => commands.patchProfile({ portrait: "local.komarig" })).toThrow("未覆盖");
  expect(() => hidden.patchProfile({ portrait: "local.komarig" })).toThrow("未覆盖");
  expect(() => commands.patchSecret({ overrides: { portrait: "local.komarig" } })).toThrow("未覆盖");
  const retry = dossierCommands(result.current.setLibrary, role.id, version.id, false, saved);
  act(() => retry.patchProfile({ portrait: "retry.komarig" }));
  expect(result.current.library!.characters[0].versions[0].profile.portrait).toBe("retry.komarig");
  act(() => result.current.undo());
  expect(result.current.library!.characters[0].versions[0]).toEqual(saved);
});

it("Agent 锁期间排队的界面修改在接口提交后应用，不丢失或覆盖接口写入", () => {
  const { result } = renderHook(useLibraryHistory);
  const initial: Library = { schemaVersion: 2, characters: [], catalog: [] };
  act(() => result.current.setLibrary(initial));
  let release: () => void = () => {};
  act(() => { release = result.current.lock(); });
  act(() => result.current.setLibrary(lib => ({ ...lib!, characters: [] }), true));
  expect(result.current.getState().current).toBe(initial);
  const state = result.current.getState();
  const entry = { id: "agent", title: "API 写入", kind: "skill" as const, rank: "", text: "", common: false };
  act(() => result.current.publish(historyReducer(state, { type: "set", update: { ...initial, catalog: [entry] }, time: 100, checkpoint: true })));
  act(() => release());
  expect(result.current.library!.catalog).toEqual([entry]);
  expect(result.current.getState().past).toHaveLength(2);
  act(() => result.current.undo());
  expect(result.current.library!.catalog).toEqual([entry]);
  act(() => result.current.undo());
  expect(result.current.library).toEqual(initial);
});
