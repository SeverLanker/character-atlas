import { describe, expect, it } from "vitest";
import {
  createDocument,
  documentExtendedFields,
  documentFieldLabels,
  mrzCheckDigit,
  mrzLines,
  mrzTd1Lines,
  secretDocumentView,
  validateDocuments,
} from "./documents";
import {
  documentStyleIds,
  documentStyles,
  isBookletDocument,
  resolveDocumentStyle,
  stylesForType,
} from "./document-styles";
import { bookletPages, isBooklet, isBookletType } from "./document-motion";
import { createCharacter, migrateLibrary, validateLibrary, type Library } from "./model";
import { characterToMarkdown } from "./export/markdown";
import { buildSearchIndex } from "./search";
import { portraitMask, documentMaterialTag } from "./document-optical";

const profile = () => createCharacter("公开名").versions[0].profile;

describe("新增证件字段与校验", () => {
  it("接受全部新增可选字段，拒绝未知字段键", () => {
    const doc = createDocument("identity", profile(), "i");
    doc.fields.signature = "林浅";
    doc.fields.ethnicity = "人类";
    doc.fields.personalNumber = "PN-01";
    expect(() => validateDocuments([doc])).not.toThrow();
    expect(() =>
      validateDocuments([{ ...doc, fields: { ...doc.fields, mystery: "x" } }]),
    ).toThrow(/未知|已知/);
    expect(documentFieldLabels.signature).toBe("签名");
    expect(documentExtendedFields.driver).toContain("endorsements");
    expect(documentExtendedFields.passport).toContain("description");
  });

  it("style 为可选字符串；未知样式不导致校验失败", () => {
    const doc = createDocument("passport", profile(), "p");
    expect(() => validateDocuments([{ ...doc, style: "vintage-passport" }])).not.toThrow();
    expect(() => validateDocuments([{ ...doc, style: "future-style" }])).not.toThrow();
    expect(() => validateDocuments([{ ...doc, style: 12 as unknown as string }])).toThrow();
  });

  it("旧证件无 style、无新字段仍可通过校验并保持 schema 2 往返", () => {
    const character = createCharacter("旧角色");
    character.versions[0].profile.documents = [
      createDocument("identity", character.versions[0].profile, "legacy"),
    ];
    const library: Library = { schemaVersion: 2, characters: [character] };
    validateLibrary(library);
    const migrated = migrateLibrary(library);
    expect(migrated.schemaVersion).toBe(2);
    expect(migrated.characters[0].versions[0].profile.documents![0].style).toBeUndefined();
    expect(migrated.characters[0].versions[0].profile.documents![0].fields.signature).toBeUndefined();
  });
});

describe("样式解析与小册子", () => {
  it("未知或不适用的样式回退到类型默认外观", () => {
    expect(resolveDocumentStyle(undefined, "identity")).toBeUndefined();
    expect(resolveDocumentStyle("nope", "identity")).toBeUndefined();
    expect(resolveDocumentStyle("na-driver", "identity")).toBeUndefined();
    expect(resolveDocumentStyle("eu-polycarbonate", "identity")).toBe("eu-polycarbonate");
    expect(stylesForType("driver").map((s) => s.id)).toEqual(["na-driver", "jp-driver"]);
    expect(documentStyleIds).toHaveLength(12);
    expect(Object.keys(documentStyles)).toHaveLength(12);
  });

  it("册式身份证与历史旅行证件按样式翻页，默认身份证仍是卡片", () => {
    const identity = createDocument("identity", profile(), "i");
    expect(isBookletType("identity")).toBe(false);
    expect(isBooklet(identity)).toBe(false);
    expect(bookletPages(identity)).toEqual([]);
    const booklet = { ...identity, style: "booklet-id", fields: { holder: "林浅", number: "ID-1", fatherName: "林父" } };
    expect(isBooklet(booklet)).toBe(true);
    expect(isBookletDocument(booklet)).toBe(true);
    const pages = bookletPages(booklet);
    expect(pages[0].title).toBe("资料页");
    expect(pages.some((page) => page.title === "登记页")).toBe(true);
  });

  it("光学遮罩与材质可按样式覆盖，默认类型保持原值", () => {
    expect(portraitMask("driver")).toBe("right");
    expect(portraitMask("driver", { style: "na-driver" })).toBe("left");
    expect(portraitMask("identity", { style: "east-asia-residence" })).toBe("right");
    expect(documentMaterialTag("identity")).toContain("POLYCARBONATE");
    expect(documentMaterialTag("passport", "nansen")).toContain("THREAD");
    expect(documentMaterialTag("identity", "nansen")).toContain("POLYCARBONATE");
  });
});

