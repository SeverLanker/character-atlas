import { useEffect, useState, type CSSProperties } from "react";
import { ChevronLeft, ChevronRight, FlipHorizontal2, LockKeyhole, Settings2, X } from "lucide-react";
import { documentTemplates, type CharacterDocument } from "../documents";
import { bookletPages, isBookletType } from "../document-motion";
import { stageGlow, useDocumentOptical } from "../document-optical";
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
 * 不套弹窗壳、不加标题栏，背景仅作景深暗化虚化，屏幕上只呈现被拿在手里的证件本体；
 * 支持 3D 指针倾角光学反光、正反面 180° 翻转 / 护照内页翻页、手内触发秘密切换与放回桌面。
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
  const [bookletIdx, setBookletIdx] = useState(0);

  const booklet = doc ? isBookletType(doc.type) : false;
  const pages = doc && booklet ? bookletPages(doc) : [];
  const optical = useDocumentOptical();
  const tilt = useCardTilt(optical);

  useEffect(() => {
    setFlipped(false);
    setBookletIdx(0);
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
          setBookletIdx((cur) => (cur + 1) % (pages.length + 1));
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
  }, [booklet, documents, index, onClose, onSelect, pages.length]);

  if (!doc) return null;

  const canReveal = Boolean(secret?.enabled && onReveal);
  const toggleFlip = () => {
    if (booklet) {
      setBookletIdx((cur) => (cur + 1) % (pages.length + 1));
    } else {
      setFlipped((f) => !f);
    }
  };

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
        style={{ "--stage-glow": stageGlow[doc.type] } as CSSProperties}
      >
        <div
          ref={tilt.focusRef}
          className={`pickup-card-tilt${booklet ? " is-booklet" : ""}${flipped ? " is-flipped" : ""}`}
          onPointerMove={tilt.pointerMove}
          onPointerLeave={tilt.pointerLeave}
          onDoubleClick={toggleFlip}
        >
          {booklet ? (
            <div className="pickup-booklet-body">
              {bookletIdx === 0 ? (
                <DocumentFace
                  document={doc}
                  secret={secret}
                  hidden={hidden}
                  primary={index === 0}
                  onReveal={onReveal}
                />
              ) : (
                <BookletPageView document={doc} page={pages[bookletIdx - 1]} />
              )}
            </div>
          ) : (
            <div className="pickup-flip-inner">
              <div className="pickup-face pickup-front" inert={flipped || undefined}>
                <DocumentFace
                  document={doc}
                  secret={secret}
                  hidden={hidden}
                  primary={index === 0}
                  onReveal={onReveal}
                />
              </div>
              <div className="pickup-face pickup-back" inert={!flipped || undefined}>
                <DocumentFaceBack document={doc} />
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
              ? bookletIdx === 0
                ? "翻开内页"
                : bookletIdx < pages.length
                  ? "下一页"
                  : "合上封面"
              : flipped
                ? "翻回正面"
                : "翻转背面"}
          </span>
        </button>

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
