import type { Basics, Profile } from "./model";

export const documentFieldLabels = {
  holder: "姓名",
  romanName: "外文姓名",
  number: "证件编号",
  gender: "性别",
  birthday: "出生日期",
  nationality: "国籍 / 地区",
  birthplace: "出生地",
  address: "住址",
  issuer: "签发机关",
  issued: "签发日期",
  expires: "有效期至",
  vehicleClass: "准驾车型",
  firstIssued: "初次领证日期",
  school: "学校",
  faculty: "院系",
  major: "专业",
  grade: "年级 / 班级",
  organization: "单位",
  department: "部门",
  position: "职务",
  rank: "警衔",
  notes: "备注",
  signature: "签名",
  issuingCountry: "签发国 / 地区代码",
  documentCode: "证件类别代码",
  personalNumber: "个人编号",
  bloodType: "血型",
  height: "身高",
  eyeColor: "眼睛颜色",
  hairColor: "发色",
  ethnicity: "民族",
  serialNumber: "证件流水号 / 防伪码",
  issuePlace: "签发地点",
  surname: "姓",
  givenNames: "名",
  fatherName: "父亲姓名",
  motherName: "母亲姓名",
  maritalStatus: "婚姻状况",
  endorsements: "附加准驾",
  restrictions: "限制条件",
  occupation: "职业",
  companions: "偕行人",
  description: "体貌特征",
  residenceStatus: "居留资格",
  workPermission: "就労限制",
  periodOfStay: "在留期间",
} as const;
export type DocumentField = keyof typeof documentFieldLabels;

/** Optional fields shown in the editor's collapsed 「更多信息」 section. */
export const documentExtendedFields: Record<DocumentType, readonly DocumentField[]> = {
  identity: [
    "surname",
    "givenNames",
    "ethnicity",
    "personalNumber",
    "signature",
    "serialNumber",
    "issuingCountry",
    "documentCode",
    "bloodType",
    "height",
    "fatherName",
    "motherName",
    "maritalStatus",
    "residenceStatus",
    "workPermission",
    "periodOfStay",
    "issuePlace",
  ],
  driver: [
    "surname",
    "givenNames",
    "endorsements",
    "restrictions",
    "bloodType",
    "height",
    "eyeColor",
    "hairColor",
    "signature",
    "serialNumber",
    "issuingCountry",
    "issuePlace",
  ],
  passport: [
    "surname",
    "givenNames",
    "documentCode",
    "issuingCountry",
    "personalNumber",
    "signature",
    "issuePlace",
    "occupation",
    "companions",
    "description",
    "height",
    "eyeColor",
    "hairColor",
    "serialNumber",
  ],
  student: ["bloodType", "signature", "serialNumber"],
  work: ["bloodType", "signature", "serialNumber"],
  police: ["bloodType", "signature", "serialNumber"],
  other: [
    "surname",
    "givenNames",
    "signature",
    "issuingCountry",
    "documentCode",
    "personalNumber",
    "residenceStatus",
    "workPermission",
    "periodOfStay",
    "serialNumber",
    "issuePlace",
    "bloodType",
  ],
};

