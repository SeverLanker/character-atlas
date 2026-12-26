import { useCallback, useRef, useState } from "react";
import { operationHistory } from "./history-labels";
export { historyReducer, type HistoryState, type HistoryAction } from "./history";
import { historyReducer, type Action, type HistoryState, type Update } from "./history";
export function useLibraryHistory() {
  const [state, setState] = useState<HistoryState>({ current: null, past: [], future: [], time: 0, group: false });
  const live = useRef(state), locked = useRef(false), queued = useRef<Action[]>([]);
  const publish = useCallback((next: HistoryState) => { live.current = next; setState(next); }, []);
  const send = useCallback((action: Action) => {
    if (locked.current) { queued.current.push(action); return; }
    publish(historyReducer(live.current, action));
  }, [publish]);
  const set = useCallback((update: Update, checkpoint = false, whenLocked: "queue" | "reject" = "queue") => {
    if (locked.current && whenLocked === "reject") {
      throw new Error("资料正在更新，尚未应用立绘。请在更新完成后重试。");
    }
    send({ type: "set", update, time: Date.now(), checkpoint });
  }, [send]);
  const undo = useCallback(() => send({ type: "undo" }), [send]);
  const redo = useCallback(() => send({ type: "redo" }), [send]);
  const getState = useCallback(() => live.current, []);
  const lock = useCallback(() => {
    if (locked.current) throw new Error("资料正在处理，请稍后重试");
    locked.current = true;
    return () => {
      locked.current = false;
      const pending = queued.current; queued.current = [];
      for (const action of pending) publish(historyReducer(live.current, action));
    };
  }, [publish]);
  return { library: state.current, operations: operationHistory(state), lastAction: state.lastAction, setLibrary: set, undo, redo, canUndo: !!state.past.length, canRedo: !!state.future.length, getState, publish, lock };
}
