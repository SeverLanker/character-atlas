import { TypeReveal } from "../TypeReveal";
import {
  BadgeCheck,
  BookOpen,
  CarFront,
  ContactRound,
  Fingerprint,
  GraduationCap,
  IdCard,
  Shield,
} from "lucide-react";
import type { Secret } from "../../model";
import {
  barcodeBars,
  documentLabel,
  documentSignature,
  documentTemplates,
  filledDocumentFields,
  mrzLines,
  mrzTd1Lines,
  type CharacterDocument,
  type DocumentField,
} from "../../documents";
import {
  documentStyles,
  resolveDocumentStyle,
  type DocumentStyleId,
} from "../../document-styles";
import { isBooklet } from "../../document-motion";
import { documentPortraitMask, decorativeMachineLines } from "../../document-optical";
import { Portrait } from "../Portrait";
import { KnockoutLayers } from "../KnockoutLayers";
import { OpticalLayers } from "../OpticalLayers";
import { useDocStyle } from "../../doc-style";
import { useDocumentOptical } from "../../document-optical";
import type { BookletPage } from "../../document-motion";

const icons = {
  identity: IdCard,
  driver: CarFront,
  passport: BookOpen,
  student: GraduationCap,
  work: ContactRound,
  police: Shield,
  other: BadgeCheck,
};

const microtext = "CHARACTER ATLAS · FICTIONAL DOCUMENT · 叙册 · ";

