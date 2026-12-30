import {
  blankCoc,
  mergeCoc,
  validateCoc,
  type CocSheet,
  type CocPatch,
} from "./coc.ts";
import { validAnatomyFields, type AnatomyFields } from "./anatomy.ts";
import { validateBody, validateBodyImages, type BodyProfile, type BodyImages } from "./body.ts";
import { validateDocuments, type CharacterDocument } from "./documents.ts";
import { isSafeRelativePath, isStableId } from "./external-archives.ts";
export type Page = "archive" | "skills" | "collection" | "status";
export type Theme = "prison" | "noir" | "clinical";
export interface Basics {
  name: string;
  alias: string;
  age: string;
  gender: string;
  species: string;
  occupation: string;
  affiliation: string;
  height: string;
  weight: string;
  blood: string;
  birthday: string;
  birthplace: string;
  residence?: string;
  measurements?: string;
  code: string;
}
export interface Entry {
  id: string;
  title: string;
  text: string;
}
export interface Relationship extends Entry {
  targetCharacterId?: string;
}
export interface Attribute {
  id: string;
  name: string;
  value: number;
}
export interface Skill extends Entry {
  rank: string;
  kind?: "skill" | "spell" | "specialty";
  common?: boolean;
  featured?: boolean;
}
export function isProminentAbility(skill: Skill): boolean {
  if (skill.featured) return true;
  if (skill.common) return false;
  const rank = skill.rank.trim();
  if (/^(入门|初学|初级|基础|普通|低级|新手)(?:级|阶段)?$/.test(rank)) return false;
  const level = rank.match(/^(?:lv\.?\s*|等级\s*)?(\d+)(?:级)?$/i);
  return !level || Number(level[1]) > 2;
}
export type CatalogKind = "skill" | "spell" | "specialty" | "item";
export interface CatalogEntry extends Entry {
  world?: string;
  createdAt?: string;
  updatedAt?: string;
  tags?: string[];
  favorite?: boolean;
  /** Free-text origin, e.g. a document path. */
  source?: string;
  /** Identifier inside an external system, e.g. "D-32". */
  sourceId?: string;
  /** Unrecognised import columns, kept verbatim and exported back. */
  extra?: Record<string, string>;
  kind: CatalogKind;
  rank: string;
  common: boolean;
}
export interface Item extends Entry {
  image: string;
}
export interface Photo {
  id: string;
  image: string;
  caption: string;
}
export interface Condition extends Entry, AnatomyFields {
  area: string;
  severity: "stable" | "notice" | "danger";
}
export interface LookDetails {
  name: string;
  occasion: string;
  outfit: string;
  hair: string;
  accessories: string;
}
export interface CharacterLook extends LookDetails {
  id: string;
  portrait: string;
  secret: boolean;
  favorite: boolean;
}
export interface Profile {
  /** Applied description, independent of subsequent library edits. */
  look?: LookDetails;
  basics: Basics;
  portrait: string;
  quote: string;
  summary: string;
  personality: string;
  appearance: string;
  background: string;
  events: Entry[];
  relationships: Relationship[];
  customFields: Entry[];
  attributes: Attribute[];
  skills: Skill[];
  items: Item[];
  gallery: Photo[];
  conditions: Condition[];
  statusNote: string;
  coc?: CocSheet;
  display?: { hideEmpty: boolean; hiddenBasics: (keyof Basics)[] };
  /** 可选 body-validator 体型数据与正 / 背面图（secret 中整体覆盖）。 */
  body?: BodyProfile;
  /** Optional artwork, independent of body parameters; secret overrides replace both sides. */
  bodyImages?: BodyImages;
  /** Undefined preserves the legacy identity preview; [] explicitly means no documents. */
  documents?: CharacterDocument[];
}
export type Overrides = Omit<Partial<Profile>, "basics" | "coc"> & {
  basics?: Partial<Basics>;
  coc?: CocPatch;
};
export interface Secret {
  enabled: boolean;
  label: string;
  trigger: "portrait" | "name" | "emblem";
  theme: Theme;
  overrides: Overrides;
}
export interface Version {
  id: string;
  name: string;
  date: string;
  note: string;
  profile: Profile;
  secret: Secret;
  createdAt: string;
  updatedAt: string;
}
export type Visibility = "private" | "public";
/** Explicit cross-world pointer. The target may be missing; it is never resolved by name. */
export interface WorldLink {
  id: string;
  targetWorldId: string;
  note: string;
}
export interface EventParticipant {
  characterId: string;
  versionId?: string;
  perspective: string;
  secretNote?: string;
}
export interface RelationshipChange {
  from: string;
  to: string;
  action: "set" | "end" | "inherit";
  label: string;
  mutual: boolean;
}
export interface WorldEvent {
  id: string;
  title: string;
  date: string;
  order?: number;
  text: string;
  visibility: Visibility;
  participants: EventParticipant[];
  changes: RelationshipChange[];
}
/** A world is its id. `name` is a label and may duplicate another world's name. */
export interface World {
  id: string;
  name: string;
  summary: string;
  visibility: Visibility;
  links: WorldLink[];
  events?: WorldEvent[];
  createdAt: string;
  updatedAt: string;
}
/** Relocatable root. The absolute directory is not stored here. */
export interface ArchiveRoot {
  id: string;
  label: string;
  createdAt: string;
  updatedAt: string;
}
/**
 * Read-only pointer to a file the user selected under an `ArchiveRoot`.
 * `relativePath` is not an absolute path and is not updated when the file moves.
 */
