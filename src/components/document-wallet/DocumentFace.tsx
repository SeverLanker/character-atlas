import {
  type BookletPage,
} from "../../document-motion";
import {
  decorativeMachineLines,
  documentPortraitMask,
  useDocumentOptical,
} from "../../document-optical";
import { isBooklet } from "../../document-motion";
import {
  documentStyleClass,
  resolveDocumentStyle,
} from "../../document-styles";
import {
  StyledBookletPageView,
  StyledDocumentFace,
  StyledDocumentFaceBack,
} from "./DocumentStyledFace";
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
  documentExtendedFields,
  documentFieldLabels,
  documentLabel,
  documentSignature,
  documentTemplates,
  barcodeBars,
  mrzLines,
  type CharacterDocument,
  type DocumentField,
  type DocumentType,
} from "../../documents";
import { Portrait } from "../Portrait";
import { KnockoutLayers } from "../KnockoutLayers";
import { OpticalLayers } from "../OpticalLayers";
import { useDocStyle } from "../../doc-style";

export const icons = {
  identity: IdCard,
  driver: CarFront,
  passport: BookOpen,
  student: GraduationCap,
  work: ContactRound,
  police: Shield,
  other: BadgeCheck,
};

/** Short design notes per type; each face has its own layout, palette and security motifs (all fictional). */
const editions: Record<DocumentType, string> = { identity: "ID", driver: "DL", passport: "P", student: "ST", work: "STAFF", police: "WC", other: "DOC" };
const microtext = "CHARACTER ATLAS · FICTIONAL DOCUMENT · 叙册 · ";

function Barcode({ text }: { text: string }) {
  const bars = barcodeBars(text);
  let x = 0;
  const rects = bars.map((width, i) => { const rect = i % 2 === 0 ? <rect key={i} x={x} y={0} width={width} height={20} /> : null; x += width; return rect; });
  return <svg className="doc-barcode" viewBox={`0 0 ${x} 20`} preserveAspectRatio="none" aria-hidden="true" focusable="false">{rects}</svg>;
}