function Barcode({ text }: { text: string }) {
  const bars = barcodeBars(text);
  let x = 0;
  const rects = bars.map((width, i) => {
    const rect = i % 2 === 0 ? <rect key={i} x={x} y={0} width={width} height={20} /> : null;
    x += width;
    return rect;
  });
  return (
    <svg className="doc-barcode" viewBox={`0 0 ${x} 20`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
      {rects}
    </svg>
  );
}

function AtlasMark({ kind }: { kind: DocumentStyleId }) {
  if (kind === "un-laissez-passer") {
    return (
      <svg className="doc-style-emblem" viewBox="0 0 64 64" aria-hidden="true">
        <circle cx="32" cy="32" r="18" fill="none" stroke="currentColor" strokeWidth="1.4" />
        <ellipse cx="32" cy="32" rx="8" ry="18" fill="none" stroke="currentColor" strokeWidth="1.1" />
        <path d="M14 32h36M32 14c8 8 8 28 0 36M32 14c-8 8-8 28 0 36" fill="none" stroke="currentColor" strokeWidth="1.1" />
        <path d="M18 46c6-4 10-4 14 0 4-4 8-4 14 0" fill="none" stroke="currentColor" strokeWidth="1.2" />
      </svg>
    );
  }
  if (kind === "nansen" || kind === "vintage-passport") {
    return (
      <svg className="doc-style-emblem" viewBox="0 0 64 64" aria-hidden="true">
        <rect x="10" y="10" width="44" height="44" rx="3" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <circle cx="32" cy="32" r="12" fill="none" stroke="currentColor" strokeWidth="1.2" />
        <path d="M32 22v20M22 32h20" stroke="currentColor" strokeWidth="1.2" />
      </svg>
    );
  }
  return (
    <svg className="doc-style-emblem" viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="20" fill="none" stroke="currentColor" strokeWidth="1.3" />
      <path d="M32 12l4 14h14l-11 8 4 14-11-8-11 8 4-14-11-8h14z" fill="none" stroke="currentColor" strokeWidth="1.1" />
    </svg>
  );
}

function Field({
  doc,
  field,
  hidden,
  clinical,
  abbr,
}: {
  doc: CharacterDocument;
  field: DocumentField;
  hidden?: boolean;
  clinical?: boolean;
  abbr?: string;
}) {
  const value = doc.fields[field]?.trim();
  if (!value) return null;
  return (
    <div className={`document-field field-${field}`}>
      <span>{abbr ?? documentLabel(doc.type, field)}</span>
      <b>{clinical ? <TypeReveal id={`${doc.id}:${field}:${hidden ? "s" : "p"}`} text={value} /> : value}</b>
    </div>
  );
}

function styleFields(style: DocumentStyleId, doc: CharacterDocument): DocumentField[] {
  const extras = filledDocumentFields(doc).filter(
    (key) => key !== "holder" && key !== "number" && key !== "notes" && key !== "signature",
  );
  const pick = (order: DocumentField[]) => order.filter((key) => doc.fields[key]?.trim());
  if (style === "na-driver") {
    return pick([
      "vehicleClass", "endorsements", "restrictions", "birthday", "expires",
      "gender", "height", "eyeColor", "hairColor", "address", "issued", "firstIssued",
    ]);
  }
  if (style === "jp-driver") {
    return pick([
      "birthday", "address", "vehicleClass", "issued", "expires", "firstIssued",
      "bloodType", "height", "eyeColor",
    ]);
  }
  if (style === "eu-polycarbonate" || style === "nordic-id") {
    return pick([
      "surname", "givenNames", "gender", "birthday", "nationality",
      "birthplace", "expires", "personalNumber",
    ]);
  }
  if (style === "east-asia-residence") {
    return pick([
      "residenceStatus", "workPermission", "periodOfStay", "nationality",
      "birthday", "gender", "address", "expires",
    ]);
  }
  if (style === "east-asia-resident") {
    return pick([
      "gender", "birthday", "ethnicity", "address", "personalNumber", "expires",
    ]);
  }
  return extras.filter((key) =>
    ["gender", "birthday", "nationality", "birthplace", "address", "issuer", "issued", "expires", "romanName"].includes(key),
  );
}

const naAbbr: Partial<Record<DocumentField, string>> = {
  vehicleClass: "CLASS",
  endorsements: "END",
  restrictions: "RSTR",
  birthday: "DOB",
  expires: "EXP",
  gender: "SEX",
  height: "HGT",
  eyeColor: "EYES",
  hairColor: "HAIR",
  issued: "ISS",
};

export function StyledDocumentFace({
  document: doc,
  secret,
  onReveal,
  primary = false,
  hidden = false,
  stamp = false,
  onStamped,
  disableKnockout = false,
}: {
  document: CharacterDocument;
  secret?: Secret;
  onReveal?: () => void;
  primary?: boolean;
  hidden?: boolean;
  stamp?: boolean;
  onStamped?: () => void;
  disableKnockout?: boolean;
}) {
  const style = resolveDocumentStyle(doc.style, doc.type)!;
  const info = documentStyles[style];
  const template = documentTemplates[doc.type];
  const Icon = icons[doc.type];
  const title = doc.title || template.name;
  const trigger = secret?.enabled ? secret.trigger : undefined;
  const clinical = hidden && secret?.theme === "clinical";
  const docStyle = useDocStyle();
  const optical = useDocumentOptical();
  const booklet = isBooklet(doc);
  const knockout = !disableKnockout && docStyle !== "classic" && !booklet;
  const showGhost =
    optical.finish === "upgraded" &&
    !knockout &&
    Boolean(doc.portrait) &&
    (style === "na-driver" || style === "modern-epassport" || style === "eu-polycarbonate");
  const fields = styleFields(style, doc);
  const typed = (key: string, text: string, on: boolean) =>
    on ? <TypeReveal id={`${doc.id}:${key}:${hidden ? "s" : "p"}`} text={text} /> : text;
  const showTd3 = info.mrz === "td3" && !booklet;
  if (booklet) {
    return (
      <article
        className={`document-face document-${doc.type} doc-style-${style} is-booklet-cover${primary ? " is-primary" : ""}`}
        aria-label={`${title}预览${primary ? "（主证件）" : ""}`}
      >
        <span className="doc-pattern" aria-hidden="true" />
        <span className="doc-spine" aria-hidden="true"><span>{info.en}</span></span>
        <div className="doc-cover-plate">
          <AtlasMark kind={style} />
          <small>{info.en}</small>
          <h2>{title}</h2>
          {trigger === "name" ? (
            <button className="text-button" onClick={onReveal}>
              {doc.fields.holder || "姓名未填写"}
            </button>
          ) : (
            <p>{doc.fields.holder || "姓名未填写"}</p>
          )}
          <Portrait
            image={doc.portrait}
            className="document-photo doc-cover-photo"
            onClick={trigger === "portrait" ? onReveal : undefined}
            label="切换身份档案"
          />
          {trigger === "emblem" ? (
            <button className="document-seal" aria-label="切换身份档案" onClick={onReveal}>
              <Fingerprint size={32} strokeWidth={1} />
            </button>
          ) : (
            <span className="doc-cover-foil" aria-hidden="true">CHARACTER ATLAS</span>
          )}
        </div>
        {stamp && (
          <span className="doc-issue-stamp" aria-hidden="true" onAnimationEnd={onStamped}>
            <b>签发</b>
            <small>ISSUED</small>
          </span>
        )}
        <div className="document-baseline" aria-hidden="true">
          <span>CHARACTER ATLAS · FICTIONAL</span>
          <span>{info.en}</span>
        </div>
        <OpticalLayers mask="none" />
      </article>
    );
  }
  return (
    <article
      className={`document-face document-${doc.type} doc-style-${style}${primary ? " is-primary" : ""}${knockout ? " doc-ko" : ""}`}
      aria-label={`${title}预览${primary ? "（主证件）" : ""}`}
    >
      {knockout && <KnockoutLayers style={docStyle} word={doc.fields.holder || title} />}
      <span className="doc-pattern" aria-hidden="true" />
      <span className="doc-micro" aria-hidden="true">{microtext.repeat(6)}</span>
      <header className="document-masthead">
        <AtlasMark kind={style} />
        <div>
          <small>{info.en}</small>
          <h2>{title}</h2>
        </div>
        {primary ? <span className="doc-primary">主证件</span> : <span className="document-edition" aria-hidden="true">{template.en.slice(0, 3)}</span>}
      </header>
      {style === "east-asia-residence" && (
        <div className="doc-status-band">
          <span>居留证件 · RESIDENCE</span>
          <strong>{doc.fields.number || "尚未填写"}</strong>
        </div>
      )}
      <div className="document-body">
        <div className="doc-photo-frame">
          <Portrait
            image={doc.portrait}
            className="document-photo"
            onClick={trigger === "portrait" ? onReveal : undefined}
            label="切换身份档案"
          />
          <span className="doc-holo" aria-hidden="true" />
          {(style === "na-driver" || style === "eu-polycarbonate" || style === "jp-driver") && (
            <span className="signature-script doc-photo-sign">{documentSignature(doc)}</span>
          )}
        </div>
        <div className="document-holder">
          {style === "eu-polycarbonate" || style === "nordic-id" ? (
            <>
              <small>姓 / SURNAME · 名 / GIVEN NAMES</small>
              {trigger === "name" ? (
                <button className="text-button" onClick={onReveal}>
                  {typed("holder", [doc.fields.surname, doc.fields.givenNames].filter(Boolean).join(" ") || doc.fields.holder || "姓名未填写", hidden)}
                </button>
              ) : (
                <h3>
                  {typed(
                    "holder",
                    [doc.fields.surname, doc.fields.givenNames].filter(Boolean).join(" ") || doc.fields.holder || "姓名未填写",
                    hidden,
                  )}
                </h3>
              )}
            </>
          ) : (
            <>
              <small>姓名 / NAME</small>
              {trigger === "name" ? (
                <button className="text-button" onClick={onReveal}>
                  {typed("holder", doc.fields.holder || "姓名未填写", hidden)}
                </button>
              ) : (
                <h3>{typed("holder", doc.fields.holder || "姓名未填写", hidden)}</h3>
              )}
            </>
          )}
          <div className={`document-fields${style === "na-driver" || style === "jp-driver" ? " is-abbr-grid" : ""}`}>
            {fields.map((key) => (
              <Field
                key={key}
                doc={doc}
                field={key}
                hidden={hidden}
                clinical={clinical}
                abbr={style === "na-driver" ? naAbbr[key] : undefined}
              />
            ))}
          </div>
        </div>
      </div>
      {doc.fields.notes?.trim() && (
        <p className="document-notes">
          <span>备注</span>
          {typed("notes", doc.fields.notes, clinical)}
        </p>
      )}
      <footer className="document-footer">
        <div>
          <small>{template.numberLabel}</small>
          <strong>{doc.fields.number ? typed("number", doc.fields.number, hidden) : "尚未填写"}</strong>
        </div>
        {(style === "na-driver" || style === "jp-driver" || style === "east-asia-resident") && (
          <Barcode text={`${doc.id}${doc.fields.number ?? ""}`} />
        )}
        {trigger === "emblem" ? (
          <button className="document-seal" aria-label="切换身份档案" onClick={onReveal}>
            <Fingerprint size={32} strokeWidth={1} />
          </button>
        ) : (
          <span className="document-seal" aria-hidden="true">
            <Icon size={30} strokeWidth={1} />
          </span>
        )}
      </footer>
      {showTd3 && (
        <div className="doc-mrz" aria-label="机读码（虚构）">
          {mrzLines(doc).map((line, i) => (
            <code key={i}>{line}</code>
          ))}
        </div>
      )}
      {stamp && (
        <span className="doc-issue-stamp" aria-hidden="true" onAnimationEnd={onStamped}>
          <b>签发</b>
          <small>ISSUED</small>
        </span>
      )}
      <div className="document-baseline" aria-hidden="true">
        <span>CHARACTER ATLAS · FICTIONAL</span>
        <span>{info.en}</span>
      </div>
      {showGhost && (
        <span className="doc-ghost" aria-hidden="true">
          <Portrait image={doc.portrait} className="doc-ghost-photo" />
        </span>
      )}
      {(style === "vintage-passport" || style === "nansen") && (
        <span className="doc-revenue-stamp" aria-hidden="true">印花</span>
      )}
      <OpticalLayers mask={documentPortraitMask(doc, { cover: booklet })} />
    </article>
  );
}

export function StyledDocumentFaceBack({ document: doc }: { document: CharacterDocument }) {
  const style = resolveDocumentStyle(doc.style, doc.type)!;
  const info = documentStyles[style];
  const template = documentTemplates[doc.type];
  const extra = filledDocumentFields(doc).filter((key) => key !== "holder" && key !== "number");
  const td1 = info.mrz === "td1" ? mrzTd1Lines(doc) : null;
  return (
    <article
      className={`document-face document-back document-${doc.type} doc-style-${style}`}
      aria-label={`${doc.title || template.name}背面`}
    >
      <span className="doc-back-stripe" aria-hidden="true" />
      <span className="doc-back-chip" aria-hidden="true" />
      {style === "east-asia-resident" && <span className="doc-back-qr" aria-hidden="true" />}
      <header className="document-masthead">
        <AtlasMark kind={style} />
        <div>
          <small>{info.en}</small>
          <h2>{doc.title || template.name} · 背面</h2>
        </div>
      </header>
      <div className="doc-back-number">
        <small>{template.numberLabel}</small>
        <strong>{doc.fields.number || "尚未填写"}</strong>
        {doc.fields.serialNumber?.trim() && <em>流水号 {doc.fields.serialNumber}</em>}
        <Barcode text={`${doc.id}${doc.fields.number ?? ""}`} />
      </div>
      <dl className="doc-back-fields">
        {doc.fields.holder?.trim() && (
          <div>
            <dt>姓名</dt>
            <dd>{doc.fields.holder}</dd>
          </div>
        )}
        {doc.fields.address?.trim() && (
          <div>
            <dt>住址</dt>
            <dd>{doc.fields.address}</dd>
          </div>
        )}
        {extra
          .filter((key) => key !== "address")
          .map((key) => (
            <div key={key}>
              <dt>{documentLabel(doc.type, key)}</dt>
              <dd>{doc.fields[key]}</dd>
            </div>
          ))}
      </dl>
      <div className="doc-back-sign">
        <small>持证人签章</small>
        <div className="signature-strip">
          <span className="signature-script">{documentSignature(doc)}</span>
          <span>{doc.fields.number || ""}</span>
        </div>
      </div>
      <span className="doc-back-stamp" aria-hidden="true">{doc.fields.issuer?.trim() || "虚构"}</span>
      <div className={`doc-back-mrz${td1 ? " is-td1" : ""}`} aria-label={td1 ? "机读码（虚构）" : undefined} aria-hidden={td1 ? undefined : true}>
        {(td1 ?? decorativeMachineLines(doc.fields.holder ?? "", doc.fields.number ?? "")).map((line) => (
          <code key={line}>{line}</code>
        ))}
      </div>
      <p className="doc-back-note">芯片与磁条为装饰图案，不代表真实签发信息。</p>
      <OpticalLayers mask="none" />
    </article>
  );
}

export function StyledBookletPageView({
  document: doc,
  page,
}: {
  document: CharacterDocument;
  page: BookletPage;
}) {
  const style = resolveDocumentStyle(doc.style, doc.type)!;
  const info = documentStyles[style];
  const template = documentTemplates[doc.type];
  return (
    <article
      className={`document-face document-booklet-page document-${doc.type} doc-style-${style}`}
      aria-label={`${doc.title || template.name} · ${page.title}`}
    >
      <span className="doc-pattern" aria-hidden="true" />
      <header className="document-masthead">
        <AtlasMark kind={style} />
        <div>
          <small>{info.en}</small>
          <h2>
            {doc.title || template.name} · {page.title}
          </h2>
        </div>
      </header>
      <div className={`doc-booklet-body${page.photo ? "" : " no-photo"}`}>
        {page.photo && (
          <div className="doc-photo-frame">
            <Portrait image={doc.portrait} className="document-photo" />
            {(style === "vintage-passport" || style === "nansen") && (
              <span className="doc-photo-corners" aria-hidden="true" />
            )}
          </div>
        )}
        <dl className="doc-booklet-rows">
          {page.rows.map((row) => (
            <div key={row.label}>
              <dt>{row.label}</dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>
      </div>
      {page.photo && (
        <div className="doc-page-sign">
          <small>签名 / SIGNATURE</small>
          <div className="signature-strip">
            <span className="signature-script">{documentSignature(doc)}</span>
          </div>
        </div>
      )}
      {page.mrz && (
        <div className="doc-mrz" aria-label="机读码（虚构）">
          {mrzLines(doc).map((line, i) => (
            <code key={i}>{line}</code>
          ))}
        </div>
      )}
      {(style === "vintage-passport" || style === "nansen") && (
        <span className="doc-ink-stamp" aria-hidden="true">签证机关 · 虚构</span>
      )}
      <div className="document-baseline" aria-hidden="true">
        <span>CHARACTER ATLAS · FICTIONAL</span>
        <span>{info.en}</span>
      </div>
      <OpticalLayers mask={page.photo ? documentPortraitMask(doc) : "none"} />
    </article>
  );
}
