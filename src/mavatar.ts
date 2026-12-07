import type { AvatarManifest, LiveExpression, MeshAvatar } from "mesh-avatar";
import { readAsset } from "./storage";

export interface MavatarOverlayOption {
  name: string;
  label: string;
}

export interface MavatarArchiveInfo {
  manifest: AvatarManifest;
  overlays: MavatarOverlayOption[];
  previewBytes: Uint8Array | null;
  previewMime: string;
}

export interface LoadedMavatar {
  avatar: MeshAvatar;
  manifest: AvatarManifest;
  overlays: MavatarOverlayOption[];
  destroy: () => void;
}

type RuntimeModule = typeof import("mesh-avatar");

let runtimePromise: Promise<RuntimeModule> | null = null;

function loadRuntime(): Promise<RuntimeModule> {
  if (!runtimePromise) {
    runtimePromise = import("mesh-avatar").catch((error) => {
      runtimePromise = null;
      throw error;
    });
  }
  return runtimePromise;
}

const textDecoder = new TextDecoder("utf-8", { fatal: true });

function parseUtf8Json(bytes: Uint8Array, path: string): unknown {
  try {
    return JSON.parse(textDecoder.decode(bytes));
  } catch {
    throw new Error(`${path}: 不是有效的 UTF-8 JSON`);
  }
}

function guessImageMime(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  return "image/png";
}

function parseOverlayOptions(raw: unknown): MavatarOverlayOption[] {
  if (!raw || typeof raw !== "object" || !Array.isArray((raw as { overlays?: unknown }).overlays)) {
    return [];
  }
  const seen = new Set<string>();
  const options: MavatarOverlayOption[] = [];
  for (const item of (raw as { overlays: unknown[] }).overlays) {
    if (!item || typeof item !== "object") continue;
    const entry = item as { name?: unknown; label?: unknown };
    if (typeof entry.name !== "string" || !entry.name.trim() || seen.has(entry.name)) continue;
    seen.add(entry.name);
    const label = typeof entry.label === "string" && entry.label.trim() ? entry.label.trim() : entry.name;
    options.push({ name: entry.name, label });
  }
  return options;
}

/**
 * Validates raw `.mavatar` archive bytes offline using the MIT `mesh-avatar` validator.
 */
export async function validateMavatarBytes(bytes: Uint8Array): Promise<AvatarManifest> {
  const runtime = await loadRuntime();
  let files: Record<string, Uint8Array>;
  try {
    files = runtime.unpackAvatar(bytes);
  } catch (error) {
    throw new Error(
      `无效的 .mavatar 动态立绘包：${error instanceof Error ? error.message : String(error)}`,
    );
  }
  if (!Object.hasOwn(files, "avatar.json")) {
    throw new Error("无效的 .mavatar 动态立绘包：缺少 avatar.json 清单");
  }
  const errors = runtime.validateAvatarFiles(files);
  if (errors.length) {
    throw new Error(`无效的 .mavatar 动态立绘包：${errors[0]}`);
  }
  return runtime.parseManifest(parseUtf8Json(files["avatar.json"], "avatar.json"));
}

/**
 * Inspects a `.mavatar` archive to extract manifest metadata, optional overlays,
 * and a static preview image (thumbnail or built/base.png) without spinning up WebGL.
 */
export async function inspectMavatarArchive(bytes: Uint8Array): Promise<MavatarArchiveInfo> {
  const runtime = await loadRuntime();
  const files = runtime.unpackAvatar(bytes);
  if (!Object.hasOwn(files, "avatar.json")) {
    throw new Error("avatar.json 缺失");
  }
  const errors = runtime.validateAvatarFiles(files);
  if (errors.length) {
    throw new Error(errors[0]);
  }
  const manifest = runtime.parseManifest(parseUtf8Json(files["avatar.json"], "avatar.json"));
  const overlays = Object.hasOwn(files, "built/overlays/overlays.json")
    ? parseOverlayOptions(parseUtf8Json(files["built/overlays/overlays.json"], "built/overlays/overlays.json"))
    : [];

  const candidates = [
    manifest.thumbnail,
    "thumbnail.png",
    "built/base.png",
    manifest.source,
    "source.png",
  ].filter((item): item is string => typeof item === "string" && item.length > 0);

  let previewBytes: Uint8Array | null = null;
  let previewMime = "image/png";
  for (const path of candidates) {
    const entry = files[path];
    if (entry && entry.byteLength > 0) {
      previewBytes = entry;
      previewMime = guessImageMime(path);
      break;
    }
  }
  return { manifest, overlays, previewBytes, previewMime };
}

const previewUrls = new Map<string, Promise<string>>();

/**
 * Returns a cached static preview object URL (`thumbnail.png` / `built/base.png`)
 * for thumbnails, shelf cards, and WebGL-unavailable fallbacks.
 */