export function DocumentFace({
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
  /** Showing the secret identity: archive text types in on first display. */
  hidden?: boolean;
  /** Just issued: play the stamp once. */
  stamp?: boolean;
  onStamped?: () => void;
  /** Render the crisp physical card face without the knockout video banner (used on desk miniatures & classic pickup). */
  disableKnockout?: boolean;
}) {
  const docStyle = useDocStyle();
  const optical = useDocumentOptical();
  if (resolveDocumentStyle(doc.style, doc.type)) {
    return (
      <StyledDocumentFace
        document={doc}
        secret={secret}
        onReveal={onReveal}
        primary={primary}
        hidden={hidden}
        stamp={stamp}
        onStamped={onStamped}
        disableKnockout={disableKnockout}
      />
    );
  }
  const template = documentTemplates[doc.type],
    Icon = icons[doc.type];
  const fields = (
    [...template.fields, ...documentExtendedFields[doc.type]] as DocumentField[]
  ).filter(
    (key) => key !== "holder" && key !== "number" && doc.fields[key]?.trim(),
  );
  const booklet = isBooklet(doc);
  const trigger = secret?.enabled ? secret.trigger : undefined;
  const title = doc.title || template.name;
  const clinical = hidden && secret?.theme === "clinical";
  const knockout = !disableKnockout && docStyle !== "classic" && !booklet;
  const showGhost = optical.finish === "upgraded" && !knockout && (doc.type === "identity" || doc.type === "driver") && Boolean(doc.portrait);
  const showLanyard = optical.finish === "upgraded" && (doc.type === "student" || doc.type === "work");
  const typedText = (key: string, text: string, on: boolean) =>
    on ? <TypeReveal id={`${doc.id}:${key}:${hidden ? "s" : "p"}`} text={text} /> : text;
  return (
    <article
      className={`document-face document-${doc.type}${documentStyleClass(resolveDocumentStyle(doc.style, doc.type))}${primary ? " is-primary" : ""}${knockout ? " doc-ko" : ""}`}
      aria-label={`${title}预览${primary ? "（主证件）" : ""}`}
    >
      {knockout && <KnockoutLayers style={docStyle} word={doc.fields.holder || title} />}
      <span className="doc-pattern" aria-hidden="true" />
      <span className="doc-micro" aria-hidden="true">{microtext.repeat(6)}</span>
      {showLanyard && <span className="doc-lanyard" aria-hidden="true" />}
      {booklet && <span className="doc-spine" aria-hidden="true"><span>{doc.type === "passport" ? "PASSPORT · 护照" : "WARRANT CARD"}</span></span>}
      <header className="document-masthead">
        <Icon size={27} strokeWidth={1.4} aria-hidden="true" />
        <div>
          <small>{template.en}</small>
          <h2>{title}</h2>
        </div>
        {primary ? <span className="doc-primary">主证件</span> : <span className="document-edition" aria-hidden="true">{editions[doc.type]}</span>}
      </header>
      <div className="document-body">
        <div className="doc-photo-frame">
          <Portrait
            image={doc.portrait}
            className="document-photo"
            onClick={trigger === "portrait" ? onReveal : undefined}
            label="切换身份档案"
          />
          {(doc.type === "identity" || doc.type === "driver" || doc.type === "passport") && <span className="doc-holo" aria-hidden="true" />}
        </div>
        <div className="document-holder">
          <small>姓名 / NAME</small>
          {trigger === "name" ? (
            <button className="text-button" onClick={onReveal}>
              {typedText("holder", doc.fields.holder || "姓名未填写", hidden)}
            </button>
          ) : (
            <h3>{typedText("holder", doc.fields.holder || "姓名未填写", hidden)}</h3>
          )}
          <div className="document-fields">
            {fields.map((key) => (
              <div
                key={key}
                className={
                  ["address", "issuer", "organization", "school", "birthplace"].includes(key)
                    ? "document-wide"
                    : key === "vehicleClass" ? "doc-class" : undefined
                }
              >
                <span>{documentLabel(doc.type, key)}</span>
                <b>{typedText(key, doc.fields[key] ?? "", clinical)}</b>
              </div>
            ))}
          </div>
        </div>
      </div>
      {doc.fields.notes?.trim() && (
        <p className="document-notes">
          <span>备注</span>
          {typedText("notes", doc.fields.notes, clinical)}
        </p>
      )}
      <footer className="document-footer">
        <div>
          <small>{template.numberLabel}</small>
          <strong>{doc.fields.number ? typedText("number", doc.fields.number, hidden || doc.type === "police") : "尚未填写"}</strong>
        </div>
        {(doc.type === "student" || doc.type === "work" || doc.type === "driver") && <Barcode text={`${doc.id}${doc.fields.number ?? ""}`} />}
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
      {doc.type === "passport" && (
        <div className="doc-mrz" aria-label="机读码（虚构）">
          {mrzLines(doc).map((line, i) => <code key={i}>{line}</code>)}
        </div>
      )}
      {stamp && (
        <span className="doc-issue-stamp" aria-hidden="true" onAnimationEnd={onStamped}>
          <b>{doc.type === "police" || doc.type === "work" ? "核发" : "签发"}</b>
          <small>ISSUED</small>
        </span>
      )}
      <div className="document-baseline" aria-hidden="true">
        <span>CHARACTER ATLAS · FICTIONAL</span>
        <span>{template.en}</span>
      </div>
      {showGhost && (
        <span className="doc-ghost" aria-hidden="true">
          <Portrait image={doc.portrait} className="doc-ghost-photo" />
        </span>
      )}
      <OpticalLayers mask={documentPortraitMask(doc, { cover: booklet })} />
    </article>
  );
}

