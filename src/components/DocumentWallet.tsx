import { useEffect, useRef, useState, type CSSProperties } from "react";
import { reducedMotion } from "../motion";
import {
  bookletPages,
  canEnterFocus,
  isBookletType,
  isFocusGuardTarget,
  type BookletPage,
} from "../document-motion";
import {
  decorativeMachineLines,
  materialTag,
  portraitMask,
  stageGlow,
  useDocumentOptical,
} from "../document-optical";
import { useCardTilt } from "../use-card-tilt";
import { TypeReveal } from "./TypeReveal";
import {
  BadgeCheck,
  BookOpen,
  CarFront,
  ContactRound,
  Copy,
  Fingerprint,
  FlipHorizontal2,
  GraduationCap,
  IdCard,
  Maximize2,
  PencilLine,
  Plus,
  RotateCcw,
  Shield,
  Trash2,
  Undo2,
  Redo2,
  X,
} from "lucide-react";
import type { Profile, Secret } from "../model";
import {
  createDocument,
  documentFieldLabels,
  documentLabel,
  documentTemplates,
  barcodeBars,
  MAX_DOCUMENTS,
  MAX_FIELD,
  MAX_TITLE,
  mrzLines,
  orderDocuments,
  primaryDocument,
  type CharacterDocument,
  type DocumentField,
  type DocumentType,
} from "../documents";
import { ImageInput } from "./ImageInput";
import { Portrait } from "./Portrait";
import { KnockoutLayers } from "./KnockoutLayers";
import { OpticalControls } from "./OpticalControls";
import { OpticalLayers } from "./OpticalLayers";
import { useDocStyle } from "../doc-style";

