import { type CSSProperties, type PointerEvent, type RefObject } from "react";
import {
  type BookletPage,
} from "../../document-motion";
import { documentStageGlow } from "../../document-optical";
import {
  BookOpen,
  FlipHorizontal2,
  X,
} from "lucide-react";
import type { Secret } from "../../model";
import {
  documentTemplates,
  type CharacterDocument,
} from "../../documents";
import { BookletPageView, DocumentFace, DocumentFaceBack } from "./DocumentFace";

export function DocumentFocus({
  selected,
  secret,
  hidden,
  primary,
  stampId,
  booklet,
  bookletOpen,
  pages,
  bookletPageIndex,
  flipped,
  opticalFinish,
  closeFocusRef,
  focusRef,
  pointerMove,
  pointerLeave,
  onReveal,
  onStamped,
  exitFocus,
  toggleBooklet,
  setFlipped,
  setBookletPage,
}: {
  selected: CharacterDocument;
  secret: Secret;
  hidden: boolean;
  primary: boolean;
  stampId: string | null;
  booklet: boolean;
  bookletOpen: boolean;
  pages: BookletPage[];
  bookletPageIndex: number;
  flipped: boolean;
  opticalFinish: string;
  closeFocusRef: RefObject<HTMLButtonElement | null>;
  focusRef: RefObject<HTMLDivElement | null>;
  pointerMove: (e: PointerEvent<HTMLDivElement>) => void;
  pointerLeave: () => void;
  onReveal: () => void;
  onStamped: () => void;
  exitFocus: () => void;
  toggleBooklet: () => void;
  setFlipped: (value: boolean | ((value: boolean) => boolean)) => void;
  setBookletPage: (value: number | ((value: number) => number)) => void;
}) {
  return (
    <div
      className="wallet-focus"
      role="dialog"
      aria-label="聚焦查看证件"
      aria-modal="true"
      tabIndex={-1}
      style={{ "--stage-glow": documentStageGlow(selected.type, selected.style) } as CSSProperties}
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
                  primary={primary}
                  hidden={hidden}
                  stamp={stampId === selected.id}
                  onStamped={onStamped}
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
                  primary={primary}
                  hidden={hidden}
                  stamp={stampId === selected.id}
                  onStamped={onStamped}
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
          {opticalFinish === "upgraded" ? " · 移动鼠标观察厚度与倒角" : ""}
        </p>
      </div>
    </div>
  );
}
