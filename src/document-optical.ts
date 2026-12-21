/**
 * Document optical-material preference. Display only: stored on this device,
 * never written into character documents or the library schema.
 *
 * Defaults match the optical preview: upgraded finish, medium holographic
 * intensity (0.88), gentle idle float on.
 */
import { useEffect, useSyncExternalStore } from "react";
import type { CharacterDocument, DocumentType } from "./documents";
import { documentStyles, resolveDocumentStyle } from "./document-styles";

export type OpticalFinish = "upgraded" | "original";
export type HoloIntensity = "restrained" | "medium" | "lavish";
export type PortraitMask = "left" | "right" | "center" | "none";

export const OPTICAL_FINISH_KEY = "atlas-doc-optical";
export const HOLO_INTENSITY_KEY = "atlas-doc-holo";
export const OPTICAL_FLOAT_KEY = "atlas-doc-float";

/** Preview levels: 克制 / 中等 / 华丽. Medium is the default. */
export const HOLO_OPACITY: Record<HoloIntensity, number> = {
  restrained: 0.45,
  medium: 0.88,
  lavish: 1.25,
};

export const holoIntensityOptions: { value: HoloIntensity; label: string }[] = [
  { value: "restrained", label: "克制" },
  { value: "medium", label: "中等" },
  { value: "lavish", label: "华丽" },
];

export interface DocumentOptical {
  finish: OpticalFinish;
  intensity: HoloIntensity;
  /** Idle spring orbit while the pointer is away. Skipped under reduced motion. */
  float: boolean;
}

export const DEFAULT_DOCUMENT_OPTICAL: DocumentOptical = {
  finish: "upgraded",
  intensity: "medium",
  float: true,
};

const finishes = new Set<OpticalFinish>(["upgraded", "original"]);
const intensities = new Set<HoloIntensity>(["restrained", "medium", "lavish"]);

let current: DocumentOptical | null = null;
const listeners = new Set<() => void>();

function readStored(): DocumentOptical {
  let finish: string | null = null;
  let intensity: string | null = null;
  let floatRaw: string | null = null;
  try {
    finish = localStorage.getItem(OPTICAL_FINISH_KEY);
    intensity = localStorage.getItem(HOLO_INTENSITY_KEY);
    floatRaw = localStorage.getItem(OPTICAL_FLOAT_KEY);
  } catch { /* storage unavailable: keep the in-memory default */ }
  return {
    finish: finishes.has(finish as OpticalFinish) ? finish as OpticalFinish : DEFAULT_DOCUMENT_OPTICAL.finish,
    intensity: intensities.has(intensity as HoloIntensity) ? intensity as HoloIntensity : DEFAULT_DOCUMENT_OPTICAL.intensity,
    float: floatRaw === null ? DEFAULT_DOCUMENT_OPTICAL.float : floatRaw === "1",
  };
}

export function readDocumentOptical(): DocumentOptical {
  if (!current) current = readStored();
  return current;
}

/** Drop the memory cache so the next read hits storage. Used by tests. */
export function clearOpticalMemory(): void {
  current = null;
}

export function saveDocumentOptical(patch: Partial<DocumentOptical>): boolean {
  const next = { ...readDocumentOptical(), ...patch };
  current = next;
  listeners.forEach((fn) => fn());
  applyOpticalDataset(next);
  try {
    localStorage.setItem(OPTICAL_FINISH_KEY, next.finish);
    localStorage.setItem(HOLO_INTENSITY_KEY, next.intensity);
    localStorage.setItem(OPTICAL_FLOAT_KEY, next.float ? "1" : "0");
    return true;
  } catch {
    return false;
  }
}

export function applyOpticalDataset(pref: DocumentOptical): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.dataset.docOptical = pref.finish;
  root.dataset.holo = pref.intensity;
  root.style.setProperty("--holo-opacity", String(HOLO_OPACITY[pref.intensity]));
}

export function useDocumentOptical(): DocumentOptical {
  const pref = useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => { listeners.delete(fn); };
    },
    readDocumentOptical,
    () => DEFAULT_DOCUMENT_OPTICAL,
  );
  useEffect(() => { applyOpticalDataset(pref); }, [pref]);
  return pref;
}

/** Idle orbit used when gentle float is on and the pointer has left the card. */
export function floatTarget(phase: number): { rx: number; ry: number; lightX: number; lightY: number } {
  return {
    rx: Math.sin(phase * 0.9) * 4.2,
    ry: Math.cos(phase * 0.7) * 6.8,
    lightX: 50 + Math.cos(phase * 0.7) * 26,
    lightY: 42 + Math.sin(phase * 0.9) * 18,
  };
}

export const FLOAT_PHASE_STEP = 0.018;

/** Where the portrait sits, so holographic foil is pulled back over the face. */
export function portraitMask(type: DocumentType, options?: { back?: boolean; cover?: boolean; style?: string }): PortraitMask {
  if (options?.back || options?.cover) return "none";
  const style = resolveDocumentStyle(options?.style, type);
  if (style) return documentStyles[style].portrait;
  if (type === "driver") return "right";
  if (type === "student") return "center";
  if (type === "passport") return "left";
  return "left";
}

export function documentMaterialTag(type: DocumentType, style?: string): string {
  const resolved = resolveDocumentStyle(style, type);
  return resolved ? documentStyles[resolved].material : materialTag[type];
}

export function documentStageGlow(type: DocumentType, style?: string): string {
  const resolved = resolveDocumentStyle(style, type);
  return resolved ? documentStyles[resolved].glow : stageGlow[type];
}

export function documentPortraitMask(doc: CharacterDocument, options?: { back?: boolean; cover?: boolean }): PortraitMask {
  return portraitMask(doc.type, { ...options, style: doc.style });
}

export const materialTag: Record<DocumentType, string> = {
  identity: "FROSTED POLYCARBONATE · GHOST PORTRAIT · HOLO SEAL",
  passport: "BURGUNDY LEATHER · FOIL STAMP",
  student: "CREAM PAPER · LANYARD PUNCH",
  police: "NAVY CLOTH · BRASS BADGE",
  driver: "COOL LAMINATE · SECURITY STRIPES",
  work: "WARM GRAY · PUNCH HOLE",
  other: "PARCHMENT · WAX SEAL",
};

export const stageGlow: Record<DocumentType, string> = {
  identity: "rgba(116, 184, 156, 0.24)",
  passport: "rgba(218, 166, 92, 0.22)",
  student: "rgba(130, 196, 160, 0.22)",
  police: "rgba(114, 158, 214, 0.26)",
  driver: "rgba(104, 178, 214, 0.24)",
  work: "rgba(214, 146, 98, 0.24)",
  other: "rgba(196, 164, 110, 0.22)",
};

/**
 * Two decorative machine-readable lines for a card back. Built only from the
 * holder and number already on the document; not an ICAO document and not stored.
 */
export function decorativeMachineLines(holder: string, number: string): [string, string] {
  const clean = (value: string) =>
    value.normalize("NFKD").toUpperCase().replace(/[^A-Z0-9]/g, "<").replace(/<+/g, "<").replace(/^<|>$/g, "") || "ATLAS";
  const name = clean(holder).slice(0, 30).padEnd(30, "<");
  const num = clean(number).replace(/</g, "").slice(0, 12).padEnd(12, "<");
  return [
    `ID<ATL${name}`.padEnd(44, "<").slice(0, 44),
    `${num}FICTIONAL`.padEnd(44, "<").slice(0, 44),
  ];
}