export function mavatarPreviewUrl(ref: string): Promise<string> {
  if (!ref) return Promise.resolve("");
  if (!previewUrls.has(ref)) {
    previewUrls.set(
      ref,
      readAsset(ref)
        .then((bytes) => inspectMavatarArchive(bytes))
        .then((info) => {
          if (!info.previewBytes) return "";
          return URL.createObjectURL(
            new Blob([new Uint8Array(info.previewBytes)], { type: info.previewMime }),
          );
        })
        .catch((error) => {
          previewUrls.delete(ref);
          throw error;
        }),
    );
  }
  return previewUrls.get(ref)!;
}

export function clearMavatarPreviewCache(): void {
  previewUrls.clear();
}

/**
 * Loads a `.mavatar` archive into a WebGL canvas via `mesh-avatar`.
 */
export async function loadMavatarIntoCanvas(
  canvas: HTMLCanvasElement,
  bytes: Uint8Array,
  options: { fit?: "contain" | "cover" } = {},
): Promise<LoadedMavatar> {
  const runtime = await loadRuntime();
  const info = await inspectMavatarArchive(bytes);
  const loaded = await runtime.loadMeshAvatar(canvas, bytes, {
    fit: options.fit ?? "contain",
  });
  let destroyed = false;
  return {
    avatar: loaded,
    manifest: loaded.package.manifest,
    overlays: info.overlays,
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      loaded.destroy();
    },
  };
}

// Smooth pointer gaze & head follow controller (adapted from MIT mesh-avatar-studio).
const POINTER_IDLE_MS = 4000;
const POINTER_MIN_WEIGHT = 0.001;
const REACTION_IDS = ["nod", "giggle", "tilt", "surprise"] as const;

export interface PointerPoint {
  x: number;
  y: number;
}

export interface PointerBounds {
  left: number;
  top: number;
  width: number;
  height: number;
}

export type PointerUpdate =
  | { parameters: Record<string, number>; weight: number }
  | "clear"
  | undefined;

export function normalizeAvatarPointer(
  clientX: number,
  clientY: number,
  rect: PointerBounds,
): PointerPoint {
  const radius = Math.max(160, Math.max(rect.width, rect.height) * 0.5);
  const clamp = (value: number) => Math.max(-1, Math.min(1, value));
  return {
    x: clamp((clientX - rect.left - rect.width * 0.5) / radius),
    y: clamp((rect.top + rect.height * 0.5 - clientY) / radius),
  };
}

export function tracksAvatarPointer(pointerType: string, reduced: boolean): boolean {
  return pointerType !== "touch" && !reduced;
}

export class AvatarPointerFollow {
  #lastMove: number | null = null;
  #target: PointerPoint = { x: 0, y: 0 };
  #smoothX = 0;
  #smoothY = 0;
  #weight = 0;
  #influencing = false;

  move(point: PointerPoint, now: number): void {
    this.#target = point;
    this.#lastMove = now;
  }

  release(): void {
    this.#lastMove = null;
  }

  reset(): PointerUpdate {
    this.release();
    this.#smoothX = 0;
    this.#smoothY = 0;
    this.#weight = 0;
    if (this.#influencing) {
      this.#influencing = false;
      return "clear";
    }
    return undefined;
  }

  step(now: number, seconds: number): PointerUpdate {
    if (this.#lastMove === null && this.#weight === 0) return undefined;
    if (this.#lastMove !== null && now - this.#lastMove >= POINTER_IDLE_MS) {
      this.release();
    }
    const ease = 1 - Math.exp(-Math.max(0, seconds) * 9);
    this.#smoothX += (this.#target.x - this.#smoothX) * ease;
    this.#smoothY += (this.#target.y - this.#smoothY) * ease;
    this.#weight += ((this.#lastMove === null ? 0 : 1) - this.#weight) * ease;
    if (this.#weight <= POINTER_MIN_WEIGHT) {
      if (this.#lastMove === null) return this.reset();
      return undefined;
    }
    this.#influencing = true;
    return {
      parameters: {
        angleX: this.#smoothX * 12,
        angleY: this.#smoothY * 8,
        gazeX: this.#smoothX * 0.7,
        gazeY: this.#smoothY * 0.55,
      },
      weight: this.#weight,
    };
  }
}

export function nextMavatarReaction(
  motions: ReadonlyArray<{ id: string; idle?: boolean }>,
  previous: string | null,
): string | null {
  const preferred = REACTION_IDS.filter((id) => motions.some((motion) => motion.id === id));
  const pool =
    preferred.length > 0
      ? [...preferred]
      : motions.filter((motion) => !motion.idle).map((motion) => motion.id);
  if (!pool.length) return null;
  const index = previous === null ? -1 : pool.indexOf(previous);
  return pool[(index + 1) % pool.length];
}

export type { AvatarManifest, LiveExpression, MeshAvatar };
