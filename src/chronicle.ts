import { effectiveProfile, validateLibrary, type Character, type Library, type RelationshipChange, type Version, type World, type WorldEvent } from "./model.ts";
import type { GraphProfile } from "./graph";
import type { WorldScope } from "./worlds";

/** Display-only names. Stored character IDs remain the sole link targets. */
export function distinguishMembers(people: Character[]): Character[] {
  const counts = new Map<string, number>();
  for (const c of people) counts.set(c.name, (counts.get(c.name) ?? 0) + 1);
  const position = new Map<string, number>();
  return people.map(c => {
    if (counts.get(c.name) === 1) return c;
    const n = (position.get(c.name) ?? 0) + 1;
    position.set(c.name, n);
    return { ...c, name: c.name + " · " + n };
  });
}

export interface Moment {
  key: string;
  type: "世界事件" | "剧情版本" | "个人经历";
  date: string;
  order?: number;
  title: string;
  text: string;
  members: string[];
  event?: WorldEvent;
  versionId?: string;
  hidden?: boolean;
  inheritedDate?: boolean;
}

// Never use Date.parse on fictional calendars. Unknown dates stay unplaced.
export function storyOrder(date: string): number | undefined {
  const s = date.trim();
  if (!/^\d{1,6}$/.test(s) && !/\d\s*年|\d[-./]\d/.test(s)) return;
  const match = /^(?:[^\d\s]{0,12}\s*)?(\d{1,6})(?:\s*年(?:\s*[·・]?\s*(?:(\d{1,2})\s*月(?:\s*(\d{1,2})\s*日?)?|([春夏秋冬])))?|[-./](\d{1,2})(?:[-./](\d{1,2}))?|(?=$))(?=$|[\s·・，,：:])/u.exec(s);
  if (!match) return;
  const [, year, m, d, season, isoMonth, isoDay] = match;
  const month = season ? ("春夏秋冬".indexOf(season) + 1) * 3 : Number(m ?? isoMonth ?? 0);
  const day = Number(d ?? isoDay ?? 0);
  if (month > 12 || day > 31 || (!month && (m || isoMonth)) || (!day && (d || isoDay))) return;
  return Number(year) * 10000 + month * 100 + day;
}

export function timeline(world: World, people: Character[], scope: WorldScope, secrets = false): Moment[] {
  const rows: Moment[] = [];
  if (scope === "public" && world.visibility !== "public") return rows;
  for (const event of world.events ?? []) {
    if (scope === "public" && event.visibility !== "public") continue;
    const participants = event.participants.map(p => scope === "public" ?
      { characterId: p.characterId, perspective: p.perspective } : secrets ? p :
      { characterId: p.characterId, versionId: p.versionId, perspective: p.perspective });
    rows.push({ key: "event:" + event.id, type: "世界事件", event: { ...event, participants },
      members: participants.map(p => p.characterId), title: event.title, date: event.date,
      order: event.order ?? storyOrder(event.date), text: event.text });
  }
  if (scope === "owner") for (const character of people) {
    const seen = new Set<string>();
    for (const version of character.versions) {
      const key = JSON.stringify([character.id, version.id]);
      rows.push({ key, type: "剧情版本", members: [character.id], versionId: version.id, title: version.name,
        date: version.date, order: storyOrder(version.date), text: version.note });
      const secretEntries = secrets && version.secret.enabled ? version.secret.overrides.events ?? [] : [];
      for (const [entries, hidden] of [[version.profile.events, false], [secretEntries, true]] as const) {
        for (const [i, entry] of entries.entries()) {
          const identity = JSON.stringify([entry.id, entry.title, entry.text, hidden]);
          if (seen.has(identity)) continue;
          seen.add(identity);
          const explicit = storyOrder(entry.title);
          const date = explicit === undefined ? version.date : entry.title.split(/[·・：:]/)[0].trim();
          const title = explicit === undefined ? entry.title : entry.title.replace(/^[^·・：:]+[·・：:]\s*/, "") || entry.title;
          rows.push({ key: JSON.stringify([character.id, version.id, hidden, entry.id, i]), type: "个人经历",
            members: [character.id], versionId: version.id, hidden, inheritedDate: explicit === undefined && !!version.date,
            date, order: explicit ?? storyOrder(version.date), title, text: entry.text });
        }
      }
    }
  }
  const priority = { 剧情版本: 0, 个人经历: 1, 世界事件: 2 };
  return rows.sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity) || priority[a.type] - priority[b.type]);
}

