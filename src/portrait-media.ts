import { reducedMotion } from "./motion";
import type { Theme } from "./model";

export type PortraitMediaKind = "builtin" | "image" | "gif" | "video" | "mavatar" | "komarig" | "empty";

export type PortraitAmbientMode = "living" | "static";

const PORTRAIT_AMBIENT_KEY = "atlas-portrait-ambient";

export function portraitMediaKind(ref: string): PortraitMediaKind {
  if (!ref) return "empty";
  if (ref.startsWith("builtin:")) return "builtin";
  const lower = ref.toLowerCase();
  if (lower.endsWith(".mp4") || lower.endsWith(".webm")) return "video";
  if (lower.endsWith(".gif")) return "gif";
  if (lower.endsWith(".komarig")) return "komarig";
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

export type MavatarLightingPresetId = "off" | "study" | "moonlight" | "rim" | "cel";

export interface MavatarLightingPreset {
  id: MavatarLightingPresetId;
  label: string;
  settings: {
    enabled: boolean;
    x: number;
    y: number;
    z: number;
    color: number;
    strength: number;
    intensity: number;
    ambient: number;
    mode: "soft" | "cel";
    shadow: boolean;
    reach: number;
    ambientColor: number;
    softness: number;
    specular: number;
    rim: number;
    detail: number;
  };
}

export const MAVATAR_LIGHTING_PRESETS: ReadonlyArray<MavatarLightingPreset> = [
  {
    id: "off",
    label: "原画无光",
    settings: {
      enabled: false,
      x: 0.2,
      y: 0.2,
      z: 0.45,
      color: 0xffffff,
      strength: 0.8,
      intensity: 0.8,
      ambient: 0.4,
      mode: "soft",
      shadow: false,
      reach: 1.2,
      ambientColor: 0xeef0f8,
      softness: 0.45,
      specular: 0.12,
      rim: 0.3,
      detail: 0.4,
    },
  },
  {
    id: "study",
    label: "书房暖灯",
    settings: {
      enabled: true,
      x: 0.25,
      y: 0.22,
      z: 0.55,
      color: 0xffe4be,
      strength: 0.65,
      intensity: 0.85,
      ambient: 0.52,
      mode: "soft",
      shadow: false,
      reach: 1.35,
      ambientColor: 0xd9cbb8,
      softness: 0.55,
      specular: 0.14,
      rim: 0.28,
      detail: 0.38,
    },
  },
  {
    id: "moonlight",
    label: "夜读冷月",
    settings: {
      enabled: true,
      x: 0.78,
      y: 0.18,
      z: 0.5,
      color: 0xb8d4ff,
      strength: 0.75,
      intensity: 0.95,
      ambient: 0.38,
      mode: "soft",
      shadow: true,
      reach: 1.25,
      ambientColor: 0x4b5c7a,
      softness: 0.48,
      specular: 0.2,
      rim: 0.52,
      detail: 0.42,
    },
  },
  {
    id: "rim",
    label: "轮廓逆光",
    settings: {
      enabled: true,
      x: 0.82,
      y: 0.28,
      z: 0.38,
      color: 0xffd1a8,
      strength: 0.82,
      intensity: 1.05,
      ambient: 0.36,
      mode: "soft",
      shadow: true,
      reach: 1.15,
      ambientColor: 0x6e7894,
      softness: 0.4,
      specular: 0.26,
      rim: 0.72,
      detail: 0.45,
    },
  },
  {
    id: "cel",
    label: "赛璐璐光",
    settings: {
      enabled: true,
      x: 0.24,
      y: 0.2,
      z: 0.48,
      color: 0xfff3de,
      strength: 0.72,
      intensity: 0.9,
      ambient: 0.48,
      mode: "cel",
      shadow: false,
      reach: 1.2,
      ambientColor: 0xd0d8ec,
      softness: 0.25,
      specular: 0.12,
      rim: 0.35,
      detail: 0.35,
    },
  },
];

const MOTION_LABELS_ZH: Record<string, string> = {
  nod: "点头",
  tilt: "歪头",
  think: "思考",
  giggle: "轻笑",
  surprise: "惊讶",
  shy: "害羞",
  no: "摇头",
  wink: "眨眼",
  greet: "问候",
  lookAround: "张望",
  glance: "侧目",
  sway: "轻晃",
  sigh: "轻叹",
  doze: "犯困",
  stretch: "伸懒腰",
  lean: "凑近",
  hum: "倾听",
  tap: "轻敲",
  readNote: "看稿",
  waiting: "等待",
  spaceOut: "走神",
};

export function mavatarMotionLabel(motion: { id: string; label?: string }): string {
  return MOTION_LABELS_ZH[motion.id] ?? motion.label ?? motion.id;
}

/**
 * Descriptor for the Phase 2 `mesh-avatar` (.mavatar) 2D mesh runtime.
 */
export interface MavatarRuntimeDescriptor {
  ref: string;
  expression?: MavatarExpressionId;
  lighting?: MavatarLightingPresetId;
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