export interface ExternalArchiveRef {
  id: string;
  title: string;
  rootId: string;
  relativePath: string;
  worldId?: string;
  visibility: Visibility;
  note: string;
  createdAt: string;
  updatedAt: string;
}
export interface Character {
  id: string;
  name: string;
  /** Shelf group, kept verbatim. Not a world id; equal strings are not merged into one world. */
  collection: string;
  /** Explicit world assignment. Absent means unassigned, even when `collection` matches a world name. */
  worldId?: string;
  favorite: boolean;
  accent: string;
  looks?: CharacterLook[];
  versions: Version[];
  defaultVersionId?: string;
  createdAt: string;
  updatedAt: string;
}
export interface Library {
  catalog?: CatalogEntry[];
  schemaVersion: 1 | 2;
  characters: Character[];
  /** Omitted on old libraries. Treat absence as an empty list; do not invent worlds from `collection`. */
  worlds?: World[];
  archiveRoots?: ArchiveRoot[];
  externalArchives?: ExternalArchiveRef[];
}
export const uid = () => crypto.randomUUID();
export const now = () => new Date().toISOString();
export const basicLabels: Record<keyof Basics, string> = {
  name: "姓名",
  alias: "别名",
  age: "年龄",
  gender: "性别",
  species: "族裔",
  occupation: "身份 / 职业",
  affiliation: "所属",
  height: "身高",
  weight: "体重",
  blood: "血型",
  birthday: "生日",
  birthplace: "出生地",
  residence: "居住地",
  measurements: "三围",
  code: "身份编号",
};
export const pageMeta: { id: Page; name: string; en: string }[] = [
  { id: "archive", name: "详细档案", en: "DOSSIER" },
  { id: "skills", name: "属性与技能", en: "ABILITIES" },
  { id: "collection", name: "收藏与影像", en: "COLLECTION" },
  { id: "status", name: "身体状态", en: "CONDITION" },
];
export function effectiveProfile(version: Version, hidden: boolean): Profile {
  if (!hidden || !version.secret.enabled) return version.profile;
  const { basics, coc, ...rest } = version.secret.overrides;
  const profile = {
    ...version.profile,
    ...rest,
    basics: { ...version.profile.basics, ...basics },
    coc: mergeCoc(version.profile.coc ?? blankCoc(), coc),
  };
  if (rest.portrait !== undefined && !rest.look) delete profile.look;
  return profile;
}
export function blankProfile(name = "未命名角色"): Profile {
  return {
    basics: {
      name,
      alias: "",
      age: "",
      gender: "",
      species: "",
      occupation: "",
      affiliation: "",
      height: "",
      weight: "",
      blood: "",
      birthday: "",
      birthplace: "",
      residence: "",
      measurements: "",
      code: "OC-" + Math.floor(100 + Math.random() * 900),
    },
    portrait: "",
    quote: "",
    summary: "",
    personality: "",
    appearance: "",
    background: "",
    events: [],
    relationships: [],
    customFields: [],
    attributes: [],
    coc: blankCoc(),
    display: { hideEmpty: true, hiddenBasics: [] },
    skills: [],
    items: [],
    gallery: [],
    conditions: [],
    statusNote: "",
  };
}
export function createCharacter(
  name: string,
  collection = "未分类",
): Character {
  const time = now();
  const initialId = uid();
  return {
    id: uid(),
    name,
    defaultVersionId: initialId,
    collection,
    favorite: false,
    accent: "#53695c",
    createdAt: time,
    updatedAt: time,
    versions: [
      {
        id: initialId,
        name: "初始设定",
        date: "",
        note: "",
        profile: blankProfile(name),
        secret: {
          enabled: false,
          label: "隐藏档案",
          trigger: "portrait",
          theme: "prison",
          overrides: {},
        },
        createdAt: time,
        updatedAt: time,
      },
    ],
  };
}
export function duplicateVersion(version: Version, name: string): Version {
  const clone = structuredClone(version);
  const time = now();
  return { ...clone, id: uid(), name, createdAt: time, updatedAt: time };
}
export function assetRefs(library: Library): string[] {
  const refs = new Set<string>();
  for (const c of library.characters) {
    for (const look of c.looks ?? [])
      if (look.portrait && !look.portrait.startsWith("builtin:")) refs.add(look.portrait);
    for (const v of c.versions)
      for (const p of [v.profile, v.secret.overrides]) {
        for (const ref of [
          p.portrait,
          ...(p.items ?? []).map((i) => i.image),
          ...(p.gallery ?? []).map((i) => i.image),
          ...(p.documents ?? []).map((i) => i.portrait),
          p.body?.front,
          p.body?.back,
          p.bodyImages?.front,
          p.bodyImages?.back,
          p.bodyImages?.frontMap,
          p.bodyImages?.backMap,
        ])
          if (ref && !ref.startsWith("builtin:")) refs.add(ref);
      }
  }
  return [...refs];
}
const isObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error("备份格式错误：" + message);
}
function validPortrait(ref: unknown): ref is string {
  return typeof ref === "string" && (!ref || /^builtin:[0-2]$/.test(ref) ||
    /^[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp|gif|mp4|webm|mavatar|komarig)$/.test(ref));
}
function validateLookDetails(value: unknown) {
  check(isObject(value) && typeof value.name === "string" && value.name.trim() && value.name.length <= 100, "造型名称无效");
  for (const key of ["occasion", "outfit", "hair", "accessories"]) {
    const field = value[key];
    check(typeof field === "string" && field.length <= (key === "occasion" ? 100 : 2000), "造型说明无效");
  }
}
function validateLooks(looks: unknown) {
  if (looks === undefined) return;
  check(Array.isArray(looks) && looks.length <= 500, "每个角色最多收录 500 套造型");
  const ids = new Set<string>();
  for (const look of looks) {
    check(isObject(look) && isStableId(look.id) && !ids.has(look.id), "造型编号无效或重复");
    ids.add(look.id);
    check(typeof look.secret === "boolean" && typeof look.favorite === "boolean", "造型标记无效");
    check(validPortrait(look.portrait), "造型图片引用无效");
    validateLookDetails(look);
  }
}
function validatePartialProfile(v: unknown, partial = false): void {
  check(isObject(v), "档案内容无效");
  if (v.look !== undefined) validateLookDetails(v.look);
  const strings = [
    "portrait",
    "quote",
    "summary",
    "personality",
    "appearance",
    "background",
    "statusNote",
  ];
  if (!partial || v.basics !== undefined) {
    check(isObject(v.basics), "身份信息缺失");
    for (const key of Object.keys(basicLabels))
      if ((!partial || v.basics[key] !== undefined) && !(["residence", "measurements"].includes(key) && v.basics[key] === undefined))
        check(typeof v.basics[key] === "string", "身份字段无效");
  }
  for (const k of strings)
    if (!partial || v[k] !== undefined)
      check(typeof v[k] === "string", "文字字段无效");
  for (const k of [
    "events",
    "relationships",
    "customFields",
    "attributes",
    "skills",
    "items",
    "gallery",
    "conditions",
  ]) {
    if (partial && v[k] === undefined) continue;
    check(Array.isArray(v[k]), "列表字段无效");
    for (const entry of v[k]) {
      check(isObject(entry) && typeof entry.id === "string", "列表条目无效");
      if (k === "attributes") {
        check(
          typeof entry.name === "string" &&
            typeof entry.value === "number" &&
            Number.isFinite(entry.value) &&
            entry.value >= 0 &&
            entry.value <= 9999,
          "属性数值无效",
        );
      } else if (k === "gallery") {
        check(
          typeof entry.image === "string" && typeof entry.caption === "string",
          "图片条目无效",
        );
      } else {
        check(
          typeof entry.title === "string" && typeof entry.text === "string",
          "资料条目无效",
        );
        if (k === "skills")
          check(typeof entry.rank === "string", "技能等级无效");
        if (k === "relationships")
          check(entry.targetCharacterId === undefined || typeof entry.targetCharacterId === "string", "关联角色编号无效");
        if (k === "skills") {
          check(entry.kind === undefined || ["skill", "spell", "specialty"].includes(String(entry.kind)), "能力类别无效");
          check(entry.common === undefined || typeof entry.common === "boolean", "通用标记无效");
          check(entry.featured === undefined || typeof entry.featured === "boolean", "重点标记无效");
        }
        if (k === "items")
          check(typeof entry.image === "string", "物品图片无效");
        if (k === "conditions")
          check(
            typeof entry.area === "string" && validAnatomyFields(entry) &&
              ["stable", "notice", "danger"].includes(String(entry.severity)),
            "状态无效",
          );
      }
    }
  }
  if (v.coc !== undefined) validateCoc(v.coc, partial);
  if (v.documents !== undefined) validateDocuments(v.documents);
  if (v.body !== undefined) {
    try { validateBody(v.body); }
    catch (error) { check(false, error instanceof Error ? error.message : String(error)); }
  }
  if (v.bodyImages !== undefined) validateBodyImages(v.bodyImages);
  if (v.display !== undefined) {
    check(
      isObject(v.display) &&
        typeof v.display.hideEmpty === "boolean" &&
        Array.isArray(v.display.hiddenBasics) &&
        v.display.hiddenBasics.every(
          (k) => typeof k === "string" && k in basicLabels,
        ),
      "显示设置无效",
    );
  }
  const refs = [
    v.portrait,
    ...(Array.isArray(v.items)
      ? v.items.map((i: Record<string, unknown>) => i.image)
      : []),
    ...(Array.isArray(v.gallery)
      ? v.gallery.map((i: Record<string, unknown>) => i.image)
      : []),
  ];
  for (const ref of refs)
    if (ref !== undefined) check(validPortrait(ref), "图片引用无效");
}
const forbiddenKeys = new Set(["__proto__", "constructor", "prototype"]);
const validStamp = (value: unknown): value is string => typeof value === "string" && Number.isFinite(Date.parse(value));
function validateWorldEvents(events: unknown) {
  if (events === undefined) return;
  check(Array.isArray(events) && events.length <= 10000, "世界事件数量无效");
  const ids = new Set<string>();
  const text = (s: unknown, max: number) => typeof s === "string" && s.length <= max;
  const ref = (id: unknown): id is string => typeof id === "string" && !!id.trim() && id.length <= 512;
  for (const event of events) {
    check(isObject(event) && isStableId(event.id) && !ids.has(event.id), "事件编号无效或重复");
    ids.add(event.id);
    check(typeof event.title === "string" && event.title.trim() && event.title.length <= 200, "请填写事件标题");
    check(text(event.date, 120) && text(event.text, 20000), "事件日期或正文过长");
    check(event.order === undefined || (typeof event.order === "number" && Number.isFinite(event.order)), "排序值无效");
    check(event.visibility === "public" || event.visibility === "private", "事件可见范围无效");
    check(Array.isArray(event.participants) && event.participants.length <= 1000, "参与者列表无效");
    const members = new Set<string>();
    for (const item of event.participants) {
      check(isObject(item) && ref(item.characterId) && !members.has(item.characterId), "事件参与者缺失或重复");
      members.add(item.characterId);
      check(item.versionId === undefined || ref(item.versionId), "参与者版本无效");
      check(text(item.perspective, 5000) && (item.secretNote === undefined || text(item.secretNote, 5000)), "事件视角无效");
    }
    check(Array.isArray(event.changes) && event.changes.length <= 2000, "关系变化列表无效");
    const directions = new Set<string>();
    for (const c of event.changes) {
      check(isObject(c) && ref(c.from) && ref(c.to) && c.from !== c.to && members.has(c.from) && members.has(c.to), "关系双方必须是不同的事件参与者");
      check(typeof c.mutual === "boolean" && (c.action === "set" || c.action === "end" || c.action === "inherit"), "关系动作无效");
      check(typeof c.label === "string" && c.label.length <= 80 && (c.action !== "set" || !!c.label.trim()), "请填写关系名称");
      for (const pair of c.mutual ? [[c.from, c.to], [c.to, c.from]] : [[c.from, c.to]]) {
        const key = JSON.stringify(pair);
        check(!directions.has(key), "同一事件中每个方向只能修改一次");
        directions.add(key);
      }
    }
  }
}

