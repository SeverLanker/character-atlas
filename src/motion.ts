/**
 * Shared reduce-motion switch. Honours the OS setting now; an in-app setting can
 * stores its preference on this device and uses the same root attribute as CSS.
 */
const motionListeners = new Set<() => void>();

export function reducedMotion(): boolean {
  if (typeof document !== "undefined" && document.documentElement.dataset.reduceMotion === "true") return true;
  return globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

/** Re-render when the in-app switch or the OS preference changes. */
export function subscribeReducedMotion(onChange: () => void): () => void {
  motionListeners.add(onChange);
  const media = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
  media?.addEventListener?.("change", onChange);
  return () => {
    motionListeners.delete(onChange);
    media?.removeEventListener?.("change", onChange);
  };
}

export const MOTION_STORAGE_KEY = "atlas-reduce-motion";
export function readReduceMotion(): boolean {
  try { return localStorage.getItem(MOTION_STORAGE_KEY) === "1"; }
  catch { return false; }
}
export function applyReduceMotion(value: boolean): void {
  if (value) document.documentElement.dataset.reduceMotion = "true";
  else delete document.documentElement.dataset.reduceMotion;
  motionListeners.forEach((fn) => fn());
}
export function saveReduceMotion(value: boolean): boolean {
  applyReduceMotion(value);
  try { localStorage.setItem(MOTION_STORAGE_KEY, value ? "1" : "0"); return true; }
  catch { return false; }
}
