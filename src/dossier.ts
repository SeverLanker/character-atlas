import { effectiveProfile, now, type Basics, type Character, type Overrides, type Profile, type Secret, type Version } from "./model";
import type { Update } from "./history";
import { mergeCoc, blankCoc, type CocPatch } from "./coc";
import { profileDocuments, secretDocumentView, type CharacterDocument } from "./documents";

/** What the wallet shows for one side of a version. A secret side that inherits public documents sees them under the secret name and number. */
export function walletDocuments(ver: Version, hidden: boolean): { documents: CharacterDocument[]; inherited: boolean } {
  if (!hidden) return { documents: profileDocuments(ver.profile), inherited: false };
  const secretProfile = effectiveProfile({ ...ver, secret: { ...ver.secret, enabled: true } }, true);
  const inherited = ver.secret.overrides.documents === undefined;
  const base = profileDocuments(secretProfile);
  return { documents: inherited && ver.profile.documents !== undefined ? secretDocumentView(base, ver.profile, secretProfile) : base, inherited };
}

type EditOptions = { checkpoint?: boolean; portrait?: "public" | "secret" };
type UpdateVersion = (version: Version) => Version;

/** Queued edits read the current library on replay. Async imports must commit
 * against the displayed portrait immediately or keep the draft for retry. */
export function dossierCommands(
  setLibrary: (update: Update, checkpoint?: boolean, whenLocked?: "queue" | "reject") => void,
  characterId: string | undefined,
  versionId: string | undefined,
  hidden: boolean,
  displayed?: Version,
) {
  function missingTarget(portrait: EditOptions["portrait"]) {
    if (portrait && displayed) throw new Error("原角色或版本已移除，尚未应用立绘。请先另存角色包。");
  }

  function editCharacter(edit: (item: Character) => Character, { checkpoint, portrait }: EditOptions) {
    if (!characterId) return;
    setLibrary(lib => {
      const index = lib?.characters.findIndex(item => item.id === characterId) ?? -1;
      if (!lib || index < 0) {
        missingTarget(portrait);
        return lib;
      }
      const current = lib.characters[index];
      const next = edit(current);
      if (next === current) return lib;
      const characters = lib.characters.slice();
      characters[index] = { ...next, updatedAt: now() };
      return { ...lib, characters };
    }, !!portrait || checkpoint, portrait ? "reject" : "queue");
  }

  function updateCharacter(patch: Partial<Character>, checkpoint = false) {
    editCharacter(item => ({ ...item, ...patch }), { checkpoint });
  }

  function editVersion(updater: UpdateVersion, options: EditOptions) {
    if (!versionId) return;
    editCharacter(item => {
      const index = item.versions.findIndex(version => version.id === versionId);
      if (index < 0) {
        missingTarget(options.portrait);
        return item;
      }
      const versions = item.versions.slice();
      if (options.portrait) checkPortrait(versions[index], options.portrait === "secret");
      versions[index] = { ...updater(versions[index]), updatedAt: now() };
      return { ...item, versions };
    }, options);
  }

  function updateVersion(updater: UpdateVersion, checkpoint = false) {
    editVersion(updater, { checkpoint });
  }

  function checkPortrait(ver: Version, secret: boolean) {
    if (!displayed) return;
    const changed = secret
      ? ver.secret.enabled !== displayed.secret.enabled ||
        ver.secret.overrides.portrait !== displayed.secret.overrides.portrait ||
        (ver.secret.overrides.portrait === undefined && ver.profile.portrait !== displayed.profile.portrait)
      : ver.profile.portrait !== displayed.profile.portrait;
    if (changed) throw new Error("当前照片已变化，未覆盖新内容。请重新打开后再试。");
  }

  function updateDocuments(update: (docs: CharacterDocument[]) => CharacterDocument[], checkpoint = false) {
    updateVersion(ver => {
      // The first secret edit saves exactly what was shown, i.e. the secret view of the public documents.
      const documents = update(walletDocuments(ver, hidden).documents);
      return hidden
        ? { ...ver, secret: { ...ver.secret, overrides: { ...ver.secret.overrides, documents } } }
        : { ...ver, profile: { ...ver.profile, documents } };
    }, checkpoint);
  }
  // Replacing a portrait manually retires the previous styling caption.
  function photoPatch(patch: Overrides): Overrides {
    return patch.portrait !== undefined ? { ...patch, look: undefined } : patch;
  }
  function patchProfile(patch: Overrides) {
    patch = photoPatch(patch);
    editVersion((ver) => {
      if (hidden) {
        const previous = ver.secret.overrides;
        let coc: CocPatch | undefined = previous.coc;
        if (patch.coc)
          coc = {
            ...coc,
            ...patch.coc,
            characteristics: {
              ...coc?.characteristics,
              ...patch.coc.characteristics,
            },
            state: { ...coc?.state, ...patch.coc.state },
            overrides: { ...coc?.overrides, ...patch.coc.overrides },
          };
        return {
          ...ver,
          secret: {
            ...ver.secret,
            overrides: {
              ...previous,
              ...patch,
              ...(patch.basics
                ? { basics: { ...previous.basics, ...patch.basics } }
                : {}),
              ...(coc ? { coc } : {}),
            },
          },
        };
      }
      return {
        ...ver,
        profile: {
          ...ver.profile,
          ...patch,
          basics: { ...ver.profile.basics, ...patch.basics },
          coc: mergeCoc(ver.profile.coc ?? blankCoc(), patch.coc),
        },
      };
    }, { portrait: patch.portrait ? (hidden ? "secret" : "public") : undefined });
  }
  function inherit(keys: (keyof Profile)[], checkpoint = false) {
    updateVersion((ver) => {
      const overrides = { ...ver.secret.overrides };
      keys.forEach((k) => delete overrides[k]);
      if (keys.includes("portrait")) delete overrides.look;
      return { ...ver, secret: { ...ver.secret, overrides } };
    }, checkpoint);
  }
  function basicInherit(key: keyof Basics) {
    updateVersion((ver) => {
      const basics = { ...ver.secret.overrides.basics };
      delete basics[key];
      return {
        ...ver,
        secret: {
          ...ver.secret,
          overrides: { ...ver.secret.overrides, basics },
        },
      };
    });
  }
  function patchSecret(patch: Partial<Secret>) {
    // Merge only the requested fields with the current overrides.
    // Removing overrides remains the job of inherit() above.
    editVersion(ver => ({
      ...ver,
      secret: {
        ...ver.secret, ...patch,
        overrides: patch.overrides ? { ...ver.secret.overrides, ...photoPatch(patch.overrides) } : ver.secret.overrides,
      },
    }), { portrait: patch.overrides?.portrait ? "secret" : undefined });
  }
  return { updateCharacter, updateVersion, updateDocuments, patchProfile, inherit, basicInherit, patchSecret };
}