type Template = {
  name: string;
  en: string;
  numberLabel: string;
  fields: readonly DocumentField[];
};
export const documentTemplates = {
  identity: {
    name: "身份证",
    en: "IDENTITY CARD",
    numberLabel: "身份号码",
    fields: [
      "holder",
      "gender",
      "birthday",
      "nationality",
      "address",
      "number",
      "issuer",
      "issued",
      "expires",
    ],
  },
  driver: {
    name: "驾驶证",
    en: "DRIVING LICENCE",
    numberLabel: "驾驶证号",
    fields: [
      "holder",
      "gender",
      "birthday",
      "address",
      "number",
      "vehicleClass",
      "firstIssued",
      "issuer",
      "issued",
      "expires",
    ],
  },
  passport: {
    name: "护照",
    en: "PASSPORT",
    numberLabel: "护照号码",
    fields: [
      "holder",
      "romanName",
      "gender",
      "birthday",
      "nationality",
      "birthplace",
      "number",
      "issuer",
      "issued",
      "expires",
    ],
  },
  student: {
    name: "学生证",
    en: "STUDENT CARD",
    numberLabel: "学号",
    fields: [
      "holder",
      "gender",
      "birthday",
      "school",
      "faculty",
      "major",
      "grade",
      "number",
      "issued",
      "expires",
    ],
  },
  work: {
    name: "工作证",
    en: "STAFF CARD",
    numberLabel: "工号",
    fields: [
      "holder",
      "organization",
      "department",
      "position",
      "number",
      "issuer",
      "issued",
      "expires",
    ],
  },
  police: {
    name: "警官证",
    en: "POLICE OFFICER",
    numberLabel: "警号",
    fields: [
      "holder",
      "organization",
      "department",
      "rank",
      "position",
      "number",
      "issuer",
      "issued",
      "expires",
    ],
  },
  other: {
    name: "自定义证件",
    en: "PERSONAL DOCUMENT",
    numberLabel: "证件编号",
    fields: [
      "holder",
      "organization",
      "position",
      "number",
      "issuer",
      "issued",
      "expires",
    ],
  },
} as const satisfies Record<string, Template>;
export type DocumentType = keyof typeof documentTemplates;
export interface CharacterDocument {
  id: string;
  type: DocumentType;
  title: string;
  portrait: string;
  fields: Partial<Record<DocumentField, string>>;
  /** Optional visual style. Unknown values fall back to the type default. */
  style?: string;
}
export const MAX_DOCUMENTS = 100;
export const MAX_TITLE = 120;
export const MAX_FIELD = 2000;
export function documentLabel(
  type: DocumentType,
  field: DocumentField,
): string {
  return field === "number"
    ? documentTemplates[type].numberLabel
    : documentFieldLabels[field];
}
export function documentFieldKeys(type: DocumentType): DocumentField[] {
  return [
    ...documentTemplates[type].fields,
    ...documentExtendedFields[type],
    "notes",
  ];
}
export function filledDocumentFields(
  doc: CharacterDocument,
  keys: readonly DocumentField[] = documentFieldKeys(doc.type),
): DocumentField[] {
  return keys.filter((key) => doc.fields[key]?.trim());
}
export function documentSignature(doc: CharacterDocument): string {
  return doc.fields.signature?.trim() || doc.fields.holder?.trim() || "未署名";
}
export function createDocument(
  type: DocumentType,
  profile: Profile,
  id: string = crypto.randomUUID(),
): CharacterDocument {
  const read = (key: keyof Basics) =>
    profile.display?.hiddenBasics.includes(key)
      ? ""
      : (profile.basics[key] ?? "");
  const candidates: Partial<Record<DocumentField, string>> = {
    holder: read("name"),
    gender: read("gender"),
    birthday: read("birthday"),
    birthplace: read("birthplace"),
    address: read("residence"),
    organization: read("affiliation"),
    school: read("affiliation"),
    position: read("occupation"),
    height: read("height"),
    bloodType: read("blood"),
    ethnicity: read("species"),
    occupation: read("occupation"),
    // A driving licence, passport or staff number is not the character's identity number.
    ...(type === "identity" ? { number: read("code") } : {}),
  };
  const allowed = new Set<DocumentField>([
    ...documentTemplates[type].fields,
    ...documentExtendedFields[type],
  ]);
  const fields = Object.fromEntries(
    [...allowed]
      .filter((key) => candidates[key])
      .map((key) => [key, candidates[key]]),
  );
  return {
    id,
    type,
    title: documentTemplates[type].name,
    portrait: profile.portrait,
    fields,
  };
}
/** Older profiles retain an identity preview until the first explicit document edit. [] means an empty wallet. */
export function profileDocuments(profile: Profile): CharacterDocument[] {
  return (
    profile.documents ?? [
      createDocument("identity", profile, "legacy-identity"),
    ]
  );
}
export function validateDocuments(
  value: unknown,
): asserts value is CharacterDocument[] {
  const object = (v: unknown): v is Record<string, unknown> =>
    !!v && typeof v === "object" && !Array.isArray(v);
  const check = (ok: unknown, text: string) => {
    if (!ok) throw new Error("证件资料无效：" + text);
  };
  if (!Array.isArray(value)) throw new Error("证件资料无效：需要证件列表");
  check(value.length <= MAX_DOCUMENTS, `每套最多 ${MAX_DOCUMENTS} 张`);
  const ids = new Set<string>();
  for (const doc of value) {
    if (!object(doc)) throw new Error("证件资料无效：条目不是对象");
    check(
      typeof doc.id === "string" &&
        doc.id.trim() &&
        doc.id.length <= 200 &&
        !ids.has(doc.id),
      "编号缺失或重复",
    );
    ids.add(doc.id as string);
    check(
      typeof doc.type === "string" &&
        Object.hasOwn(documentTemplates, doc.type),
      "未知证件类型",
    );
    check(
      typeof doc.title === "string" && doc.title.length <= MAX_TITLE,
      "名称必须是 120 字以内的文字",
    );
    check(
      typeof doc.portrait === "string" &&
        (!doc.portrait ||
          /^builtin:[0-2]$/.test(doc.portrait) ||
          /^[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp|gif)$/.test(doc.portrait)),
      "照片引用不合法",
    );
    check(
      object(doc.fields) &&
        Object.entries(doc.fields).every(
          ([key, text]) =>
            Object.hasOwn(documentFieldLabels, key) && typeof text === "string" && text.length <= MAX_FIELD,
        ),
      `字段必须是已知的文字字段，每项最多 ${MAX_FIELD} 字`,
    );
    if (doc.style !== undefined) {
      check(
        typeof doc.style === "string" && doc.style.length <= 40,
        "样式必须是 40 字以内的文字",
      );
    }
  }
}

