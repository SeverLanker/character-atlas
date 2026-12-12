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

/** Capture only the target IDs. Queued edits must read the current library on replay. */
export function dossierCommands(
  setLibrary: (update: Update, checkpoint?: boolean) => void,
  characterId: string | undefined,
  versionId: string | undefined,
  hidden: boolean,
) {
  function editCharacter(edit: (item: Character) => Character, checkpoint: boolean) {
    if (!characterId) return;
    setLibrary(lib => {
      if (!lib) return lib;
      const index = lib.characters.findIndex(item => item.id === characterId);
      if (index < 0) return lib;
      const current = lib.characters[index];
      const next = edit(current);
      if (next === current) return lib;
      const characters = lib.characters.slice();
      characters[index] = { ...next, updatedAt: now() };
      return { ...lib, characters };
    }, checkpoint);
  }

  function updateCharacter(patch: Partial<Character>, checkpoint = false) {
    editCharacter(item => ({ ...item, ...patch }), checkpoint);
  }

  function updateVersion(updater: (version: Version) => Version, checkpoint = false) {
    if (!versionId) return;
    editCharacter(item => {
      const index = item.versions.findIndex(version => version.id === versionId);
      if (index < 0) return item;
      const versions = item.versions.slice();
      versions[index] = { ...updater(versions[index]), updatedAt: now() };
      return { ...item, versions };
    }, checkpoint);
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
  function patchProfile(patch: Overrides) {
    updateVersion((ver) => {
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
    });
  }
  function inherit(keys: (keyof Profile)[], checkpoint = false) {
    updateVersion((ver) => {
      const overrides = { ...ver.secret.overrides };
      keys.forEach((k) => delete overrides[k]);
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
    updateVersion((ver) => ({ ...ver, secret: { ...ver.secret, ...patch } }));
  }
  return { updateCharacter, updateVersion, updateDocuments, patchProfile, inherit, basicInherit, patchSecret };
}
