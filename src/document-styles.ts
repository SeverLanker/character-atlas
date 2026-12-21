import type { DocumentType } from "./documents";

export const documentStyleIds = [
  "eu-polycarbonate",
  "nordic-id",
  "east-asia-resident",
  "east-asia-residence",
  "na-driver",
  "jp-driver",
  "modern-epassport",
  "vintage-passport",
  "cold-war-booklet",
  "nansen",
  "un-laissez-passer",
  "booklet-id",
] as const;
export type DocumentStyleId = (typeof documentStyleIds)[number];

export interface DocumentStyleInfo {
  id: DocumentStyleId;
  name: string;
  en: string;
  types: readonly DocumentType[];
  booklet: boolean;
  mrz: "td1" | "td3" | "none";
  portrait: "left" | "right" | "center";
  material: string;
  glow: string;
}

export const documentStyles: Record<DocumentStyleId, DocumentStyleInfo> = {
  "eu-polycarbonate": {
    id: "eu-polycarbonate",
    name: "欧盟聚碳酸酯身份证",
    en: "POLYCARBONATE ID",
    types: ["identity"],
    booklet: false,
    mrz: "td1",
    portrait: "left",
    material: "POLYCARBONATE · WAVE GUILLOCHE · TD1",
    glow: "rgba(168, 186, 92, 0.26)",
  },
  "nordic-id": {
    id: "nordic-id",
    name: "北欧国民身份证",
    en: "NORDIC IDENTITY CARD",
    types: ["identity"],
    booklet: false,
    mrz: "td1",
    portrait: "left",
    material: "MATTE CARD · CHIP · OPEN GRID",
    glow: "rgba(196, 64, 72, 0.22)",
  },
  "east-asia-resident": {
    id: "east-asia-resident",
    name: "东亚居民 / 个人编号卡",
    en: "RESIDENT CARD",
    types: ["identity"],
    booklet: false,
    mrz: "none",
    portrait: "left",
    material: "PASTEL CARD · FLORAL GROUND · CIVIC GRID",
    glow: "rgba(214, 156, 176, 0.24)",
  },
  "east-asia-residence": {
    id: "east-asia-residence",
    name: "东亚居留卡",
    en: "RESIDENCE CARD",
    types: ["identity", "other"],
    booklet: false,
    mrz: "none",
    portrait: "right",
    material: "PALE GREEN · MAP WATERMARK · STATUS BAND",
    glow: "rgba(92, 164, 132, 0.24)",
  },
  "na-driver": {
    id: "na-driver",
    name: "北美州驾照",
    en: "DRIVER LICENSE",
    types: ["driver"],
    booklet: false,
    mrz: "none",
    portrait: "left",
    material: "LAMINATE · GHOST PORTRAIT · CLASS GRID",
    glow: "rgba(72, 118, 176, 0.24)",
  },
  "jp-driver": {
    id: "jp-driver",
    name: "日本驾驶执照",
    en: "DRIVING LICENCE",
    types: ["driver"],
    booklet: false,
    mrz: "none",
    portrait: "left",
    material: "PALE CARD · CONDITION BAND · TABLE GRID",
    glow: "rgba(86, 148, 112, 0.22)",
  },
  "modern-epassport": {
    id: "modern-epassport",
    name: "现代生物识别护照资料页",
    en: "E-PASSPORT",
    types: ["passport"],
    booklet: true,
    mrz: "td3",
    portrait: "left",
    material: "BIOMETRIC PAGE · GUILLOCHE · TD3",
    glow: "rgba(48, 72, 128, 0.24)",
  },
  "vintage-passport": {
    id: "vintage-passport",
    name: "历史护照（1900–1940 年代）",
    en: "HISTORICAL PASSPORT",
    types: ["passport"],
    booklet: true,
    mrz: "none",
    portrait: "left",
    material: "AGED PAPER · WAX SEAL · FORM LINES",
    glow: "rgba(168, 124, 64, 0.24)",
  },
  "cold-war-booklet": {
    id: "cold-war-booklet",
    name: "冷战时期册式证件",
    en: "BOOKLET DOCUMENT",
    types: ["passport", "identity"],
    booklet: true,
    mrz: "none",
    portrait: "left",
    material: "CLOTH COVER · RULED INNER PAGE",
    glow: "rgba(48, 92, 72, 0.24)",
  },
  nansen: {
    id: "nansen",
    name: "南森 / 无国籍旅行证件",
    en: "TRAVEL DOCUMENT",
    types: ["passport", "other"],
    booklet: true,
    mrz: "none",
    portrait: "left",
    material: "GREY-BROWN PAPER · THREAD BINDING",
    glow: "rgba(156, 92, 72, 0.22)",
  },
  "un-laissez-passer": {
    id: "un-laissez-passer",
    name: "国际组织通行证",
    en: "LAISSEZ-PASSER",
    types: ["passport", "other"],
    booklet: true,
    mrz: "td3",
    portrait: "left",
    material: "PALE BLUE CLOTH · SILVER FOIL",
    glow: "rgba(96, 148, 196, 0.26)",
  },
  "booklet-id": {
    id: "booklet-id",
    name: "册式身份证",
    en: "IDENTITY BOOKLET",
    types: ["identity"],
    booklet: true,
    mrz: "none",
    portrait: "left",
    material: "CLOTH BOOKLET · DATA PAGE · REGISTER",
    glow: "rgba(92, 84, 64, 0.22)",
  },
};