export function writeEvent(library: Library, worldId: string, event: WorldEvent, action: "add" | "edit" | "delete"): Library {
  const world = library.worlds?.find(w => w.id === worldId);
  if (!world) throw new Error("这个世界已不存在");
  const events = world.events ?? [];
  const exists = events.some(e => e.id === event.id);
  if (exists !== (action !== "add")) throw new Error("事件已变动，请重新打开");
  if (action !== "delete") {
    const members = new Map(library.characters.filter(c => c.worldId === worldId).map(c => [c.id, c]));
    for (const p of event.participants) {
      const role = members.get(p.characterId);
      if (!role || (p.versionId && !role.versions.some(v => v.id === p.versionId)))
        throw new Error("请重新选择已移出的参与者或失效的剧情版本");
    }
  }
  const nextEvents = action === "add" ? [...events, event] : action === "edit" ?
    events.map(e => e.id === event.id ? event : e) : events.filter(e => e.id !== event.id);
  const updated = { ...world, events: nextEvents, updatedAt: new Date().toISOString() };
  const next = { ...library, worlds: library.worlds!.map(w => w.id === worldId ? updated : w) };
  validateLibrary(next);
  return next;
}

export function changeName(change: RelationshipChange) {
  return change.action === "end" ? "结束关系" : change.action === "inherit" ? "恢复档案关系" : change.label;
}

// Replay the full chronology, never the search results. Overrides are directional
// and survive version switches until another event ends or releases them.
export function relationshipsAt(people: Character[], rows: Moment[], cursor: number, scope: WorldScope, secrets = false) {
  const members = new Map(people.map(c => [c.id, c]));
  const versions = new Map<string, Version>();
  const overrides = new Map<string, Map<string, string | null>>();
  if (scope === "owner") for (const c of people) {
    const first = c.versions[0];
    if (storyOrder(first.date) === undefined) versions.set(c.id, first);
  }
  function apply(from: string, to: string, c: RelationshipChange) {
    if (!members.has(from) || !members.has(to)) return;
    const targets = overrides.get(from) ?? new Map<string, string | null>();
    if (c.action === "inherit") targets.delete(to);
    else targets.set(to, c.action === "end" ? null : c.label);
    overrides.set(from, targets);
  }
  for (const row of rows.slice(0, cursor + 1)) {
    if (row.order === undefined || (scope === "public" && row.event?.visibility !== "public")) continue;
    if (row.type === "剧情版本" && scope === "owner") {
      const version = members.get(row.members[0])?.versions.find(v => v.id === row.versionId);
      if (version) versions.set(row.members[0], version);
    }
    if (!row.event) continue;
    if (scope === "owner") for (const p of row.event.participants) {
      const version = members.get(p.characterId)?.versions.find(v => v.id === p.versionId);
      if (version) versions.set(p.characterId, version);
    }
    for (const c of row.event.changes) {
      apply(c.from, c.to, c);
      if (c.mutual) apply(c.to, c.from, c);
    }
  }
  const profiles = new Map<string, GraphProfile>();
  for (const person of people) {
    const v = versions.get(person.id);
    const profile = v && (secrets && scope === "owner" ? effectiveProfile(v, true) : v.profile);
    const targets = overrides.get(person.id);
    const relationships = (profile?.relationships ?? []).filter(r => r.targetCharacterId &&
      members.has(r.targetCharacterId) && !targets?.has(r.targetCharacterId));
    for (const [targetCharacterId, title] of targets ?? []) {
      if (title) relationships.push({ id: targetCharacterId, title, text: "", targetCharacterId });
    }
    profiles.set(person.id, { portrait: profile?.portrait ?? "", relationships });
  }
  return { versions, profiles };
}
