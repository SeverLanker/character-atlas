// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  HOLO_OPACITY,
  OPTICAL_FINISH_KEY,
  OPTICAL_FLOAT_KEY,
  HOLO_INTENSITY_KEY,
  clearOpticalMemory,
  decorativeMachineLines,
  floatTarget,
  materialTag,
  portraitMask,
  readDocumentOptical,
  saveDocumentOptical,
} from "./document-optical";

afterEach(() => {
  localStorage.clear();
  clearOpticalMemory();
  delete document.documentElement.dataset.docOptical;
  delete document.documentElement.dataset.holo;
  document.documentElement.style.removeProperty("--holo-opacity");
});

describe("document optical preference", () => {
  it("defaults to the upgraded medium finish with float on", () => {
    expect(readDocumentOptical()).toEqual({ finish: "upgraded", intensity: "medium", float: true });
    expect(HOLO_OPACITY.medium).toBe(0.88);
    expect(HOLO_OPACITY.restrained).toBe(0.45);
    expect(HOLO_OPACITY.lavish).toBe(1.25);
  });

  it("persists a valid choice and ignores unknown storage", () => {
    expect(saveDocumentOptical({ finish: "original", intensity: "lavish", float: false })).toBe(true);
    expect(localStorage.getItem(OPTICAL_FINISH_KEY)).toBe("original");
    expect(localStorage.getItem(HOLO_INTENSITY_KEY)).toBe("lavish");
    expect(localStorage.getItem(OPTICAL_FLOAT_KEY)).toBe("0");
    expect(document.documentElement.dataset.docOptical).toBe("original");
    expect(document.documentElement.style.getPropertyValue("--holo-opacity")).toBe("1.25");
    clearOpticalMemory();
    expect(readDocumentOptical().intensity).toBe("lavish");
    localStorage.setItem(OPTICAL_FINISH_KEY, "nope");
    localStorage.setItem(HOLO_INTENSITY_KEY, "extra");
    clearOpticalMemory();
    expect(readDocumentOptical()).toMatchObject({ finish: "upgraded", intensity: "medium" });
  });

  it("still applies when storage rejects the write", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: () => { throw new Error("denied"); },
      removeItem: () => undefined,
      clear: () => undefined,
    });
    clearOpticalMemory();
    expect(saveDocumentOptical({ intensity: "restrained" })).toBe(false);
    expect(readDocumentOptical().intensity).toBe("restrained");
    expect(document.documentElement.dataset.holo).toBe("restrained");
    vi.unstubAllGlobals();
    clearOpticalMemory();
  });
});

describe("float and portrait masks", () => {
  it("orbits gently around the resting light", () => {
    const at = floatTarget(0);
    expect(at.rx).toBeCloseTo(0);
    expect(at.ry).toBeCloseTo(6.8);
    expect(at.lightX).toBeCloseTo(76);
    expect(at.lightY).toBeCloseTo(42);
  });

  it("pulls foil off the portrait and leaves booklet covers clear", () => {
    expect(portraitMask("driver")).toBe("right");
    expect(portraitMask("student")).toBe("center");
    expect(portraitMask("identity")).toBe("left");
    expect(portraitMask("passport", { cover: true })).toBe("none");
    expect(portraitMask("identity", { back: true })).toBe("none");
    expect(materialTag.passport).toContain("LEATHER");
    expect(materialTag.police).toContain("BRASS");
  });
});

describe("decorativeMachineLines", () => {
  it("uses only the holder and number and stays 44 characters", () => {
    const [a, b] = decorativeMachineLines("浅上常", "OC-020");
    expect(a).toHaveLength(44);
    expect(b).toHaveLength(44);
    expect(a.startsWith("ID<ATL")).toBe(true);
    expect(b).toContain("OC020");
    expect(b).toContain("FICTIONAL");
    expect(decorativeMachineLines("", "")[0]).toContain("ATLAS");
  });
});