export const documentStylePresets: {
  id: string;
  label: string;
  type: DocumentType;
  style: DocumentStyleId;
  title: string;
}[] = [
  { id: "eu", label: "欧盟身份证样式", type: "identity", style: "eu-polycarbonate", title: "居民身份证" },
  { id: "nordic", label: "北欧身份证样式", type: "identity", style: "nordic-id", title: "国民身份证" },
  { id: "resident", label: "东亚居民卡样式", type: "identity", style: "east-asia-resident", title: "居民卡" },
  { id: "residence", label: "东亚居留卡样式", type: "identity", style: "east-asia-residence", title: "居留卡" },
  { id: "na-dl", label: "北美驾照样式", type: "driver", style: "na-driver", title: "驾驶执照" },
  { id: "jp-dl", label: "日本驾照样式", type: "driver", style: "jp-driver", title: "驾驶执照" },
  { id: "epassport", label: "现代电子护照样式", type: "passport", style: "modern-epassport", title: "护照" },
  { id: "vintage", label: "历史护照（1900–1940）", type: "passport", style: "vintage-passport", title: "护照" },
  { id: "coldwar", label: "冷战册式证件", type: "passport", style: "cold-war-booklet", title: "旅行证件" },
  { id: "nansen", label: "南森 / 无国籍证件", type: "passport", style: "nansen", title: "旅行证件" },
  { id: "laissez", label: "国际组织通行证", type: "passport", style: "un-laissez-passer", title: "通行证" },
  { id: "booklet-id", label: "册式身份证", type: "identity", style: "booklet-id", title: "身份册" },
];

const styleSet = new Set<string>(documentStyleIds);

export function isDocumentStyleId(value: string): value is DocumentStyleId {
  return styleSet.has(value);
}

/** Unknown or empty values fall back to the type's original look. */
export function resolveDocumentStyle(
  style: string | undefined,
  type: DocumentType,
): DocumentStyleId | undefined {
  if (!style || !isDocumentStyleId(style)) return undefined;
  return documentStyles[style].types.includes(type) ? style : undefined;
}

export function stylesForType(type: DocumentType): DocumentStyleInfo[] {
  return documentStyleIds
    .map((id) => documentStyles[id])
    .filter((style) => style.types.includes(type));
}

export function documentStyleClass(style: DocumentStyleId | undefined): string {
  return style ? ` doc-style-${style}` : "";
}

export function isBookletDocument(doc: {
  type: DocumentType;
  style?: string;
}): boolean {
  const style = resolveDocumentStyle(doc.style, doc.type);
  if (style) return documentStyles[style].booklet;
  return doc.type === "passport" || doc.type === "police";
}

export function styleUsesTd1(doc: { type: DocumentType; style?: string }): boolean {
  const style = resolveDocumentStyle(doc.style, doc.type);
  return style ? documentStyles[style].mrz === "td1" : false;
}

export function styleUsesTd3(doc: { type: DocumentType; style?: string }): boolean {
  const style = resolveDocumentStyle(doc.style, doc.type);
  if (style) return documentStyles[style].mrz === "td3";
  return doc.type === "passport";
}
