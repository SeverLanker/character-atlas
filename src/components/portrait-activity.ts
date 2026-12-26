import { createContext } from "react";

export type PortraitActivity = "idle" | "importing" | "inspecting";

// One portrait input owns the active editor page. Its enclosing dossier also
// needs to know when closing would discard work or the stage is fully covered.
export const PortraitWork = createContext<{
  activity: PortraitActivity;
  report: (value: PortraitActivity) => void;
}>({ activity: "idle", report: () => {} });
