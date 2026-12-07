import { reducedMotion } from "./motion";
import type { Theme } from "./model";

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

export function isMavatarAsset(ref: string): boolean {
  return portraitMediaKind(ref) === "mavatar";
}

export type MavatarExpressionId =
  | "neutral"
  | "smile"
  | "shy"
  | "surprise"
  | "halfLidded"
  | "angry"
  | "sad"
  | "wink";

export const MAVATAR_EXPRESSIONS: ReadonlyArray<{
  id: MavatarExpressionId;
  label: string;
}> = [
  { id: "neutral", label: "默认" },
  { id: "smile", label: "微笑" },
  { id: "shy", label: "害羞" },
  { id: "surprise", label: "惊讶" },
  { id: "halfLidded", label: "半眯" },
  { id: "angry", label: "生气" },
  { id: "sad", label: "难过" },
  { id: "wink", label: "眨眼" },
];

export function secretDefaultExpression(theme?: Theme): MavatarExpressionId {
  if (theme === "noir") return "halfLidded";
  if (theme === "prison") return "sad";
  return "neutral";
}

/**
 * Descriptor for the Phase 2 `mesh-avatar` (.mavatar) 2D mesh runtime.
 */
export interface MavatarRuntimeDescriptor {
  ref: string;
  expression?: MavatarExpressionId;
  secretActive?: boolean;
  secretTheme?: Theme;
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
