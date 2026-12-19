import { createContext, useContext, useState, type ReactNode } from "react";
import { anatomy, layer, templateFor, visible, type Mode, type PartId, type Side, type Template } from "../anatomy";
import type { Profile, Condition } from "../model";

interface View {
  enabled: boolean;
  mode: Mode;
  side: Side;
  template: Template;
  selected?: PartId;
  filter?: PartId;
  record?: string;
  hover?: PartId;
  preview?: string;
}
interface Controller extends View {
  switchPlate: () => void;
  navigate: (change: Partial<Pick<View, "side" | "mode" | "template">>) => void;
  select: (id?: PartId, row?: Condition) => void;
  highlight: (id?: PartId, row?: Condition) => void;
}
const AtlasContext = createContext<Controller | null>(null);
export function useAtlas() { return useContext(AtlasContext); }

export function AtlasProvider({ profile, onFilter, onLocate, children, initialMode = "ext" }: {
  profile: Profile; onFilter: () => void; onLocate?: () => void; children: ReactNode; initialMode?: Mode;
}) {
  const [view, set] = useState<View>(() => ({
    enabled: !!profile.bodyImages?.layered, mode: initialMode, side: "front", template: templateFor(profile),
  }));
  function navigate(change: Partial<Pick<View, "side" | "mode" | "template">>) {
    const next = { ...view, ...change, hover: undefined, preview: undefined };
    if (next.side === "back" && next.mode === "visc") next.mode = "skel";
    if (next.selected && !visible(next.selected, next.side, next.mode)) {
      next.selected = undefined;
      next.filter = undefined;
      next.record = undefined;
    }
    set(next);
  }
  function select(id?: PartId, row?: Condition) {
    const deselect = !id || (row ? view.record === row.id && view.selected === id : view.filter === id);
    const next = { ...view, hover: undefined, preview: undefined };
    if (id && !deselect) {
      next.enabled = true;
      next.mode = view.mode === "xray" ? view.mode : layer(id);
      next.side = anatomy[id].side ?? row?.preferredSide ?? view.side;
    }
    set({ ...next, selected: deselect ? undefined : id, record: deselect ? undefined : row?.id,
      filter: deselect ? undefined : row ? view.filter : id });
    if (id && !row) onFilter();
    if (row && !deselect) onLocate?.();
  }
  return <AtlasContext.Provider value={{ ...view, navigate, select,
    switchPlate: () => set({ ...view, enabled: !view.enabled, filter: undefined, selected: undefined, record: undefined, hover: undefined, preview: undefined }),
    highlight: (id, row) => set(v => ({ ...v, hover: id, preview: row?.id })),
  }}>{children}</AtlasContext.Provider>;
}
