import {
  documentFieldLabels,
  documentLabel,
  documentTemplates,
  MAX_FIELD,
  MAX_TITLE,
  type CharacterDocument,
  type DocumentField,
  type DocumentType,
} from "../../documents";
import { ImageInput } from "../editor/ImageInput";

export function DocumentEditor({
  selected,
  inherited,
  onChange,
  onUpload,
  patch,
  field,
}: {
  selected: CharacterDocument;
  inherited: boolean;
  onChange: (
    update: (docs: CharacterDocument[]) => CharacterDocument[],
    checkpoint?: boolean,
  ) => void;
  onUpload: (file: File) => Promise<string>;
  patch: (patch: Partial<CharacterDocument>) => void;
  field: (key: DocumentField, value: string) => void;
}) {
  return (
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
  );
}
