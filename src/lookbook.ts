import { effectiveProfile, now, uid, validateLibrary, type Character, type CharacterLook, type Library, type LookDetails, type Profile } from "./model";

export const lookFields = { occasion: "场合", outfit: "服装", hair: "发型与妆容", accessories: "配饰" };

export function lookDetails({ name, occasion, outfit, hair, accessories }: LookDetails): LookDetails {
  return { name, occasion, outfit, hair, accessories };
}

export function captureLook(profile: Profile, secret: boolean, fallback = ""): CharacterLook {
  const details = profile.look ? lookDetails(profile.look) :
    { name: fallback.slice(0, 100), occasion: "", outfit: "", hair: "", accessories: "" };
  return { ...details, id: uid(), secret, favorite: false, portrait: profile.portrait };
}

export function wearing(p: Profile, look: CharacterLook) {
  return !!p.look && (!look.portrait || look.portrait === p.portrait) &&
    p.look.name === look.name && p.look.occasion === look.occasion && p.look.hair === look.hair &&
    p.look.outfit === look.outfit && p.look.accessories === look.accessories;
}

export type LookAction =
  | { type: "add" | "edit"; look: CharacterLook; apply?: boolean }
  | { type: "apply" | "delete" | "favorite"; id: string }
  | { type: "inherit" | "clear" };

// A version owns its displayed picture and description. Library edits never
// rewrite a previous chapter, even if the source look is later deleted.
export function changeLook(lib: Library | null, expected: Character, versionId: string, secret: boolean, action: LookAction): Library {
  const current = lib?.characters.find(c => c.id === expected.id);
  const version = current?.versions.find(v => v.id === versionId);
  if (!lib || current !== expected || !version || (secret && !version.secret.enabled))
    throw new Error("角色或版本已变化。为避免覆盖，请重新打开造型库。");
  let looks = current.looks ?? [];
  const id = "id" in action ? action.id : "look" in action ? action.look.id : undefined;
  let chosen = looks.find(item => item.id === id);
  if (id !== undefined && (action.type === "add" ? !!chosen : chosen?.secret !== secret))
    throw new Error("造型已不存在或不可用。");
  if ("look" in action) {
    if (action.look.secret !== secret || !action.look.name.trim()) throw new Error("请检查造型名称与身份。");
    const saved = { ...action.look, name: action.look.name.trim() };
    looks = action.type === "add" ? [...looks, saved] : looks.map(item => item === chosen ? saved : item);
    chosen = saved;
  }
  if (action.type === "favorite") looks = looks.map(item => item === chosen ? { ...item, favorite: !item.favorite } : item);
  if (action.type === "delete") looks = looks.filter(item => item !== chosen);

  let versions = current.versions;
  const clear = action.type === "clear", inherit = action.type === "inherit";
  if (clear || inherit || action.type === "apply" || ("apply" in action && action.apply)) {
    const profile = effectiveProfile(version, secret);
    const overrides = { ...version.secret.overrides };
    const updated = { ...version, updatedAt: now() };
    if (inherit) {
      if (!secret) throw new Error("仅秘密身份可恢复沿用。");
      delete overrides.portrait;
      delete overrides.look;
    } else if (clear) {
      if (secret) delete overrides.look;
      else {
        updated.profile = { ...version.profile };
        delete updated.profile.look;
      }
    } else {
      if (!chosen) throw new Error("请选择造型。");
      const replacing = chosen.portrait && profile.portrait && chosen.portrait !== profile.portrait;
      if (replacing && (!secret || version.secret.overrides.portrait !== undefined) &&
          !looks.some(l => l.secret === secret && l.portrait === profile.portrait)) {
        looks = [...looks, captureLook(profile, secret, version.name + " · 原立绘")];
      }
      const look = lookDetails(chosen);
      if (secret) {
        if (chosen.portrait) overrides.portrait = chosen.portrait;
        overrides.look = look;
      } else {
        updated.profile = { ...profile, portrait: chosen.portrait || profile.portrait, look };
      }
    }
    if (secret) updated.secret = { ...version.secret, overrides };
    versions = versions.map(v => v === version ? updated : v);
  }
  const updated = { ...current, looks, versions, updatedAt: now() };
  const result = { ...lib, characters: lib.characters.map(c => c === current ? updated : c) };
  validateLibrary(result);
  return result;
}
