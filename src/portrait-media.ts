import { reducedMotion } from "./motion";

export type PortraitMediaKind = "builtin" | "image" | "gif" | "video" | "mavatar" | "empty";

export type PortraitAmbientMode = "living" | "static";

const PORTRAIT_AMBIENT_KEY = "atlas-portrait-ambient";

export function portraitMediaKind(ref: string): PortraitMediaKind {
  if (!ref) return "empty";
  if (ref.startsWith("builtin:")) return "builtin";
  const lower = ref.toLowerCase();
  if (lower.endsWith(".mp4") || lower.endsWith(".webm")) return "video";
  if (lower.endsWith(".gif")) return "gif";
  if (lower.endsWith(".mavatar")) return "mavatar";
  return "image";
}

export function isVideoAsset(ref: string): boolean {
  return portraitMediaKind(ref) === "video";
}

/**
 * Reserved extension point for Phase 2 `mesh-avatar-studio` (.mavatar) 2D mesh runtime.
 * Keeps the visual stage decoupled from the decoder/WebGL renderer so the runtime can be
 * mounted cleanly in a follow-up PR without changing portrait state wiring.
 */
export interface MavatarRuntimeDescriptor {
  ref: string;
  expression?: string;
  secretActive?: boolean;
}

export function readPortraitAmbientMode(
  storage: Pick<Storage, "getItem"> | undefined = globalThis.localStorage,
): PortraitAmbientMode {
  try {
    const raw = storage?.getItem(PORTRAIT_AMBIENT_KEY);
    return raw === "static" ? "static" : "living";
  } catch {
    return "living";
  }
}

export function writePortraitAmbientMode(
  mode: PortraitAmbientMode,
  storage: Pick<Storage, "setItem"> | undefined = globalThis.localStorage,
): void {
  try {
    storage?.setItem(PORTRAIT_AMBIENT_KEY, mode);
  } catch {
    /* ignore storage errors */
  }
}

export function effectivePortraitLiving(mode: PortraitAmbientMode): boolean {
  return mode === "living" && !reducedMotion();
}
