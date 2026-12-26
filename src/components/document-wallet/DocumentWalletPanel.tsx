import { useEffect, useRef, useState, type CSSProperties } from "react";
import { reducedMotion } from "../../motion";
import {
  bookletPages,
  canEnterFocus,
  isBooklet,
  isFocusGuardTarget,
} from "../../document-motion";
import {
  documentMaterialTag,
  documentStageGlow,
  useDocumentOptical,
} from "../../document-optical";
import { useCardTilt } from "../../use-card-tilt";
import {
  Copy,
  IdCard,
  Maximize2,
  PencilLine,
  Plus,
  RotateCcw,
  Trash2,
  Undo2,
  Redo2,
} from "lucide-react";
import type { Profile, Secret } from "../../model";
import {
  createDocument,
  documentTemplates,
  MAX_DOCUMENTS,
  orderDocuments,
  primaryDocument,
  type CharacterDocument,
  type DocumentField,
  type DocumentType,
} from "../../documents";
import { OpticalControls } from "../OpticalControls";
import { DocumentFace, icons } from "./DocumentFace";
import { DocumentEditor } from "./DocumentEditor";
import { DocumentFocus } from "./DocumentFocus";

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
  const booklet = selected ? isBooklet(selected) : false;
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
      current.map((doc) => {
        if (doc.id !== selected.id) return doc;
        const next = { ...doc, ...patch };
        if (!next.style) delete next.style;
        return next;
      }),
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
              style={{ "--stage-glow": documentStageGlow(selected.type, selected.style) } as CSSProperties}
              onPointerMove={pointerMove}
              onPointerLeave={pointerLeave}
            >
              <span className="wallet-stage-badge">{documentMaterialTag(selected.type, selected.style)}</span>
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
              <DocumentEditor
                selected={selected}
                inherited={inherited}
                onChange={onChange}
                onUpload={onUpload}
                patch={patch}
                field={field}
              />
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
        <DocumentFocus
          selected={selected}
          secret={secret}
          hidden={hidden}
          primary={selected === primary}
          stampId={stampId}
          booklet={booklet}
          bookletOpen={bookletOpen}
          pages={pages}
          bookletPageIndex={bookletPageIndex}
          flipped={flipped}
          opticalFinish={optical.finish}
          closeFocusRef={closeFocusRef}
          focusRef={focusRef}
          pointerMove={pointerMove}
          pointerLeave={pointerLeave}
          onReveal={onReveal}
          onStamped={() => setStampId(null)}
          exitFocus={exitFocus}
          toggleBooklet={toggleBooklet}
          setFlipped={setFlipped}
          setBookletPage={setBookletPage}
        />
      )}
    </div>
  );
}
