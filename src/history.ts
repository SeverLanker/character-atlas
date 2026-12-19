import type { Library } from "./model";
import { markOperation } from "./history-labels";
export type Update = Library | null | ((current: Library | null) => Library | null);
export type HistoryAction = "set" | "undo" | "redo";
export interface HistoryState {
  lastAction?: HistoryAction;
  current: Library | null;
  past: Library[];
  future: Library[];
  time: number;
  group: boolean;
}
export type Action =
  | { type: "set"; update: Update; time: number; checkpoint: boolean }
  | { type: "undo" }
  | { type: "redo" };
export function historyReducer(state: HistoryState, action: Action): HistoryState {
  if (action.type === "undo") {
    const previous = state.past.at(-1);
    if (!previous || !state.current) return state;
    return {
      lastAction: "undo",
      current: previous,
      past: state.past.slice(0, -1),
      future: [state.current, ...state.future],
      time: 0,
      group: false,
    };
  }
  if (action.type === "redo") {
    const next = state.future[0];
    if (!next || !state.current) return state;
    return {
      lastAction: "redo",
      current: next,
      past: [...state.past, state.current].slice(-40),
      future: state.future.slice(1),
      time: 0,
      group: false,
    };
  }
  const current =
    typeof action.update === "function"
      ? action.update(state.current)
      : action.update;
  if (current === state.current) return state;
  if (current) markOperation(current, state.current, "ui", action.time);
  const grouped =
    !action.checkpoint && state.group && action.time - state.time < 800;
  return {
    lastAction: "set",
    current,
    past:
      state.current && !grouped
        ? [...state.past, state.current].slice(-40)
        : state.past,
    future: [],
    time: action.time,
    group: Boolean(state.current) && !action.checkpoint,
  };
}
