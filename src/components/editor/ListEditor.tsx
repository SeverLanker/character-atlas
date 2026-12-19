import { useId, type ReactNode } from "react";
import { Plus, Trash2 } from "lucide-react";
import { ImageInput } from "../ImageInput";

export type ListField<T> = {
  key: keyof T;
  label: string;
  type?: "text" | "textarea" | "image" | "select" | "checkbox";
  options?: { value: string; label: string }[];
  suggestions?: string[];
};
export function ListEditor<T extends { id: string }>({
  title,
  items,
  extra,
  fields,
  add,
  onAdd,
  onChange,
  onUpload,
}: {
  title: string;
  items: T[];
  extra?: (row: T, change: (value: T) => void) => ReactNode;
  fields: ListField<T>[];
  add: () => T;
  onAdd?: () => void;
  onChange: (v: T[]) => void;
  onUpload: (file: File) => Promise<string>;
}) {
  const listId = useId();
  return (
    <section className="edit-section">
      <div className="edit-section-title">
        <h3>{title}</h3>
        <button
          className="text-button"
          onClick={() => onAdd ? onAdd() : onChange([...items, add()])}
        >
          <Plus size={14} />
          添加
        </button>
      </div>
      {items.map((row, i) => (
        <div className="edit-entry" key={row.id}>
          <div className="edit-entry-top">
            <small>记录 {String(i + 1).padStart(2, "0")}</small>
            <button
              className="icon-button danger-text"
              aria-label={"删除" + title + "条目"}
              onClick={() =>
                onChange(items.filter((item) => item.id !== row.id))
              }
            >
              <Trash2 size={14} />
            </button>
          </div>
          {fields.map((field) => {
            const set = (value: string | boolean) =>
              onChange(
                items.map((item) =>
                  item.id === row.id ? { ...item, [field.key]: value } : item,
                ),
              );
            const value = String(row[field.key] ?? "");
            return (
              <label key={String(field.key)} className="field">
                <span>{field.label}</span>
                {field.type === "checkbox" ? <input type="checkbox" checked={Boolean(row[field.key])} onChange={(e) => set(e.target.checked)} /> : field.type === "image" ? (
                  <ImageInput
                    value={value}
                    onChange={set}
                    onUpload={onUpload}
                  />
                ) : field.type === "textarea" ? (
                  <textarea
                    value={value}
                    onChange={(e) => set(e.target.value)}
                    rows={3}
                  />
                ) : field.type === "select" ? (
                  <select value={value} onChange={(e) => set(e.target.value)}>
                    {field.options?.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <>
                    <input value={value} list={field.suggestions ? `${listId}-${i}-${String(field.key)}` : undefined} onChange={(e) => set(e.target.value)} />
                    {field.suggestions && <datalist id={`${listId}-${i}-${String(field.key)}`}>
                      {field.suggestions.map((suggestion) => <option key={suggestion} value={suggestion} />)}
                    </datalist>}
                  </>
                )}
              </label>
            );
          })}
          {extra?.(row, next => onChange(items.map(item => item.id === row.id ? next : item)))}
        </div>
      ))}
      {!items.length && (
        <div className="editor-empty">暂无记录，点击上方「添加」。</div>
      )}
    </section>
  );
}
