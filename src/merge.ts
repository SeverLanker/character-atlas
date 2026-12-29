import { uid, validateLibrary, type Character, type Library } from "./model.ts";

export type ImportChoice = "skip" | "replace" | "copy";
export type ImportChoices = Record<string, ImportChoice>;
export function defaultImportChoice(current: Library, character: Character): ImportChoice {
  return current.characters.some((row) => row.id === character.id) ? "skip" : "copy";
}
function appendById<T extends { id: string }>(current: T[] | undefined, incoming: T[] | undefined): T[] | undefined {
  if (!incoming?.length) return current;
  const rows = current ? [...current] : [];
  const seen = new Set(rows.map((item) => item.id));
  for (const item of incoming) {
    if (seen.has(item.id)) continue;
    rows.push(structuredClone(item));
    seen.add(item.id);
  }
  return rows;
}
function freshCharacter(source: Character): Character {
  const clone = structuredClone(source);
  clone.id = uid();
  const defaultIndex = source.versions.findIndex((version) => version.id === source.defaultVersionId);
  function freshIds(value: unknown) {
    if (!value || typeof value !== "object") return;
    for (const [key, child] of Object.entries(value)) {
      if (key === "id") (value as Record<string, unknown>)[key] = uid();
      else freshIds(child);
    }
  }
  freshIds(clone.versions);
  clone.defaultVersionId = clone.versions[Math.max(0, defaultIndex)].id;
  return clone;
}
export function mergeLibraries(current: Library, incoming: Library, choices: ImportChoices): Library {
  validateLibrary(current); validateLibrary(incoming);
  const result = structuredClone(current);
  result.schemaVersion = 2;
  const prepared = new Map<string, Character>();
  for (const character of incoming.characters) {
    const choice = choices[character.id] ?? defaultImportChoice(current, character);
    if (choice !== 'skip') prepared.set(character.id, choice === 'copy' && current.characters.some(c => c.id === character.id) ? freshCharacter(character) : structuredClone(character));
  }
  for (const clone of prepared.values()) {
    for (const version of clone.versions) {
      for (const profile of [version.profile, version.secret.overrides]) {
        for (const relation of profile.relationships ?? []) {
          if (relation.targetCharacterId && prepared.has(relation.targetCharacterId)) relation.targetCharacterId = prepared.get(relation.targetCharacterId)!.id;
        }
      }
    }
  }
  for (const character of incoming.characters) {
    const choice = choices[character.id] ?? defaultImportChoice(current, character);
    if (choice === "skip") continue;
    const index = result.characters.findIndex((row) => row.id === character.id);
    if (choice === "replace" && index >= 0) result.characters[index] = prepared.get(character.id)!;
    else result.characters.push(prepared.get(character.id)!);
  }
  // Remap both ends and the bound version when a conflicting character was copied.
  // A matching world retains its local metadata and events with the same ID.
  const sources = new Map(incoming.characters.map(c => [c.id, c]));
  const remap = (id: string) => prepared.get(id)?.id ?? id;
  for (const world of incoming.worlds ?? []) {
    let destination = result.worlds?.find(w => w.id === world.id);
    if (!destination) {
      destination = structuredClone(world);
      delete destination.events;
      (result.worlds ??= []).push(destination);
    }
    const seen = new Set(destination.events?.map(event => event.id));
    for (const event of world.events ?? []) {
      if (seen.has(event.id)) continue;
      const copy = structuredClone(event);
      for (const p of copy.participants) {
        const source = sources.get(p.characterId);
        const target = prepared.get(p.characterId);
        if (source && target && p.versionId) {
          const index = source.versions.findIndex(v => v.id === p.versionId);
          if (index >= 0) p.versionId = target.versions[index].id;
        }
        p.characterId = remap(p.characterId);
      }
      for (const c of copy.changes) { c.from = remap(c.from); c.to = remap(c.to); }
      (destination.events ??= []).push(copy);
    }
  }
  result.archiveRoots = appendById(result.archiveRoots, incoming.archiveRoots);
  result.externalArchives = appendById(result.externalArchives, incoming.externalArchives);
  if (incoming.catalog?.length) {
    result.catalog ??= [];
    for (const entry of incoming.catalog) {
      const previous = result.catalog.find((row) => row.id === entry.id);
      if (previous && Object.keys({ ...previous, ...entry }).every((key) => JSON.stringify((previous as unknown as Record<string, unknown>)[key]) === JSON.stringify((entry as unknown as Record<string, unknown>)[key]))) continue;
      result.catalog.push({ ...entry, id: previous ? uid() : entry.id });
    }
  }
  validateLibrary(result);
  return result;
}