function validateAtlasLayer(value: Record<string, unknown>) {
  if (value.worlds !== undefined) {
    check(Array.isArray(value.worlds) && value.worlds.length <= 2000, "世界数量过多");
    const ids = new Set<string>();
    for (const world of value.worlds) {
      check(isObject(world) && isStableId(world.id) && !ids.has(world.id), "世界编号无效或重复");
      ids.add(world.id);
      check(typeof world.name === "string" && world.name.length <= 200, "世界名称无效");
      check(typeof world.summary === "string" && world.summary.length <= 20000, "世界简介无效");
      check(world.visibility === "private" || world.visibility === "public", "世界公开范围无效");
      check(validStamp(world.createdAt) && validStamp(world.updatedAt), "世界时间无效");
      check(Array.isArray(world.links) && world.links.length <= 50, "世界引用无效");
      validateWorldEvents(world.events);
      const linkIds = new Set<string>();
      for (const link of world.links) {
        check(isObject(link) && isStableId(link.id) && !linkIds.has(link.id) && isStableId(link.targetWorldId), "世界引用编号无效或重复");
        linkIds.add(link.id);
        check(typeof link.note === "string" && link.note.length <= 500, "世界引用说明无效");
      }
    }
  }
  if (value.archiveRoots !== undefined) {
    check(Array.isArray(value.archiveRoots) && value.archiveRoots.length <= 200, "外部根目录过多");
    const ids = new Set<string>();
    for (const root of value.archiveRoots) {
      check(isObject(root) && isStableId(root.id) && !ids.has(root.id), "外部根目录编号无效或重复");
      ids.add(root.id);
      check(typeof root.label === "string" && root.label.trim().length > 0 && root.label.length <= 200, "外部根目录名称无效");
      check(validStamp(root.createdAt) && validStamp(root.updatedAt), "外部根目录时间无效");
    }
  }
  if (value.externalArchives !== undefined) {
    check(Array.isArray(value.externalArchives) && value.externalArchives.length <= 2000, "外部档案过多");
    const ids = new Set<string>();
    for (const ref of value.externalArchives) {
      check(isObject(ref) && isStableId(ref.id) && !ids.has(ref.id), "外部档案编号无效或重复");
      ids.add(ref.id);
      check(typeof ref.title === "string" && ref.title.trim().length > 0 && ref.title.length <= 300, "外部档案标题无效");
      check(isStableId(ref.rootId) && isSafeRelativePath(ref.relativePath), "外部档案路径无效");
      check(ref.worldId === undefined || isStableId(ref.worldId), "外部档案所属世界无效");
      check(ref.visibility === "private" || ref.visibility === "public", "外部档案公开范围无效");
      check(typeof ref.note === "string" && ref.note.length <= 2000, "外部档案附注无效");
      check(validStamp(ref.createdAt) && validStamp(ref.updatedAt), "外部档案时间无效");
    }
  }
}
export function validateLibrary(value: unknown): asserts value is Library {
  check(
    isObject(value) &&
      (value.schemaVersion === 1 || value.schemaVersion === 2) &&
      Array.isArray(value.characters),
    "不是叙册资料库",
  );
  check(value.characters.length <= 10000, "角色数量过多");
  if (value.catalog !== undefined) {
    check(Array.isArray(value.catalog) && value.catalog.length <= 10000, "资料库条目无效");
    const catalogIds = new Set<string>();
    for (const item of value.catalog) {
      check(isObject(item) && typeof item.id === "string" && !catalogIds.has(item.id) &&
        ["skill", "spell", "specialty", "item"].includes(String(item.kind)) &&
        ["title", "text", "rank"].every((key) => typeof item[key] === "string") && typeof item.common === "boolean", "资料库条目无效");
      catalogIds.add(item.id);
      check(item.world === undefined || (typeof item.world === "string" && item.world.length <= 200), "条目世界无效");
      for (const key of ["createdAt", "updatedAt"]) check(item[key] === undefined || (typeof item[key] === "string" && Number.isFinite(Date.parse(item[key]))), "条目时间戳无效");
      check(item.tags === undefined || (Array.isArray(item.tags) && item.tags.length <= 50 && item.tags.every((tag: unknown) => typeof tag === "string" && tag.length <= 100)), "条目标签无效");
      check(item.favorite === undefined || typeof item.favorite === "boolean", "条目收藏标记无效");
      check(item.source === undefined || (typeof item.source === "string" && item.source.length <= 500), "条目来源无效");
      check(item.sourceId === undefined || (typeof item.sourceId === "string" && item.sourceId.length <= 200), "条目来源编号无效");
      check(item.extra === undefined || (isObject(item.extra) && Object.keys(item.extra).length <= 50 && Object.entries(item.extra).every(([key, text]) => key.length <= 100 && !forbiddenKeys.has(key) && typeof text === "string" && text.length <= 5000)), "条目附加字段 extra 无效");
    }
  }
  const ids = new Set<string>();
  for (const c of value.characters) {
    check(
      isObject(c) && typeof c.id === "string" && !ids.has(c.id),
      "角色编号无效或重复",
    );
    ids.add(c.id);
    check(
      typeof c.name === "string" &&
        typeof c.collection === "string" &&
        typeof c.favorite === "boolean" &&
        typeof c.accent === "string" &&
        typeof c.createdAt === "string" &&
        typeof c.updatedAt === "string",
      "角色信息无效",
    );
    check(c.worldId === undefined || isStableId(c.worldId), "角色所属世界无效");
    check(
      Array.isArray(c.versions) && c.versions.length > 0,
      "角色必须有一个版本",
    );
    check(
      c.defaultVersionId === undefined ||
        (typeof c.defaultVersionId === "string" &&
          c.versions.some((v) => v.id === c.defaultVersionId)),
      "默认版本无效",
    );
    validateLooks(c.looks);
    const vids = new Set<string>();
    for (const v of c.versions) {
      check(
        isObject(v) && typeof v.id === "string" && !vids.has(v.id),
        "版本编号无效或重复",
      );
      vids.add(v.id);
      for (const k of ["name", "date", "note", "createdAt", "updatedAt"])
        check(typeof v[k] === "string", "版本信息无效");
      const context = `角色「${c.name}」/ 版本「${v.name}」/ `;
      try { validatePartialProfile(v.profile); }
      catch (error) { throw new Error(context + "表层 / " + (error instanceof Error ? error.message : String(error))); }
      check(
        isObject(v.secret) &&
          typeof v.secret.enabled === "boolean" &&
          typeof v.secret.label === "string" &&
          ["portrait", "name", "emblem"].includes(String(v.secret.trigger)) &&
          ["prison", "noir", "clinical"].includes(String(v.secret.theme)),
        "秘密身份配置无效",
      );
      try { validatePartialProfile(v.secret.overrides, true); }
      catch (error) { throw new Error(context + "秘密档案 / " + (error instanceof Error ? error.message : String(error))); }
    }
  }
  validateAtlasLayer(value);
}

