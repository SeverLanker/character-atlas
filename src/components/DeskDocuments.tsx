import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Plus, Settings2 } from "lucide-react";
import { documentTemplates, orderDocuments, type CharacterDocument } from "../documents";
import { isBooklet } from "../document-motion";
import type { Secret } from "../model";
import { DocumentFace } from "./DocumentWallet";

const SCATTER_SLOTS: Array<{ rot: string; tx: string; ty: string }> = [
  { rot: "-3.6deg", tx: "-2px", ty: "2px" },
  { rot: "3.2deg", tx: "2px", ty: "10px" },
  { rot: "-2.2deg", tx: "1px", ty: "-2px" },
  { rot: "2.8deg", tx: "-2px", ty: "6px" },
  { rot: "-3.0deg", tx: "2px", ty: "0px" },
  { rot: "2.4deg", tx: "-1px", ty: "8px" },
];

/** Native design width of each document type so miniature desk scaling stays 100% crisp with zero text wrapping. */
function nativeDocWidth(doc: CharacterDocument): number {
  if (doc.type === "student" || doc.type === "work") return 420;
  if (isBooklet(doc) || doc.type === "passport" || doc.type === "police") return 540;
  return 580;
}

function ScaledDeskCard({
  doc,
  secret,
  hidden,
  primary,
}: {
  doc: CharacterDocument;
  secret?: Secret;
  hidden: boolean;
  primary: boolean;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const nativeW = nativeDocWidth(doc);
  const [box, setBox] = useState<{ scale: number; height: number }>({
    scale: 0.4,
    height: doc.type === "student" || doc.type === "work" ? 210 : 152,
  });

  useLayoutEffect(() => {
    const host = hostRef.current;
    const inner = innerRef.current;
    if (!host || !inner) return;

    const measure = () => {
      const hostW = host.clientWidth;
      const innerH = inner.scrollHeight || inner.offsetHeight;
      if (hostW > 0 && innerH > 0) {
        const scale = hostW / nativeW;
        setBox({ scale, height: Math.max(96, Math.round(innerH * scale)) });
      }
    };

    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(host);
    ro.observe(inner);
    return () => ro.disconnect();
  }, [nativeW, doc.id, doc.type, hidden]);

  // Recalculate once images/fonts settle on first paint
  useEffect(() => {
    const id = window.setTimeout(() => {
      const host = hostRef.current;
      const inner = innerRef.current;
      if (!host || !inner) return;
      const hostW = host.clientWidth;
      const innerH = inner.scrollHeight || inner.offsetHeight;
      if (hostW > 0 && innerH > 0) {
        const scale = hostW / nativeW;
        setBox({ scale, height: Math.max(96, Math.round(innerH * scale)) });
      }
    }, 120);
    return () => window.clearTimeout(id);
  }, [nativeW, doc.id]);

  return (
    <div
      ref={hostRef}
      className="desk-doc-mini-wrap"
      style={{ height: `${box.height}px` }}
      aria-hidden="true"
    >
      <div
        ref={innerRef}
        className="desk-doc-mini-inner"
        style={{
          width: `${nativeW}px`,
          transform: `scale(${box.scale})`,
        }}
      >
        <DocumentFace
          document={doc}
          secret={secret}
          hidden={hidden}
          primary={primary}
          disableKnockout
        />
      </div>
    </div>
  );
}

export interface DeskDocumentsProps {
  documents: CharacterDocument[];
  secret?: Secret;
  hidden: boolean;
  pickedId: string | null;
  onPickup: (id: string) => void;
  onOpenManager: () => void;
}

/**
 * 桌面散落证件垫：将角色的全部证件以真实等比微缩 + 自然手摆倾角
 * 铺陈在书桌双列木纹垫面上，一屏尽览且零裁字；点击任意证件直接无边框「拿起」。
 */
export function DeskDocuments({
  documents,
  secret,
  hidden,
  pickedId,
  onPickup,
  onOpenManager,
}: DeskDocumentsProps) {
  const ordered = orderDocuments(documents);

  return (
    <div className="desk-doc-surface" aria-label="桌面散落证件">
      <div className="desk-doc-header">
        <span>DESK SURFACE · 点击任意证件直接拿起</span>
        <button
          type="button"
          className="desk-manage-btn"
          onClick={onOpenManager}
        >
          <Settings2 size={13} />
          <span>管理证件夹</span>
        </button>
      </div>

      {ordered.length === 0 ? (
        <div className="desk-doc-empty">
          <p>桌面上还没有摆放证件。</p>
          <button type="button" className="button small" onClick={onOpenManager}>
            <Plus size={14} />
            签发或管理证件
          </button>
        </div>
      ) : (
        <div className={`desk-doc-scatter${ordered.length === 1 ? " is-single" : ""}`}>
          {ordered.map((doc, i) => {
            const slot = SCATTER_SLOTS[i % SCATTER_SLOTS.length];
            const isPicked = pickedId === doc.id;
            const title = doc.title || documentTemplates[doc.type].name;
            return (
              <div
                key={doc.id}
                className={`desk-doc-item type-${doc.type}${isPicked ? " is-picked" : ""}`}
                style={
                  {
                    "--desk-rot": slot.rot,
                    "--desk-tx": slot.tx,
                    "--desk-ty": slot.ty,
                    "--desk-z": i + 2,
                  } as CSSProperties
                }
              >
                <button
                  type="button"
                  className="desk-doc-trigger"
                  aria-label={`拿起证件：${title}`}
                  onClick={() => onPickup(doc.id)}
                >
                  <ScaledDeskCard
                    doc={doc}
                    secret={secret}
                    hidden={hidden}
                    primary={i === 0}
                  />
                  <span className="desk-doc-tag">{title} · 拿起</span>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
