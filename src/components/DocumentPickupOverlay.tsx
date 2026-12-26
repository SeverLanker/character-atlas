import { useEffect, useState, type CSSProperties, type MouseEvent } from "react";
import {
  ChevronLeft,
  ChevronRight,
  FlipHorizontal2,
  LockKeyhole,
  Settings2,
  Sparkles,
  X,
} from "lucide-react";
import { documentTemplates, type CharacterDocument } from "../documents";
import { bookletPages, isBooklet, isFocusGuardTarget } from "../document-motion";
import { documentStageGlow, useDocumentOptical } from "../document-optical";
import type { Secret } from "../model";
import { useCardTilt } from "../use-card-tilt";
import { BookletPageView, DocumentFace, DocumentFaceBack } from "./DocumentWallet";

export interface DocumentPickupOverlayProps {
  documents: CharacterDocument[];
  activeId: string;
  secret?: Secret;
  hidden: boolean;
  glitch?: boolean;
  onSelect: (id: string) => void;
  onClose: () => void;
  onReveal?: () => void;
  onOpenWalletManager?: () => void;
}

/**
 * 无边框「从桌上拿起」证件悬浮检视层：
 * - 零弹窗框、零标题栏，背景仅做柔和景深虚化，屏幕上只呈现被拿在手里的证件本体
 * - 单击卡片（自动避开秘密触发按钮）或按 Space 丝滑 3D 翻面 / 展开护照对开双页
 * - 复用 useCardTilt + OpticalLayers + focus-gloss 实现真实 3D 指针倾角与光学高光
 * - 点击空白处或按 Esc 轻轻放回桌面
 */
