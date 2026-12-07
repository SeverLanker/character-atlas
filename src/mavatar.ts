import type { AvatarManifest, LiveExpression, MeshAvatar } from "mesh-avatar";
import { strToU8 } from "fflate";
import { readAsset } from "./storage";

export interface MavatarOverlayOption {
  name: string;
  label: string;
}

export interface MavatarMotionOption {
  id: string;
  label: string;
  idle: boolean;
}

export interface MavatarFolderEntry {
  path: string;
  readBytes: () => Promise<Uint8Array>;
}

export interface PackedMavatarFolder {
  bytes: Uint8Array;
  name: string;
  fileCount: number;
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

function normalizeFolderPath(raw: string): string {
  return raw
    .replaceAll("\\", "/")
    .replace(/^\.\/+/, "")
    .replace(/^\/+/, "");
}

function isSafeRelativeEntry(path: string): boolean {
  if (!path || path.startsWith("/") || path.includes("\\")) return false;
  const parts = path.split("/");
  return parts.every((seg) => seg.length > 0 && seg !== "." && seg !== "..");
}

function hydrateDraftEyeCurves(
  rig: Record<string, unknown>,
  layersMeta: Record<string, unknown> | undefined,
): boolean {
  if (!Array.isArray(rig.eyes) || !layersMeta || !Array.isArray(layersMeta.eyes)) {
    return false;
  }
  let changed = false;
  const curveKeys = ["x0", "x1", "top", "bot"] as const;
  for (let i = 0; i < Math.min(rig.eyes.length, layersMeta.eyes.length); i++) {
    const target = rig.eyes[i];
    const source = layersMeta.eyes[i];
    if (!target || typeof target !== "object" || !source || typeof source !== "object") continue;
    const tRec = target as Record<string, unknown>;
    const sRec = source as Record<string, unknown>;
    for (const key of curveKeys) {
      if (tRec[key] === undefined && sRec[key] !== undefined) {
        tRec[key] = sRec[key];
        changed = true;
      }
    }
  }
  return changed;
}

/**
 * Packs a `mesh-avatar-studio` project folder (containing `rig.json` and `built/`)
 * directly into a validated `.mavatar` archive in memory, skipping draft/variant files.
 */
export async function packMavatarFolderEntries(
  entries: ReadonlyArray<MavatarFolderEntry>,
  options: { folderName?: string; includeSource?: boolean } = {},
): Promise<PackedMavatarFolder> {
  if (!entries.length) {
    throw new Error("所选文件夹为空，请选择包含 rig.json 和 built/ 的 mesh-avatar-studio 项目文件夹。");
  }
  const normalized = entries
    .map((entry) => ({ ...entry, path: normalizeFolderPath(entry.path) }))
    .filter((entry) => entry.path.length > 0);

  const rigCandidates = normalized.filter(
    (entry) => entry.path === "rig.json" || entry.path.endsWith("/rig.json"),
  );
  if (!rigCandidates.length) {
    throw new Error("未在文件夹中找到 rig.json，请确认选择的是 mesh-avatar-studio 项目文件夹。");
  }
  // Pick the shallowest rig.json; reject ambiguous sibling projects at the same depth.
  const sortedRig = [...rigCandidates].sort(
    (a, b) => a.path.split("/").length - b.path.split("/").length,
  );
  const minDepth = sortedRig[0].path.split("/").length;
  const sameDepth = sortedRig.filter((entry) => entry.path.split("/").length === minDepth);
  if (sameDepth.length > 1) {
    throw new Error("检测到多个项目（存在多个 rig.json），请单独选择某一个角色项目文件夹。");
  }

  const rigPath = sortedRig[0].path;
  const prefix = rigPath === "rig.json" ? "" : rigPath.slice(0, -"rig.json".length);
  const byRelative = new Map<string, MavatarFolderEntry>();
  for (const entry of normalized) {
    if (prefix && !entry.path.startsWith(prefix)) continue;
    const rel = prefix ? entry.path.slice(prefix.length) : entry.path;
    if (!isSafeRelativeEntry(rel)) continue;
    byRelative.set(rel, entry);
  }

  const inferredName =
    options.folderName?.trim() ||
    prefix
      .replace(/\/+$/, "")
      .split("/")
      .filter(Boolean)
      .pop() ||
    "Avatar";

  const runtime = await loadRuntime();
  const readIfPresent = async (path: string): Promise<Uint8Array | undefined> => {
    const item = byRelative.get(path);
    return item ? item.readBytes() : undefined;
  };

  const rawRigBytes = await readIfPresent("rig.json");
  const rawLayersBytes = await readIfPresent("built/layers.json");
  if (!rawRigBytes) throw new Error("项目文件夹缺少 rig.json。");
  if (!rawLayersBytes) {
    throw new Error("项目文件夹缺少 built/layers.json，请先在 mesh-avatar-studio 中完成构建（Build Layers）。");
  }

  const rawAvatarBytes = await readIfPresent("avatar.json");
  const rawSpritesBytes = await readIfPresent("built/sprites/sprites.json");
  const rawOverlaysBytes = await readIfPresent("built/overlays/overlays.json");

  const manifest = rawAvatarBytes
    ? runtime.parseManifest(parseUtf8Json(rawAvatarBytes, "avatar.json"))
    : undefined;
  const rigObj = parseUtf8Json(rawRigBytes, "rig.json") as Record<string, unknown>;
  const layersObj = parseUtf8Json(rawLayersBytes, "built/layers.json") as Record<string, unknown>;
  const spritesObj = rawSpritesBytes
    ? (parseUtf8Json(rawSpritesBytes, "built/sprites/sprites.json") as Record<string, unknown>)
    : undefined;
  const overlaysObj = rawOverlaysBytes
    ? (parseUtf8Json(rawOverlaysBytes, "built/overlays/overlays.json") as Record<string, unknown>)
    : undefined;

  const rigHydrated = hydrateDraftEyeCurves(rigObj, layersObj);
  const finalRigBytes = rigHydrated ? strToU8(JSON.stringify(rigObj)) : rawRigBytes;

  const includeSource = options.includeSource ?? false;
  const sourcePath = manifest?.source ?? "source.png";
  const thumbnailPath = manifest?.thumbnail ?? "thumbnail.png";

  const wanted = new Set<string>(["built/base.png", "built/hairmask.png"]);
  if (isSafeRelativeEntry(thumbnailPath) && byRelative.has(thumbnailPath)) {
    wanted.add(thumbnailPath);
  }
  if (includeSource && isSafeRelativeEntry(sourcePath) && byRelative.has(sourcePath)) {
    wanted.add(sourcePath);
  }
  if (Array.isArray(rigObj.cloth) && rigObj.cloth.length > 0) {
    wanted.add("built/base_cloth.png");
  }
  for (const [meta, dirPrefix] of [
    [layersObj, "built/"],
    [spritesObj, "built/sprites/"],
  ] as const) {
    if (!meta || !meta.layers || typeof meta.layers !== "object") continue;
    for (const layerName of Object.keys(meta.layers as Record<string, unknown>)) {
      if (!/^[A-Za-z0-9_-]+$/.test(layerName)) {
        throw new Error(`图层名无效：${layerName}`);
      }
      wanted.add(`${dirPrefix}${layerName}.png`);
    }
  }
  if (overlaysObj && Array.isArray(overlaysObj.overlays)) {
    for (const item of overlaysObj.overlays) {
      if (!item || typeof item !== "object") continue;
      const file = (item as { file?: unknown }).file;
      if (typeof file !== "string" || !/^[A-Za-z0-9_-]+\.png$/.test(file)) {
        throw new Error("built/overlays/overlays.json 中的饰品文件名无效");
      }
      wanted.add(`built/overlays/${file}`);
    }
  }

  const packedFiles: Record<string, Uint8Array> = {
    "rig.json": finalRigBytes,
    "built/layers.json": rawLayersBytes,
  };
  if (rawAvatarBytes) packedFiles["avatar.json"] = rawAvatarBytes;
  if (rawSpritesBytes) packedFiles["built/sprites/sprites.json"] = rawSpritesBytes;
  if (rawOverlaysBytes) packedFiles["built/overlays/overlays.json"] = rawOverlaysBytes;

  for (const rel of wanted) {
    const bytes = await readIfPresent(rel);
    if (bytes) packedFiles[rel] = bytes;
  }

  let manifestOverride: Partial<AvatarManifest> | undefined;
  if (!manifest) {
    manifestOverride = { name: inferredName };
  } else if (!includeSource && manifest.source) {
    manifestOverride = { ...manifest, source: undefined };
  }

  let archiveBytes: Uint8Array;
  try {
    archiveBytes = runtime.packAvatar(packedFiles, { manifest: manifestOverride });
  } catch (error) {
    throw new Error(
      `打包项目文件夹失败：${error instanceof Error ? error.message : String(error)}`,
    );
  }
  const validated = await validateMavatarBytes(archiveBytes);
  return {
    bytes: archiveBytes,
    name: validated.name,
    fileCount: Object.keys(packedFiles).length,
  };
}

/**
 * Convenience helper for `<input type="file" webkitdirectory multiple />` file lists.
 */
export async function packMavatarFolderFiles(
  files: FileList | ReadonlyArray<File>,
  options: { includeSource?: boolean } = {},
): Promise<PackedMavatarFolder> {
  const list = Array.from(files);
  const entries: MavatarFolderEntry[] = list.map((file) => ({
    path:
      (file as File & { webkitRelativePath?: string }).webkitRelativePath ||
      file.name,
    readBytes: async () => new Uint8Array(await file.arrayBuffer()),
  }));
  return packMavatarFolderEntries(entries, options);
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
