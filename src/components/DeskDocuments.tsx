import type { CSSProperties } from "react";
import { Plus, Settings2 } from "lucide-react";
import { documentTemplates, orderDocuments, type CharacterDocument } from "../documents";
import type { Secret } from "../model";
import { DocumentFace } from "./DocumentWallet";

const SCATTER_LAYOUT: Array<{ rot: string; x: string; y: string }> = [
  { rot: "-4.5deg", x: "6%", y: "4%" },
  { rot: "3.5deg", x: "18%", y: "34%" },
  { rot: "-2.2deg", x: "8%", y: "62%" },
  { rot: "4.8deg", x: "20%", y: "18%" },
  { rot: "-3.6deg", x: "12%", y: "48%" },
  { rot: "2.4deg", x: "15%", y: "72%" },
];

export interface DeskDocumentsProps {
  documents: CharacterDocument[];
  secret?: Secret;
  hidden: boolean;
  pickedId: string | null;
  onPickup: (id: string) => void;
  onOpenManager: () => void;
}

/**
 * 桌面散落证件垫：将角色的全部证件以自然手摆倾角铺陈在书桌表面，
 * 点击任意证件直接以无边框形式「从桌拿起」悬浮把玩。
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
        <span>DESK SURFACE · 点击证件直接拿起</span>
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
        <div className="desk-doc-scatter">
          {ordered.map((doc, i) => {
            const slot = SCATTER_LAYOUT[i % SCATTER_LAYOUT.length];
            const isPicked = pickedId === doc.id;
            return (
              <div
                key={doc.id}
                className={`desk-doc-item${isPicked ? " is-picked" : ""}`}
                style={
                  {
                    "--desk-rot": slot.rot,
                    "--desk-x": slot.x,
                    "--desk-z": i + 2,
                  } as CSSProperties
                }
              >
                <button
                  type="button"
                  className="desk-doc-trigger"
                  aria-label={`拿起证件：${doc.title || documentTemplates[doc.type].name}`}
                  onClick={() => onPickup(doc.id)}
                >
                  <div className="desk-doc-mini-wrap" aria-hidden="true">
                    <DocumentFace
                      document={doc}
                      secret={secret}
                      hidden={hidden}
                      primary={i === 0}
                    />
                  </div>
                  <span className="desk-doc-tag">{doc.title || documentTemplates[doc.type].name}</span>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