export function DocumentPickupOverlay({
  documents,
  activeId,
  secret,
  hidden,
  glitch = false,
  onSelect,
  onClose,
  onReveal,
  onOpenWalletManager,
}: DocumentPickupOverlayProps) {
  const index = Math.max(
    0,
    documents.findIndex((d) => d.id === activeId),
  );
  const doc = documents[index];
  const [flipped, setFlipped] = useState(false);
  const [bookletOpen, setBookletOpen] = useState(false);
  const [knockoutFx, setKnockoutFx] = useState(false);

  const booklet = doc ? isBooklet(doc) : false;
  const pages = doc && booklet ? bookletPages(doc) : [];
  const optical = useDocumentOptical();
  const tilt = useCardTilt(optical);

  useEffect(() => {
    setFlipped(false);
    setBookletOpen(false);
  }, [activeId]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if (e.key === " ") {
        e.preventDefault();
        if (booklet) {
          setBookletOpen((open) => !open);
        } else {
          setFlipped((f) => !f);
        }
      } else if (e.key === "ArrowRight" && documents.length > 1) {
        e.preventDefault();
        onSelect(documents[(index + 1) % documents.length].id);
      } else if (e.key === "ArrowLeft" && documents.length > 1) {
        e.preventDefault();
        onSelect(documents[(index - 1 + documents.length) % documents.length].id);
      }
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [booklet, documents, index, onClose, onSelect]);

  if (!doc) return null;

  const canReveal = Boolean(secret?.enabled && onReveal);
  const isVerticalBadge = doc.type === "student" || doc.type === "work";
  const toggleFlip = () => {
    if (booklet) {
      setBookletOpen((open) => !open);
    } else {
      setFlipped((f) => !f);
    }
  };

  function handleCardClick(e: MouseEvent<HTMLDivElement>) {
    if (isFocusGuardTarget(e.target)) return;
    toggleFlip();
  }

  return (
    <div
      className="pickup-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`检视证件：${doc.title || documentTemplates[doc.type].name}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`pickup-stage${glitch ? " identity-glitch" : ""}`}
        style={{ "--stage-glow": documentStageGlow(doc.type, doc.style) } as CSSProperties}
      >
        <div
          ref={tilt.focusRef}
          className={
            "pickup-card-tilt" +
            (booklet ? " is-booklet" : "") +
            (bookletOpen ? " is-booklet-open" : "") +
            (isVerticalBadge ? " is-vertical-badge" : "") +
            (flipped ? " is-flipped" : "")
          }
          onPointerMove={tilt.pointerMove}
          onPointerLeave={tilt.pointerLeave}
          onClick={handleCardClick}
        >
          {booklet ? (
            bookletOpen && pages.length > 0 ? (
              <div className="pickup-booklet-spread" aria-label="展开的证件内页">
                <div className="pickup-spread-leaf left">
                  <div className={`pickup-endorsement-page document-${doc.type}`}>
                    <span className="endorsement-eyebrow">
                      {documentTemplates[doc.type].en} · ENDORSEMENTS
                    </span>
                    <div className="endorsement-seal" aria-hidden="true">
                      <span>叙</span>
                      <small>{hidden ? "RESTRICTED" : "VERIFIED"}</small>
                    </div>
                    <div className="endorsement-meta">
                      <strong>{doc.title || documentTemplates[doc.type].name}</strong>
                      <span>{doc.fields.number || "编号未登记"}</span>
                      {doc.fields.issuer && <small>签发：{doc.fields.issuer}</small>}
                    </div>
                    {pages[1] && (
                      <dl className="endorsement-rows">
                        {pages[1].rows.map((row) => (
                          <div key={row.label}>
                            <dt>{row.label}</dt>
                            <dd>{row.value}</dd>
                          </div>
                        ))}
                      </dl>
                    )}
                  </div>
                </div>
                <div className="pickup-spread-leaf right">
                  <BookletPageView document={doc} page={pages[0]} />
                </div>
              </div>
            ) : (
              <div className="pickup-booklet-cover">
                <DocumentFace
                  document={doc}
                  secret={secret}
                  hidden={hidden}
                  primary={index === 0}
                  onReveal={onReveal}
                  disableKnockout
                />
                <span className="focus-gloss" aria-hidden="true" />
              </div>
            )
          ) : (
            <div className="pickup-flip-inner">
              <div
                className="pickup-face pickup-front"
                aria-hidden={flipped}
                inert={flipped || undefined}
              >
                <DocumentFace
                  document={doc}
                  secret={secret}
                  hidden={hidden}
                  primary={index === 0}
                  onReveal={onReveal}
                  disableKnockout={!knockoutFx}
                />
                <span className="focus-gloss" aria-hidden="true" />
              </div>
              <div
                className="pickup-face pickup-back"
                aria-hidden={!flipped}
                inert={!flipped || undefined}
              >
                <DocumentFaceBack document={doc} />
                <span className="focus-gloss" aria-hidden="true" />
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="pickup-whisper-bar" role="toolbar" aria-label="手持证件控制">
        {documents.length > 1 && (
          <>
            <button
              type="button"
              className="pickup-whisper-btn"
              aria-label="上一张证件"
              onClick={() => onSelect(documents[(index - 1 + documents.length) % documents.length].id)}
            >
              <ChevronLeft size={15} />
            </button>
            <span className="pickup-counter">
              {index + 1} / {documents.length}
            </span>
            <button
              type="button"
              className="pickup-whisper-btn"
              aria-label="下一张证件"
              onClick={() => onSelect(documents[(index + 1) % documents.length].id)}
            >
              <ChevronRight size={15} />
            </button>
            <span className="pickup-whisper-sep" aria-hidden="true" />
          </>
        )}

        <button type="button" className="pickup-whisper-btn" onClick={toggleFlip}>
          <FlipHorizontal2 size={14} />
          <span>
            {booklet
              ? bookletOpen
                ? "合上封面"
                : "翻开内页"
              : flipped
                ? "翻回正面"
                : "翻转背面"}
          </span>
        </button>

        {!booklet && (
          <button
            type="button"
            className={`pickup-whisper-btn${knockoutFx ? " active" : ""}`}
            aria-pressed={knockoutFx}
            onClick={() => setKnockoutFx((on) => !on)}
          >
            <Sparkles size={13} />
            <span>{knockoutFx ? "实体质感" : "镂空特效"}</span>
          </button>
        )}

        {canReveal && (
          <button type="button" className="pickup-whisper-btn" onClick={onReveal}>
            <LockKeyhole size={14} />
            <span>{hidden ? "切回明面" : "手内解封"}</span>
          </button>
        )}

        {onOpenWalletManager && (
          <button
            type="button"
            className="pickup-whisper-btn"
            onClick={() => {
              onClose();
              onOpenWalletManager();
            }}
          >
            <Settings2 size={14} />
            <span>管理证件</span>
          </button>
        )}

        <span className="pickup-whisper-sep" aria-hidden="true" />
        <button type="button" className="pickup-whisper-btn" onClick={onClose}>
          <X size={14} />
          <span>放回桌面</span>
        </button>
      </div>
    </div>
  );
}