export function defaultVersion(character: Character): Version {
  return (
    character.versions.find((v) => v.id === character.defaultVersionId) ??
    character.versions[0]
  );
}
export function migrateLibrary(value: unknown): Library {
  validateLibrary(value);
  const result = structuredClone(value);
  result.schemaVersion = 2;
  // Absent world and archive lists stay absent. collection strings are not turned into worlds.
  const names: Record<string, keyof CocSheet["characteristics"]> = {
    力量: "STR",
    体质: "CON",
    体型: "SIZ",
    敏捷: "DEX",
    外貌: "APP",
    智力: "INT",
    意志: "POW",
    教育: "EDU",
  };
  for (const character of result.characters) {
    character.defaultVersionId ??= character.versions[0].id;
    for (const version of character.versions) {
      version.profile.basics.residence ??= "";
      version.profile.basics.measurements ??= "";
      if (!version.profile.coc) {
        const coc = blankCoc();
        for (const a of version.profile.attributes) {
          const key =
            names[a.name] ??
            (a.name in coc.characteristics
              ? (a.name as keyof typeof coc.characteristics)
              : undefined);
          if (key) coc.characteristics[key] = Math.trunc(a.value);
        }
        coc.state = {
          hp: Math.floor(
            (coc.characteristics.CON + coc.characteristics.SIZ) / 10,
          ),
          mp: Math.floor(coc.characteristics.POW / 5),
          san: coc.characteristics.POW,
          luck: 50,
        };
        version.profile.coc = coc;
        const overrides = version.secret.overrides;
        if (!overrides.coc && overrides.attributes) {
          const characteristics: CocPatch["characteristics"] = {};
          for (const a of overrides.attributes)
            if (names[a.name])
              characteristics[names[a.name]] = Math.trunc(a.value);
          if (Object.keys(characteristics).length)
            overrides.coc = { characteristics };
        }
      }
      version.profile.display ??= { hideEmpty: true, hiddenBasics: [] };
    }
  }
  return result;
}
export function visibleBasic(profile: Profile, key: keyof Basics) {
  return (
    !profile.display?.hiddenBasics.includes(key) &&
    (profile.display?.hideEmpty === false ||
      Boolean(profile.basics[key]?.trim()))
  );
}
