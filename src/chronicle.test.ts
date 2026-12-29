// @vitest-environment happy-dom
import "fake-indexeddb/auto";
import { expect, it } from "vitest";
import { buildRelationshipGraph } from "./graph";
import { distinguishMembers, relationshipsAt, storyOrder, timeline, writeEvent } from "./chronicle";
import { createCharacter, duplicateVersion, migrateLibrary, validateLibrary, type Library, type WorldEvent } from "./model";
import { agentVisibleLibrary, assignCharacterWorld, createWorld, deleteWorld } from "./worlds";
import { exportBackup, loadLibrary, restoreBackup, saveLibrary } from "./storage";
import { mergeLibraries } from "./merge";
import { subsetLibrary } from "./batch";
import { seedLibrary } from "./seed";

function sample() {
  const a = createCharacter("舟"), b = createCharacter("月");
  const world = createWorld("新港", "", "public");
  a.worldId = b.worldId = world.id;
  const v = a.versions[0];
  v.date = "2044-01-01";
  v.profile.relationships = [{ id: "r", targetCharacterId: b.id, title: "旧友", text: "" }];
  v.profile.events = [{ id: "past", title: "2040-01-01 · 抵达", text: "独自上岸" }];
  const later = duplicateVersion(v, "离开");
  later.date = "2046-01-01";
  later.profile.relationships[0].title = "陌生人";
  later.secret.enabled = true;
  later.secret.overrides.relationships = [{ id: "r", title: "内应", text: "", targetCharacterId: b.id }];
  later.secret.overrides.events = [{ id: "secret", title: "暗号", text: "回声" }];
  a.versions.push(later);
  a.defaultVersionId = later.id;
  const event: WorldEvent = { id: "meet", date: "2045-02-06", title: "共同出航", visibility: "public", text: "海图",
    participants: [{ characterId: a.id, versionId: v.id, perspective: "船长", secretNote: "藏起名单" }, { characterId: b.id, perspective: "水手" }],
    changes: [{ from: a.id, to: b.id, label: "同伴", mutual: true, action: "set" }] };
  const library: Library = { schemaVersion: 2, characters: [a, b], worlds: [world] };
  return { a, b, v, later, world, library, event };
}

it("按剧情时间而非创建顺序排列，角色经历去重且不把默认未来版本提前", () => {
  const { world, library, event, a } = sample();
  world.events = [event];
  const rows = timeline(world, library.characters, "owner");
  expect(rows.map(r => r.title)).toEqual(["抵达", "初始设定", "共同出航", "离开", "初始设定"]);
  expect(JSON.stringify(rows)).not.toMatch(/回声|藏起名单/);
  const at = (i: number) => relationshipsAt(library.characters, rows, i, "owner").profiles.get(a.id)!.relationships[0]?.title;
  expect([0,1,2,3].map(at)).toEqual([undefined, "旧友", "同伴", "同伴"]);
  expect(buildRelationshipGraph(library).edges[0].labels[0].title).toBe("陌生人");
  expect(storyOrder("雾历 204 年 · 秋")).toBe(2040900);
  expect(storyOrder("204.09.23 · 审讯")).toBe(2040923);
  expect(storyOrder("2045年3月2日")).toBe(20450302);
  expect(storyOrder("2045-16-13")).toBeUndefined();
  expect(storyOrder("红潮之后")).toBeUndefined();
  expect(storyOrder("任务 2")).toBeUndefined();
  expect(storyOrder("2045-00-01")).toBeUndefined();
  expect(storyOrder("2045-01-00")).toBeUndefined();
});

it("双向关系可分化、单向结束、恢复跟随，回看不改变角色原件", () => {
  const { world, library, event, a, b } = sample();
  const before = structuredClone(library.characters);
  const next = (id: string, order: number, action: "set" | "end" | "inherit"): WorldEvent => ({
    ...event, date: "第三纪", participants: event.participants.map(p => ({ ...p, versionId: undefined })),
    id, order, changes: [{ ...event.changes[0], action, mutual: false, label: action === "set" ? "仇敌" : "" }],
  });
  world.events = [next("resume", 20470103, "inherit"), event, next("end", 20470102, "end"), next("fight", 20470101, "set")];
  const rows = timeline(world, library.characters, "owner");
  function snapshot(id: string, secret = false) {
    const at = relationshipsAt(library.characters, rows, rows.findIndex(r => r.event?.id === id), "owner", secret);
    return [a,b].map(c => at.profiles.get(c.id)?.relationships[0]?.title);
  }
  expect(snapshot("fight")).toEqual(["仇敌","同伴"]);
  expect(snapshot("end")).toEqual([undefined,"同伴"]);
  expect(snapshot("resume")).toEqual(["陌生人","同伴"]);
  expect(snapshot("resume",true)).toEqual(["内应","同伴"]);
  expect(snapshot("meet")).toEqual(["同伴","同伴"]);
  expect(library.characters).toEqual(before);
});