describe("TD3 / TD1 机读码", () => {
  it("空的新字段时 TD3 仍使用虚构 ATL 与证件代码 P", () => {
    const doc = createDocument("passport", profile(), "p");
    Object.assign(doc.fields, {
      romanName: "Lin Mi",
      number: "L898902C3",
      birthday: "1990-08-12",
      expires: "2032-01-02",
      gender: "女",
    });
    const [a, b] = mrzLines(doc);
    expect(a.startsWith("P<ATLLIN<<MI")).toBe(true);
    expect(b.slice(10, 13)).toBe("ATL");
    expect(mrzCheckDigit("L898902C3")).toBe("6");
  });

  it("读取证件代码、签发国、姓名拆分和个人编号并写入校验位", () => {
    const doc = createDocument("passport", profile(), "p");
    Object.assign(doc.fields, {
      documentCode: "PD",
      issuingCountry: "xy",
      surname: "Lin",
      givenNames: "Mi Atlas",
      number: "L898902C3",
      birthday: "1990-08-12",
      expires: "2032-01-02",
      gender: "女",
      personalNumber: "PN9988",
      nationality: " should-ignore ",
    });
    const [a, b] = mrzLines(doc);
    expect(a.startsWith("PDXY<LIN<<MI<ATLAS")).toBe(true);
    expect(b.slice(10, 13)).toBe("XY<");
    expect(b.slice(28, 42)).toContain("PN9988");
    expect(b[42]).toBe(mrzCheckDigit(b.slice(28, 42)));
    expect(a).toHaveLength(44);
    expect(b).toHaveLength(44);
  });

  it("TD1 生成三行 30 位并带校验位", () => {
    const doc = createDocument("identity", profile(), "i");
    Object.assign(doc.fields, {
      documentCode: "I",
      issuingCountry: "ATL",
      surname: "LIN",
      givenNames: "MI",
      number: "D23145890",
      birthday: "1974-08-12",
      expires: "2012-04-15",
      gender: "女",
    });
    const [l1, l2, l3] = mrzTd1Lines(doc);
    expect(l1).toHaveLength(30);
    expect(l2).toHaveLength(30);
    expect(l3).toHaveLength(30);
    expect(l1.startsWith("I<ATLD23145890")).toBe(true);
    expect(l1[14]).toBe(mrzCheckDigit("D23145890"));
    expect(l2[7]).toBe("F");
    expect(l3.startsWith("LIN<<MI")).toBe(true);
    expect(l2[29]).toMatch(/\d/);
  });
});

describe("秘密身份、检索与导出", () => {
  it("秘密身份视图保留 style 与新字段", () => {
    const pub = profile();
    const sec = profile();
    sec.basics.name = "秘密名";
    const doc = createDocument("identity", pub, "i");
    doc.style = "east-asia-resident";
    doc.fields.ethnicity = "人类";
    const view = secretDocumentView([doc], pub, sec);
    expect(view[0].style).toBe("east-asia-resident");
    expect(view[0].fields.ethnicity).toBe("人类");
    expect(view[0].fields.holder).toBe("秘密名");
  });

  it("Markdown 与检索包含新字段和样式名", () => {
    const character = createCharacter("检索角色");
    const doc = createDocument("driver", character.versions[0].profile, "d");
    doc.style = "na-driver";
    doc.fields.endorsements = "N";
    doc.fields.restrictions = "B";
    character.versions[0].profile.documents = [doc];
    const library: Library = { schemaVersion: 2, characters: [character] };
    const md = characterToMarkdown(character, library, {});
    expect(md).toContain("样式：北美州驾照");
    expect(md).toContain("附加准驾");
    expect(buildSearchIndex(library).some((hit) => hit.text.includes("N") && hit.field === "证件")).toBe(true);
  });
});
