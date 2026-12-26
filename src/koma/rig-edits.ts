import type { Change, EyeSettings } from "./inspection";
import type { AvatarModel } from "./types/rig";

export type Tuning = EyeSettings & { hairPerspective: boolean };
export type RigEdit = { tuning: Tuning; changes: Map<string, Change> };

export function originalEdit(model: AvatarModel): RigEdit {
  const { upperLidFollow, irisDownTravel, hairPerspective } = model;
  return { tuning: { upperLidFollow, irisDownTravel, hairPerspective: !!hairPerspective }, changes: new Map() };
}

export function sameEyes(a: EyeSettings, b: EyeSettings) {
  return a.upperLidFollow === b.upperLidFollow && a.irisDownTravel === b.irisDownTravel;
}

export function sameEdit(a: RigEdit, b: RigEdit) {
  if (a === b) return true;
  if (a.tuning.hairPerspective !== b.tuning.hairPerspective || !sameEyes(a.tuning, b.tuning) ||
    a.changes.size !== b.changes.size) return false;
  for (const [file, change] of a.changes) {
    const other = b.changes.get(file);
    if (!other || change.x !== other.x || change.y !== other.y || change.replacement !== other.replacement) return false;
  }
  return true;
}

export type EditHistory = {
  past: RigEdit[];
  present: RigEdit;
  future: RigEdit[];
  gesture?: number;
};

export function editHistory(present: RigEdit): EditHistory {
  return { past: [], present, future: [] };
}

// Snapshots share unchanged layers. Bound extra retained PNG bytes as well as the
// number of edits: a few large replacements can cost more than 30 slider drags.
function bounded(stack: RigEdit[], current: RigEdit) {
  const buffers = new Set<ArrayBuffer>();
  let size = 0;
  function count(edit: RigEdit) {
    for (const change of edit.changes.values()) {
      for (const png of [change.bytes, change.replacement]) {
        if (!png || buffers.has(png.buffer)) continue;
        buffers.add(png.buffer);
        size += png.buffer.byteLength;
      }
    }
  }
  count(current);
  size = 0;
  return stack.slice(0, 30).filter(edit => {
    count(edit);
    return size <= 24 * 1024 * 1024;
  });
}

export function recordEdit(history: EditHistory, present: RigEdit, gesture?: number): EditHistory {
  if (sameEdit(history.present, present)) return history;
  const continued = gesture !== undefined && gesture === history.gesture;
  const stack = continued ? history.past : [history.present, ...history.past];
  const undone = continued && stack.length > 0 && sameEdit(stack[0], present);
  return { past: bounded(undone ? stack.slice(1) : stack, present), present, future: [], gesture: undone ? undefined : gesture };
}

export function recallEdit(history: EditHistory, redo: boolean): EditHistory {
  const { past, present, future } = history;
  const next = (redo ? future : past)[0];
  if (!next) return history;
  return {
    past: redo ? bounded([present, ...past], next) : past.slice(1),
    present: next,
    future: redo ? future.slice(1) : bounded([present, ...future], next),
  };
}