it("私有事件与个人秘密不进入公开时间线、公开关系或 Agent 世界数据", () => {
  const { world, library, event } = sample();
  world.events = [event, { ...event, id: "private", title: "秘密交易", visibility: "private",
    changes: [{ ...event.changes[0], label: "私下雇佣" }] }];
  const rows = timeline(world, library.characters, "public", true);
  expect(rows).toHaveLength(1);
  expect(rows[0].event?.participants[0]).not.toHaveProperty("versionId");
  const graph = buildRelationshipGraph(library, relationshipsAt(library.characters, rows, 0, "public", true).profiles);
  const external = JSON.stringify([rows, graph, agentVisibleLibrary(library).worlds]);
  expect(external).not.toMatch(/藏起名单|秘密交易|私下雇佣|内应|暗号|陌生人/);
  expect(external).toContain("同伴");
  expect(JSON.stringify(timeline(world, library.characters, "owner", true))).toMatch(/藏起名单/);
  expect(JSON.stringify(subsetLibrary(library, [library.characters[0].id]).worlds)).not.toContain("共同出航");
  expect(world.events[0].participants[0].secretNote).toBe("藏起名单");
});

it("拒绝重复方向、无效参与者、过长文本、无效编号和重复写入", () => {
  const { world, library, event } = sample();
  const save = (patch: Partial<WorldEvent>) => writeEvent(library, world.id, { ...event, ...patch }, "add");
  expect(() => save({ changes: [...event.changes, event.changes[0]] })).toThrow(/方向/);
  expect(() => save({ participants: [] })).toThrow(/关系双方/);
  expect(() => save({ text: "文".repeat(20001) })).toThrow();
  expect(() => save({ order: Infinity })).toThrow();
  expect(() => save({ id: "失效!" })).toThrow();
  expect(() => save({ title: "  " })).toThrow();
  expect(() => writeEvent(save({}), world.id, event, "add")).toThrow();
  expect(() => validateLibrary({ ...library, worlds: [{ ...world, events: [event, event] }] })).toThrow();
  expect(library.worlds![0].events).toBeUndefined();
});

it("角色移出后保留事件，无效引用不再建边，删除世界不删除角色", () => {
  const { world, library, event, b } = sample();
  world.events = [event];
  const moved = assignCharacterWorld(library, b.id, null);
  const local = moved.characters.filter(c => c.worldId === world.id);
  const stages = relationshipsAt(local, timeline(world, local, "owner"), 3, "owner");
  expect([...stages.profiles.values()][0].relationships).toHaveLength(0);
  expect(() => writeEvent(moved, world.id, event, "edit")).toThrow(/失效/);
  expect(writeEvent(moved, world.id, event, "delete").worlds![0].events).toHaveLength(0);
  expect(deleteWorld(moved, world.id).characters).toHaveLength(2);
});

it("同名角色及副本按 ID 关联，复制时同步切换版本和双向关系", () => {
  const { world, library, event, a, b } = sample();
  a.name = b.name;
  expect(distinguishMembers([a, b]).map(c => c.name)).toEqual(["月 · 1", "月 · 2"]);
  expect(a.name).toBe("月");
  world.events = [event];
  const old = { schemaVersion: 2 as const, characters: [a,b], worlds: [{ ...world, events: [] }] };
  const result = mergeLibraries(old, library, { [a.id]: "copy", [b.id]: "copy" });
  const [, , first, second] = result.characters;
  const saved = result.worlds![0].events![0];
  expect(saved.participants[0]).toMatchObject({ characterId: first.id, versionId: first.versions[0].id });
  expect(saved.changes[0]).toMatchObject({ from: first.id, to: second.id });
  expect(mergeLibraries(result, library, {}).worlds![0].events).toHaveLength(1);
  expect(event.participants[0].characterId).toBe(a.id);
});

it("完整库在 IndexedDB 重开和完整 ZIP 恢复后保留事件、秘密记录与关系，旧档不自动补写示例", async () => {
  const library = migrateLibrary(seedLibrary());
  await saveLibrary(library);
  expect(await loadLibrary()).toEqual(library);
  const zip = await exportBackup(library);
  const legacy = migrateLibrary({ schemaVersion: 1, characters: [createCharacter("旧角色")] });
  expect(legacy.worlds).toBeUndefined();
  await saveLibrary(legacy);
  await restoreBackup(zip);
  expect((await loadLibrary())!.worlds).toEqual(library.worlds);
});
