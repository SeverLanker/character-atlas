import { regionHasCondition } from "./body.ts";
import type { Condition, Profile } from "./model.ts";

export const layers = { ext: "外观", skel: "骨骼", visc: "内脏", xray: "透视" };
export type Mode = keyof typeof layers;
export type Side = "front" | "back";
export type Template = "female" | "male";
export const categories = { injury: "创伤", pathology: "病理", implant: "改造", mark: "印记", trait: "特征" };

// Shared semantic ids. Side suffixes always refer to the character.
// area preserves a filter target in legacy diagrams, including custom masks.
function part(name: string, area: string, side?: Side) { return { name, area, side }; }
export const anatomy = {
  ext_head: part("头部", "头部"), ext_neck: part("颈部", "颈部"),
  ext_thorax: part("胸部", "胸部", "front"), ext_abdomen: part("腹部", "腹部", "front"),
  ext_upper_back: part("肩背", "背部", "back"), ext_lower_back: part("腰臀", "背部", "back"),
  ext_upper_arm_l: part("左上臂", "左臂"), ext_upper_arm_r: part("右上臂", "右臂"),
  ext_forearm_l: part("左前臂", "左臂"), ext_forearm_r: part("右前臂", "右臂"),
  ext_hand_l: part("左手", "左手"), ext_hand_r: part("右手", "右手"),
  ext_thigh_l: part("左大腿", "左腿"), ext_thigh_r: part("右大腿", "右腿"),
  ext_calf_l: part("左小腿", "左腿"), ext_calf_r: part("右小腿", "右腿"),
  ext_foot_l: part("左脚", "左脚"), ext_foot_r: part("右脚", "右脚"),
  skel_cranium: part("颅骨", "头部"), skel_spine: part("脊柱", "背部"),
  skel_ribcage: part("胸廓肋骨", "胸部"), skel_pelvis: part("骨盆", "躯干"),
  skel_arm_l: part("左臂骨", "左臂"), skel_arm_r: part("右臂骨", "右臂"),
  skel_leg_l: part("左腿骨", "左腿"), skel_leg_r: part("右腿骨", "右腿"),
  visc_brain: part("脑及中枢", "头部", "front"), visc_heart: part("心脏", "胸部", "front"),
  visc_lungs: part("肺叶", "胸部", "front"), visc_stomach: part("胃及消化道", "腹部", "front"),
  visc_liver_spleen: part("肝脾", "腹部", "front"), visc_kidneys: part("双肾", "腹部", "front"),
  visc_core: part("特殊核心", "躯干", "front"),
};
export type PartId = keyof typeof anatomy;
export const partIds = Object.keys(anatomy) as PartId[];
export function layer(id: PartId) { return id.split("_")[0] as Exclude<Mode, "xray">; }
export function partLabel(id: PartId) { return layers[layer(id)] + " · " + anatomy[id].name; }
export function visible(id: PartId, side: Side, mode: Mode) {
  return (!anatomy[id].side || anatomy[id].side === side) && (mode === "xray" || layer(id) === mode);
}

export interface AnatomyFields {
  partId?: PartId;
  category?: keyof typeof categories;
  summary?: string;
  tags?: string[];
  recordedAt?: string;
  integrity?: { current: number; max: number; label?: string };
  pinOffset?: { x: number; y: number };
  preferredSide?: Side;
}
export function validAnatomyFields(c: Record<string, unknown>) {
  const within = (n: unknown, a: number, b: number) => typeof n === "number" && Number.isFinite(n) && n >= a && n <= b;
  const optionalText = (s: unknown) => s === undefined || typeof s === "string";
  const bar = c.integrity, pin = c.pinOffset;
  return (c.partId === undefined || (typeof c.partId === "string" && Object.hasOwn(anatomy, c.partId))) &&
    (c.category === undefined || (typeof c.category === "string" && Object.hasOwn(categories, c.category))) &&
    optionalText(c.summary) && optionalText(c.recordedAt) &&
    (c.tags === undefined || (Array.isArray(c.tags) && c.tags.every(t => typeof t === "string"))) &&
    (c.preferredSide === undefined || c.preferredSide === "front" || c.preferredSide === "back") &&
    (bar === undefined || (!!bar && typeof bar === "object" && "current" in bar && "max" in bar &&
      within(bar.max, Number.MIN_VALUE, Number.MAX_VALUE) && within(bar.current, 0, Number(bar.max)) &&
      (!("label" in bar) || optionalText(bar.label)))) &&
    (pin === undefined || (!!pin && typeof pin === "object" && "x" in pin && "y" in pin &&
      within(pin.x, -1, 1) && within(pin.y, -1, 1)));
}

const exact = new Set(partIds.filter(id => layer(id) === "ext").map(id => anatomy[id].name));
export function hasOriginalDiagram(p: Profile) {
  const image = p.bodyImages;
  return p.body || (image && (!image.layered || image.front || image.back || image.model || image.display));
}
// Do not invent a precise anatomy location for an old general/system note.
export function targets(c: Condition, id: PartId) {
  if (c.partId) return c.partId === id;
  if (layer(id) !== "ext") return false;
  const { name, area } = anatomy[id];
  const text = c.area.trim();
  if (text === "左肩" || text === "右肩") return name === text[0] + "上臂";
  if (text === "左膝" || text === "右膝") return name === text[0] + "小腿";
  if (exact.has(text)) return text === name;
  return regionHasCondition(area, text);
}
export function locate(c: Condition) {
  if (c.partId) return c.partId;
  const candidates = partIds.filter(id => targets(c,id));
  return candidates.length === 1 ? candidates[0] : undefined;
}
export function levelOf(rows: Condition[]): Condition["severity"] | undefined {
  return rows.some(c => c.severity === "danger") ? "danger" : rows.some(c => c.severity === "notice") ? "notice" : rows.length ? "stable" : undefined;
}
export function details(c: Condition) {
  const bar = c.integrity;
  return [c.partId && partLabel(c.partId), c.category && categories[c.category], c.summary,
    bar && (bar.label || "完好度") + " " + bar.current + "/" + bar.max, c.tags?.join("、"), c.recordedAt].filter(Boolean).join(" · ");
}
export function templateFor(p: Profile): Template {
  if (p.bodyImages?.template) return p.bodyImages.template;
  if (p.body?.body_type.endsWith("_male")) return "male";
  if (p.body?.body_type.endsWith("_female")) return "female";
  return !p.display?.hiddenBasics.includes("gender") && /^(男|男性|男生|男士|male|m)$/i.test(p.basics.gender.trim()) ? "male" : "female";
}
export function heightOf(p: Profile) {
  if (p.body?.height_cm) return p.body.height_cm;
  if (p.display?.hiddenBasics.includes("height")) return;
  const height = p.basics.height.trim().match(/^(\d+(?:\.\d+)?)\s*(cm|厘米|公分|m|米)?$/i);
  if (!height) return;
  const cm = Number(height[1]) * (/^(m|米)$/i.test(height[2]) ? 100 : 1);
  return cm >= 30 && cm <= 300 ? Math.round(cm * 10) / 10 : undefined;
}