/**
 * Card back, shown by the 180° flip in the focus view. Content is only real
 * document fields (holder, number, the template's other filled fields) plus
 * the type emblem; the chip and magnetic stripe are CSS decorations, marked
 * as such — no issuing authority, expiry or other invented data.
 */
export function DocumentFaceBack({
  document: doc,
}: {
  document: CharacterDocument;
}) {
  if (resolveDocumentStyle(doc.style, doc.type)) {
    return <StyledDocumentFaceBack document={doc} />;
  }
  const template = documentTemplates[doc.type];
  const Icon = icons[doc.type];
  const extra = (
    [...template.fields, ...documentExtendedFields[doc.type]] as DocumentField[]
  ).filter(
    (key) =>
      key !== "holder" && key !== "number" && doc.fields[key]?.trim(),
  );
  return (
    <article
      className={`document-face document-back document-${doc.type}`}
      aria-label={`${doc.title || template.name}背面`}
    >
      <span className="doc-back-stripe" aria-hidden="true" />
      <span className="doc-back-chip" aria-hidden="true" />
      <header className="document-masthead">
        <Icon size={27} strokeWidth={1.4} aria-hidden="true" />
        <div>
          <small>{template.en}</small>
          <h2>{doc.title || template.name} · 背面</h2>
        </div>
      </header>
      <div className="doc-back-number">
        <small>{template.numberLabel}</small>
        <strong>{doc.fields.number || "尚未填写"}</strong>
        <Barcode text={`${doc.id}${doc.fields.number ?? ""}`} />
      </div>
      <dl className="doc-back-fields">
        {doc.fields.holder?.trim() && (
          <div>
            <dt>姓名</dt>
            <dd>{doc.fields.holder}</dd>
          </div>
        )}
        {extra.map((key) => (
          <div key={key}>
            <dt>{documentFieldLabels[key]}</dt>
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
      <div className="doc-back-mrz" aria-hidden="true">
        {decorativeMachineLines(doc.fields.holder ?? "", doc.fields.number ?? "").map((line) => (
          <code key={line}>{line}</code>
        ))}
      </div>
      <p className="doc-back-note">芯片与磁条为装饰图案，不代表真实签发信息。</p>
      <OpticalLayers mask="none" />
    </article>
  );
}

/**
 * One inner page of an opened booklet (passport / police). Rows come straight
 * from bookletPages(): real filled fields only, no invented content.
 */
export function BookletPageView({
  document: doc,
  page,
}: {
  document: CharacterDocument;
  page: BookletPage;
}) {
  if (resolveDocumentStyle(doc.style, doc.type)) {
    return <StyledBookletPageView document={doc} page={page} />;
  }
  const template = documentTemplates[doc.type];
  const Icon = icons[doc.type];
  return (
    <article
      className={`document-face document-booklet-page document-${doc.type}`}
      aria-label={`${doc.title || template.name} · ${page.title}`}
    >
      <span className="doc-pattern" aria-hidden="true" />
      <header className="document-masthead">
        <Icon size={27} strokeWidth={1.4} aria-hidden="true" />
        <div>
          <small>{template.en}</small>
          <h2>
            {doc.title || template.name} · {page.title}
          </h2>
        </div>
      </header>
      <div className={`doc-booklet-body${page.photo ? "" : " no-photo"}`}>
        {page.photo && (
          <div className="doc-photo-frame">
            <Portrait image={doc.portrait} className="document-photo" />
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
      {page.mrz && (
        <div className="doc-mrz" aria-label="机读码（虚构）">
          {mrzLines(doc).map((line, i) => (
            <code key={i}>{line}</code>
          ))}
        </div>
      )}
      <div className="document-baseline" aria-hidden="true">
        <span>CHARACTER ATLAS · FICTIONAL</span>
        <span>{template.en}</span>
      </div>
      <OpticalLayers mask={page.photo ? documentPortraitMask(doc) : "none"} />
    </article>
  );
}