const icons = {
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
  const template = documentTemplates[doc.type],
    Icon = icons[doc.type];
  const fields = (template.fields as readonly DocumentField[]).filter(
    (key) => key !== "holder" && key !== "number" && doc.fields[key]?.trim(),
  );
  const trigger = secret?.enabled ? secret.trigger : undefined;
  const title = doc.title || template.name;
  const clinical = hidden && secret?.theme === "clinical";
  const docStyle = useDocStyle();
  const optical = useDocumentOptical();
  const knockout = !disableKnockout && docStyle !== "classic" && doc.type !== "passport" && doc.type !== "police";
  const showGhost = optical.finish === "upgraded" && !knockout && (doc.type === "identity" || doc.type === "driver") && Boolean(doc.portrait);
  const showLanyard = optical.finish === "upgraded" && (doc.type === "student" || doc.type === "work");
  const typedText = (key: string, text: string, on: boolean) =>
    on ? <TypeReveal id={`${doc.id}:${key}:${hidden ? "s" : "p"}`} text={text} /> : text;
  return (
    <article
      className={`document-face document-${doc.type}${primary ? " is-primary" : ""}${knockout ? " doc-ko" : ""}`}
      aria-label={`${title}预览${primary ? "（主证件）" : ""}`}
    >
      {knockout && <KnockoutLayers style={docStyle} word={doc.fields.holder || title} />}
      <span className="doc-pattern" aria-hidden="true" />
      <span className="doc-micro" aria-hidden="true">{microtext.repeat(6)}</span>
      {showLanyard && <span className="doc-lanyard" aria-hidden="true" />}
      {(doc.type === "passport" || doc.type === "police") && <span className="doc-spine" aria-hidden="true"><span>{doc.type === "passport" ? "PASSPORT · 护照" : "WARRANT CARD"}</span></span>}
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
      <OpticalLayers mask={portraitMask(doc.type, { cover: doc.type === "passport" || doc.type === "police" })} />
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
  const template = documentTemplates[doc.type];
  const Icon = icons[doc.type];
  const extra = (template.fields as readonly DocumentField[]).filter(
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
          <span className="signature-script">{doc.fields.holder?.trim() || "未署名"}</span>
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
      <OpticalLayers mask={page.photo ? portraitMask(doc.type) : "none"} />
    </article>
  );
}

interface Props {
  profile: Profile;
  secret: Secret;
  hidden: boolean;
  context: string;
  onChange: (
    update: (docs: CharacterDocument[]) => CharacterDocument[],
    checkpoint?: boolean,
  ) => void;
  onInherit: () => void;
  onReveal: () => void;
  onUpload: (file: File) => Promise<string>;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  /** Documents to show: saved ones, the legacy preview, or the secret view of inherited public ones. */
  documents: CharacterDocument[];
  /** True while a secret identity shows the public documents under its own name and number. */
  inherited: boolean;
  /** Select this document first (search hits). */
  initialId?: string;
  /** Just switched between public and secret identity. */
  glitch?: boolean;
}
export function DocumentWallet({
  profile,
  secret,
  hidden,
  context,
  onChange,
  onInherit,
  onReveal,
  onUpload,
  undo,
  redo,
  canUndo,
  canRedo,
  documents,
  inherited,
  initialId,
  glitch = false,
}: Props) {
  const docs = orderDocuments(documents), primary = primaryDocument(documents);
  const [selectedId, setSelectedId] = useState(initialId && docs.some(doc => doc.id === initialId) ? initialId : primary?.id ?? "");
  const [adding, setAdding] = useState(false);
  const [stampId, setStampId] = useState<string | null>(null);
  // Fallback when animationend never fires (e.g. hidden tab): drop the stamp anyway.
  useEffect(() => { if (!stampId) return; const t = setTimeout(() => setStampId(null), 2400); return () => clearTimeout(t); }, [stampId]);
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState<
    { kind: "delete"; id: string; title: string } | { kind: "inherit" } | null
  >(null);
  /** Focus view: the current card alone, enlarged, over a dim backdrop. Local UI state only; App is untouched. */
  const [focused, setFocused] = useState(false);
  /** Card back showing (180° flip inside the focus view). Independent of the secret switch. */
  const [flipped, setFlipped] = useState(false);
  /** Booklet open (passport / police): the cover swings around the left spine. */
  const [bookletOpen, setBookletOpen] = useState(false);
  /** Current inner page of an opened booklet. */
  const [bookletPage, setBookletPage] = useState(0);
  const closeFocusRef = useRef<HTMLButtonElement>(null);
  const focusEntryRef = useRef<HTMLButtonElement>(null);
  const wasFocused = useRef(false);
  const optical = useDocumentOptical();
  const { walletRef, focusRef, pointerMove, pointerLeave } = useCardTilt(optical);
  useEffect(() => {
    if (focused) closeFocusRef.current?.focus();
    else if (wasFocused.current) focusEntryRef.current?.focus();
    wasFocused.current = focused;
  }, [focused]);
  function enterFocus() {
    if (!selected || !canEnterFocus(confirm !== null)) return;
    setEditing(false);
    setAdding(false);
    setFlipped(false);
    setBookletOpen(false);
    setBookletPage(0);
    setFocused(true);
  }
  function exitFocus() {
    setFocused(false);
    setFlipped(false);
    setBookletOpen(false);
    setBookletPage(0);
  }
  function toggleBooklet() {
    if (bookletOpen) {
      setBookletOpen(false);
      setBookletPage(0);
    } else {
      setBookletOpen(true);
    }
  }
  const selected = docs.find((doc) => doc.id === selectedId) ?? docs[0];
  /** Booklet types open around a spine; the rest keep the 180° flip. */
  const booklet = selected ? isBookletType(selected.type) : false;
  const pages = selected ? bookletPages(selected) : [];
  const bookletPageIndex = Math.min(bookletPage, Math.max(pages.length - 1, 0));
  function add(type: DocumentType) {
    const doc = createDocument(type, profile);
    onChange(
      (current) =>
        current.length < MAX_DOCUMENTS ? [...current, doc] : current,
      true,
    );
    setSelectedId(doc.id);
    if (!reducedMotion()) setStampId(doc.id);
    setEditing(true);
    setAdding(false);
    setConfirm(null);
  }
  function patch(patch: Partial<CharacterDocument>) {
    if (!selected) return;
    onChange((current) =>
      current.map((doc) =>
        doc.id === selected.id ? { ...doc, ...patch } : doc,
      ),
    );
  }
  function field(key: DocumentField, value: string) {
    if (!selected) return;
    onChange((current) =>
      current.map((doc) =>
        doc.id === selected.id
          ? { ...doc, fields: { ...doc.fields, [key]: value } }
          : doc,
      ),
    );
  }
  return (
    <div className={`document-wallet ${hidden ? `wallet-secret secret-theme-${secret.theme}` : ""}${glitch ? " identity-glitch" : ""}`}>
      {/* In focus view the whole picker is inert + hidden: only the card, the flip/close tools and the hint remain. */}
      <div className="wallet-main" inert={focused} aria-hidden={focused || undefined}>
      <div className="wallet-context">
        <span>{context}</span>
        <b>{hidden ? "秘密证件" : "公开证件"}</b>
        <span>{docs.length} 张</span>
      </div>
      <OpticalControls />
      <div className="wallet-tools">
        <button
          className="button primary"
          disabled={docs.length >= MAX_DOCUMENTS}
          onClick={() => setAdding(!adding)}
          aria-expanded={adding}
        >
          <Plus size={15} />
          添加证件
        </button>
        <div>
          <button
            className="icon-button"
            aria-label="撤销修改"
            onClick={undo}
            disabled={!canUndo}
          >
            <Undo2 size={16} />
          </button>
          <button
            className="icon-button"
            aria-label="重做修改"
            onClick={redo}
            disabled={!canRedo}
          >
            <Redo2 size={16} />
          </button>
        </div>
        {/* Only offered once the secret side is already open, so it never reveals that one exists. */}
        {hidden && (
          <button className="button small" onClick={onReveal}>
            返回公开身份
          </button>
        )}
      </div>
      {adding && (
        <div className="document-type-picker" aria-label="选择证件类型">
          {(Object.keys(documentTemplates) as DocumentType[]).map((type) => {
            const Icon = icons[type];
            return (
              <button key={type} onClick={() => add(type)}>
                <Icon size={22} strokeWidth={1.4} />
                <span>{documentTemplates[type].name}</span>
                <small>{documentTemplates[type].en}</small>
              </button>
            );
          })}
        </div>
      )}
      {hidden && (
        <p className="wallet-hint">
          {inherited
            ? "沿用公开证件：姓名、身份号码与照片按秘密档案显示。修改任意内容后，将另存为独立的秘密证件组。"
            : "此组证件仅用于当前剧情版本的秘密身份。"}
          {!inherited && (
            <button
              className="text-button"
              onClick={() => setConfirm({ kind: "inherit" })}
            >
              <RotateCcw size={13} />
              恢复沿用公开证件
            </button>
          )}
        </p>
      )}
      {profile.documents === undefined && (
        <p className="wallet-hint">
          这张身份证由当前档案生成；编辑或添加后，证件资料独立保存。
        </p>
      )}
      {confirm && (
        <div className="wallet-confirm" role="alert">
          <p>
            {confirm.kind === "delete"
              ? `移除「${confirm.title || "这张证件"}」？可通过撤销恢复。`
              : "用公开证件替换当前秘密证件组？可通过撤销恢复。"}
          </p>
          <button
            className="button"
            onClick={() => {
              if (confirm.kind === "delete")
                onChange(
                  (current) => current.filter((doc) => doc.id !== confirm.id),
                  true,
                );
              else if (confirm.kind === "inherit") onInherit();
              setConfirm(null);
              setEditing(false);
            }}
          >
            确认{confirm.kind === "delete" ? "移除" : "恢复沿用"}
          </button>
          <button className="button" onClick={() => setConfirm(null)}>
            取消
          </button>
        </div>
      )}
      {selected ? (
        <div className="wallet-layout">
          <nav className="document-list" aria-label="角色证件列表">
            {docs.map((doc, i) => {
              const Icon = icons[doc.type];
              return (
                <button
                  key={doc.id}
                  className={doc === primary ? "is-primary" : undefined}
                  aria-pressed={doc.id === selected.id}
                  onClick={() => {
                    setSelectedId(doc.id);
                    setEditing(false);
                    setConfirm(null);
                  }}
                >
                  <Icon size={20} />
                  <span>
                    <strong>
                      {doc.title || documentTemplates[doc.type].name}
                    </strong>
                    <small>
                      {documentTemplates[doc.type].name} ·{" "}
                      {doc.fields.number || "未填写编号"}
                    </small>
                  </span>
                  {doc === primary ? <em>主证件</em> : <i>{String(i + 1).padStart(2, "0")}</i>}
                </button>
              );
            })}
          </nav>
          <section className="wallet-content">
            <div
              ref={walletRef}
              className={`wallet-stage wallet-stage-${selected.type}`}
              style={{ "--stage-glow": stageGlow[selected.type] } as CSSProperties}
              onPointerMove={pointerMove}
              onPointerLeave={pointerLeave}
            >
              <span className="wallet-stage-badge">{materialTag[selected.type]}</span>
              <div
                className={`wallet-stack${docs.length > 1 ? " has-stack" : ""}${selected === primary ? " shows-primary" : ""}`}
                data-behind={Math.min(docs.length - 1, 2)}
                onClick={(e) => {
                  // Blank face area enters focus; buttons/links/inputs and the
                  // secret triggers (all <button>s) are guarded by isFocusGuardTarget.
                  if (!isFocusGuardTarget(e.target)) enterFocus();
                }}
              >
                <DocumentFace
                  document={selected}
                  secret={secret}
                  onReveal={onReveal}
                  primary={selected === primary}
                  hidden={hidden}
                  stamp={stampId === selected.id}
                  onStamped={() => setStampId(null)}
                />
              </div>
              <span className="wallet-stage-caption">移动鼠标查看全息与倒角 · 点击证件进入聚焦</span>
            </div>
            <div className="document-actions">
              <button
                className="button"
                onClick={enterFocus}
                ref={focusEntryRef}
                disabled={confirm !== null}
              >
                <Maximize2 size={14} />
                聚焦查看
              </button>
              <button
                className="button"
                aria-expanded={editing}
                onClick={() => setEditing(!editing)}
              >
                <PencilLine size={14} />
                {editing ? "完成编辑" : "编辑证件"}
              </button>
              <button
                className="button"
                disabled={docs.length >= MAX_DOCUMENTS}
                onClick={() => {
                  const copy = {
                    ...structuredClone(selected),
                    id: crypto.randomUUID(),
                    title:
                      (selected.title.slice(0, 115) ||
                        documentTemplates[selected.type].name) + " · 副本",
                  };
                  onChange(
                    (current) =>
                      current.length < MAX_DOCUMENTS
                        ? [...current, copy]
                        : current,
                    true,
                  );
                  setSelectedId(copy.id);
                  setEditing(true);
                  setConfirm(null);
                }}
              >
                <Copy size={14} />
                复制证件
              </button>
              <button
                className="button danger-text"
                onClick={() =>
                  setConfirm({
                    kind: "delete",
                    id: selected.id,
                    title: selected.title,
                  })
                }
              >
                <Trash2 size={14} />
                移除证件
              </button>
            </div>
            {editing && (
              <div
                className="document-editor"
                role="region"
                aria-label="编辑证件资料"
              >
                {inherited && <p className="wallet-hint wallet-inherit-note" role="note">
                  正在沿用公开证件。下面显示的是秘密身份下的样子；保存任何修改都会把整组复制为秘密证件组，公开证件不受影响。
                </p>}
                <p className="wallet-hint">
                  修改自动保存。证件上的姓名、编号与照片独立于角色档案；可填写伪装身份。同类证件也可添加多张。
                </p>
                <div className="document-editor-grid">
                  <label className="field">
                    <span>证件名称</span>
                    <input
                      maxLength={MAX_TITLE}
                      value={selected.title}
                      onChange={(e) => patch({ title: e.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span>证件类型</span>
                    <select
                      value={selected.type}
                      onChange={(e) => {
                        const type = e.target.value as DocumentType;
                        patch({
                          type,
                          title:
                            selected.title ===
                            documentTemplates[selected.type].name
                              ? documentTemplates[type].name
                              : selected.title,
                        });
                      }}
                    >
                      {(Object.keys(documentTemplates) as DocumentType[]).map(
                        (type) => (
                          <option key={type} value={type}>
                            {documentTemplates[type].name}
                          </option>
                        ),
                      )}
                    </select>
                  </label>
                </div>
                <div className="document-image-editor">
                  <h3>证件照片</h3>
                  <ImageInput
                    key={selected.id}
                    value={selected.portrait}
                    onChange={(portrait) => {
                      const id = selected.id;
                      onChange((current) =>
                        current.map((doc) =>
                          doc.id === id ? { ...doc, portrait } : doc,
                        ),
                      );
                    }}
                    onUpload={onUpload}
                  />
                </div>
                <div className="document-editor-grid">
                  {[
                    ...documentTemplates[selected.type].fields,
                    "notes" as const,
                  ].map((key) => (
                    <label
                      className={
                        "field " +
                        (key === "notes" || key === "address"
                          ? "document-wide"
                          : "")
                      }
                      key={key}
                    >
                      <span>{documentLabel(selected.type, key)}</span>
                      {key === "notes" || key === "address" ? (
                        <textarea
                          maxLength={MAX_FIELD}
                          rows={3}
                          value={selected.fields[key] ?? ""}
                          onChange={(e) => field(key, e.target.value)}
                        />
                      ) : (
                        <input
                          maxLength={MAX_FIELD}
                          value={selected.fields[key] ?? ""}
                          onChange={(e) => field(key, e.target.value)}
                          placeholder={
                            key === "expires"
                              ? "日期、长期或剧情时间"
                              : undefined
                          }
                        />
                      )}
                    </label>
                  ))}
                </div>
                <p className="wallet-hint">
                  {documentFieldLabels.issued}
                  与有效期支持任意世界观的日期。更换类型会保留已有字段，切回原类型可继续编辑。
                </p>
              </div>
            )}
          </section>
        </div>
      ) : (
        <div className="wallet-empty">
          <IdCard size={42} strokeWidth={1} />
          <h3>还没有证件</h3>
          <p>为这个身份添加第一张证件。{hidden && " 也可以用上方「返回公开身份」回到公开证件。"}</p>
          <button className="button" onClick={() => setAdding(true)}>
            <Plus size={15} />
            选择证件类型
          </button>
        </div>
      )}
      </div>
      {focused && selected && (
        <div
          className="wallet-focus"
          role="dialog"
          aria-label="聚焦查看证件"
          aria-modal="true"
          tabIndex={-1}
          style={{ "--stage-glow": stageGlow[selected.type] } as CSSProperties}
          onKeyDown={(e) => {
            // Esc exits focus only; stopPropagation keeps Modal from closing the whole wallet.
            if (e.key === "Escape") {
              e.stopPropagation();
              exitFocus();
            }
          }}
          onKeyDownCapture={(e) => {
            // Space flips a card or opens/closes a booklet. Capture runs before the
            // close button (focused on entry) can treat Space as a click.
            if (e.key !== " " && e.key !== "Spacebar") return;
            const target = e.target instanceof Element ? e.target : null;
            if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
            e.preventDefault();
            e.stopPropagation();
            if (booklet) toggleBooklet();
            else setFlipped((value) => !value);
          }}
        >
          <div
            className="wallet-focus-backdrop"
            aria-label="点击空白处返回证件列表"
            onClick={(e) => {
              if (e.target === e.currentTarget) exitFocus();
            }}
          />
          <div className="wallet-focus-panel">
            <div className="wallet-focus-heading">
              <small>{documentTemplates[selected.type].en}</small>
              <strong>{selected.title || documentTemplates[selected.type].name}</strong>
            </div>
            <div className="wallet-focus-tools">
              {booklet ? (
                <button
                  className="button small"
                  onClick={toggleBooklet}
                  aria-pressed={bookletOpen}
                >
                  <BookOpen size={14} />
                  {bookletOpen ? "合上证件" : "打开证件"}
                </button>
              ) : (
                <button
                  className="button small"
                  onClick={() => setFlipped(!flipped)}
                  aria-pressed={flipped}
                >
                  <FlipHorizontal2 size={14} />
                  {flipped ? "查看正面" : "查看背面"}
                </button>
              )}
              <button
                ref={closeFocusRef}
                className="icon-button wallet-focus-close"
                aria-label="关闭聚焦查看，返回证件列表"
                onClick={exitFocus}
              >
                <X size={18} />
              </button>
            </div>
            <div
              ref={focusRef}
              className="focus-flip-scene"
              onPointerMove={pointerMove}
              onPointerLeave={pointerLeave}
            >
              <div className="focus-tilt-rig">
              <div className="card-thickness" aria-hidden="true" />
              {booklet ? (
                <div className={`focus-booklet${bookletOpen ? " is-open" : ""}`}>
                  {pages.map((page, index) => (
                    <div
                      className={`focus-booklet-page${bookletOpen && index === bookletPageIndex ? " is-current" : ""}`}
                      key={page.title}
                      aria-hidden={!bookletOpen || index !== bookletPageIndex || undefined}
                      inert={!bookletOpen || index !== bookletPageIndex}
                    >
                      <BookletPageView
                        document={selected}
                        page={page}
                      />
                    </div>
                  ))}
                  <div
                    className="focus-booklet-cover"
                    aria-hidden={bookletOpen || undefined}
                    inert={bookletOpen}
                  >
                    <DocumentFace
                      document={selected}
                      secret={secret}
                      onReveal={onReveal}
                      primary={selected === primary}
                      hidden={hidden}
                      stamp={stampId === selected.id}
                      onStamped={() => setStampId(null)}
                    />
                  </div>
                </div>
              ) : (
                <div className={`focus-flip-inner${flipped ? " is-flipped" : ""}`}>
                  <div className="focus-flip-face" aria-hidden={flipped || undefined} inert={flipped}>
                    <DocumentFace
                      document={selected}
                      secret={secret}
                      onReveal={onReveal}
                      primary={selected === primary}
                      hidden={hidden}
                      stamp={stampId === selected.id}
                      onStamped={() => setStampId(null)}
                    />
                  </div>
                  <div className="focus-flip-face focus-flip-back" aria-hidden={!flipped || undefined} inert={!flipped}>
                    <DocumentFaceBack document={selected} />
                  </div>
                </div>
              )}
              <span className="focus-gloss" aria-hidden="true" />
              </div>
            </div>
            {booklet && pages[bookletPageIndex] && (
              <div className="wallet-focus-pager" aria-hidden={!bookletOpen || undefined} inert={!bookletOpen}>
                <button
                  className="button small"
                  onClick={() => setBookletPage(Math.max(bookletPageIndex - 1, 0))}
                  disabled={bookletPageIndex === 0}
                  aria-label="上一页"
                >
                  上一页
                </button>
                <span aria-live="polite">
                  第 {bookletPageIndex + 1} / {pages.length} 页 ·{" "}
                  {pages[bookletPageIndex].title}
                </span>
                <button
                  className="button small"
                  onClick={() =>
                    setBookletPage(Math.min(bookletPageIndex + 1, pages.length - 1))
                  }
                  disabled={bookletPageIndex >= pages.length - 1}
                  aria-label="下一页"
                >
                  下一页
                </button>
              </div>
            )}
            <p className="wallet-focus-hint">点击空白处或按 Esc 返回证件列表</p>
            <p className="wallet-focus-hint">
              {booklet ? "按 Space 开合证件" : "按 Space 翻面"}
              {optical.finish === "upgraded" ? " · 移动鼠标观察厚度与倒角" : ""}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