/** The identity card is the primary document; without one, the first document stands in. */
export function primaryDocument(docs: readonly CharacterDocument[]): CharacterDocument | undefined {
  return docs.find((doc) => doc.type === "identity") ?? docs[0];
}
/** Display order: primary first, the rest in saved order. Storage order is never changed. */
export function orderDocuments(docs: readonly CharacterDocument[]): CharacterDocument[] {
  const primary = primaryDocument(docs);
  return primary ? [primary, ...docs.filter((doc) => doc !== primary)] : [];
}
/**
 * Secret identity that still inherits the public documents: show them under the secret
 * holder name, identity number and portrait. Only identity cards take the identity number,
 * as in createDocument. Fields the secret profile hides or leaves empty keep the public value.
 */
export function secretDocumentView(docs: readonly CharacterDocument[], publicProfile: Profile, secretProfile: Profile): CharacterDocument[] {
  const value = (profile: Profile, key: keyof Basics) =>
    profile.display?.hiddenBasics.includes(key) ? "" : (profile.basics[key] ?? "").trim();
  const name = value(secretProfile, "name"), code = value(secretProfile, "code");
  return docs.map((doc) => {
    const fields = { ...doc.fields };
    if (name) fields.holder = name;
    if (code && doc.type === "identity") fields.number = code;
    const portrait = doc.portrait === publicProfile.portrait && secretProfile.portrait !== publicProfile.portrait ? secretProfile.portrait : doc.portrait;
    return { ...doc, fields, portrait };
  });
}

const MRZ_LENGTH = 44;
const TD1_LENGTH = 30;
const mrzText = (value: string) => value.normalize("NFKD").toUpperCase().replace(/[^A-Z0-9 <]/g, "").trim().replace(/\s+/g, "<");
/** ICAO 9303 check digit: weights 7-3-1, letters A=10 … Z=35, filler = 0. */
export function mrzCheckDigit(value: string): string {
  const weights = [7, 3, 1];
  let sum = 0;
  [...value].forEach((char, i) => {
    const n = char === "<" ? 0 : /\d/.test(char) ? Number(char) : char.charCodeAt(0) - 55;
    sum += n * weights[i % 3]!;
  });
  return String(sum % 10);
}
const mrzDigit = mrzCheckDigit;
const mrzDate = (value = "") => {
  const digits = value.match(/\d+/g) ?? [];
  const [year = "", month = "", day = ""] = digits;
  if (year.length === 4 && month && day) return year.slice(2) + month.padStart(2, "0").slice(-2) + day.padStart(2, "0").slice(-2);
  return "<<<<<<";
};
const mrzSex = (gender = "") =>
  /女|F/i.test(gender) ? "F" : /男|M/i.test(gender) ? "M" : "<";
/** 1–3 A–Z letters, padded to 3 with fillers; otherwise the fictional ATL code. */
export function mrzCountryCode(value = ""): string {
  const letters = value.normalize("NFKD").toUpperCase().replace(/[^A-Z]/g, "");
  if (letters.length >= 1 && letters.length <= 3) return letters.padEnd(3, "<");
  return "ATL";
}
/** 1–2 A–Z letters for the document code; passports default to P<. */
export function mrzDocumentCode(value = "", fallback = "P"): string {
  const letters = value.normalize("NFKD").toUpperCase().replace(/[^A-Z]/g, "");
  if (letters.length >= 1 && letters.length <= 2) return letters.padEnd(2, "<");
  return fallback.padEnd(2, "<").slice(0, 2);
}
function mrzName(doc: CharacterDocument, width: number): string {
  const surnameField = mrzText(doc.fields.surname ?? "");
  const givenField = mrzText(doc.fields.givenNames ?? "");
  if (surnameField || givenField) {
    const surname = surnameField.replace(/</g, "") || "HOLDER";
    const given = givenField.split("<").filter(Boolean).join("<");
    return `${surname}<<${given}`.padEnd(width, "<").slice(0, width);
  }
  const roman = mrzText(doc.fields.romanName ?? "") || mrzText(doc.fields.holder ?? "") || "HOLDER";
  const [surname, ...given] = roman.split("<").filter(Boolean);
  return `${surname}<<${given.join("<")}`.padEnd(width, "<").slice(0, width);
}
function mrzDocNumber(doc: CharacterDocument): string {
  return (mrzText(doc.fields.number ?? "").replace(/</g, "") || "000000000").padEnd(9, "<").slice(0, 9);
}
function mrzOptional(doc: CharacterDocument, width: number): string {
  const raw = mrzText(doc.fields.personalNumber ?? "").replace(/</g, "");
  return (raw || "").padEnd(width, "<").slice(0, width);
}
/**
 * Two 44-character machine-readable lines for the passport data page, ICAO 9303 style with
 * check digits. The issuing code "ATL" is fictional (Character Atlas), never a real state.
 */
export function mrzLines(doc: CharacterDocument): [string, string] {
  const issuing = mrzCountryCode(doc.fields.issuingCountry);
  const nationalityRaw = (doc.fields.nationality ?? "").trim();
  const nationality = /^[A-Za-z]{1,3}$/.test(nationalityRaw)
    ? mrzCountryCode(nationalityRaw)
    : issuing;
  const code = mrzDocumentCode(doc.fields.documentCode, "P");
  const name = mrzName(doc, MRZ_LENGTH - 5);
  const line1 = `${code}${issuing}${name}`.padEnd(MRZ_LENGTH, "<").slice(0, MRZ_LENGTH);
  const number = mrzDocNumber(doc);
  const birth = mrzDate(doc.fields.birthday), expiry = mrzDate(doc.fields.expires);
  const sex = mrzSex(doc.fields.gender);
  const body = `${number}${mrzDigit(number)}${nationality}${birth}${mrzDigit(birth)}${sex}${expiry}${mrzDigit(expiry)}`;
  const optional = mrzOptional(doc, MRZ_LENGTH - body.length - 2);
  const line2 = `${body}${optional}${mrzDigit(optional)}${mrzDigit(body + optional)}`;
  return [line1, line2];
}
/**
 * Three 30-character TD1 lines for ID / residence / smart cards (ICAO 9303).
 * Check digits use the same 7-3-1 scheme as TD3.
 */
export function mrzTd1Lines(doc: CharacterDocument): [string, string, string] {
  const issuing = mrzCountryCode(doc.fields.issuingCountry);
  const nationalityRaw = (doc.fields.nationality ?? "").trim();
  const nationality = /^[A-Za-z]{1,3}$/.test(nationalityRaw)
    ? mrzCountryCode(nationalityRaw)
    : issuing;
  const code = mrzDocumentCode(doc.fields.documentCode, "I");
  const number = mrzDocNumber(doc);
  const optional1 = mrzOptional(doc, 15);
  const line1 = `${code}${issuing}${number}${mrzDigit(number)}${optional1}`.padEnd(TD1_LENGTH, "<").slice(0, TD1_LENGTH);
  const birth = mrzDate(doc.fields.birthday), expiry = mrzDate(doc.fields.expires);
  const sex = mrzSex(doc.fields.gender);
  const optional2 = "<".repeat(11);
  const line2Body = `${birth}${mrzDigit(birth)}${sex}${expiry}${mrzDigit(expiry)}${nationality}${optional2}`;
  const composite = mrzDigit(line1.slice(5) + line2Body.slice(0, 7) + line2Body.slice(8, 15) + line2Body.slice(18, 29));
  const line2 = `${line2Body}${composite}`.padEnd(TD1_LENGTH, "<").slice(0, TD1_LENGTH);
  const line3 = mrzName(doc, TD1_LENGTH);
  return [line1, line2, line3];
}
/** Deterministic decorative barcode widths (1–3) from any text; not a real symbology. */
export function barcodeBars(text: string, count = 42): number[] {
  let hash = 2166136261;
  for (const char of text || "ATLAS") hash = Math.imul(hash ^ char.codePointAt(0)!, 16777619) >>> 0;
  return Array.from({ length: count }, () => { hash = Math.imul(hash ^ (hash >>> 13), 2246822519) >>> 0; return 1 + (hash % 3); });
}
