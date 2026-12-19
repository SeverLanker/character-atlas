import { Plus, X } from "lucide-react";
import { uid, type Overrides, type Profile, type Skill } from "../../model";
import { CocEditor } from "../CocPanel";
import { ListEditor } from "./ListEditor";
import { entry, textFields } from "./editorFields";

export function EditorSkills({
  profile,
  patch,
  onUpload,
  onPickSkills,
}: {
  profile: Profile;
  patch: (patch: Overrides) => void;
  onUpload: (file: File) => Promise<string>;
  onPickSkills: () => void;
}) {
  return (
    <>
  <CocEditor profile={profile} onPatch={(coc) => patch({ coc })} />
  <section className="edit-section">
    <div className="edit-section-title">
      <h3>自定义属性</h3>
      <button
        className="text-button"
        onClick={() =>
          patch({
            attributes: [
              ...profile.attributes,
              { id: uid(), name: "新属性", value: 50 },
            ],
          })
        }
      >
        <Plus size={14} />
        添加
      </button>
    </div>
    {profile.attributes.map((a) => (
      <div className="attribute-editor" key={a.id}>
        <input
          aria-label="属性名称"
          value={a.name}
          onChange={(e) =>
            patch({
              attributes: profile.attributes.map((i) =>
                i.id === a.id
                  ? { ...i, name: e.target.value }
                  : i,
              ),
            })
          }
        />
        <input
          aria-label={a.name + "数值"}
          type="number"
          min="0"
          max="9999"
          value={a.value}
          onChange={(e) =>
            patch({
              attributes: profile.attributes.map((i) =>
                i.id === a.id
                  ? {
                      ...i,
                      value: Math.max(
                        0,
                        Math.min(
                          9999,
                          Math.trunc(Number(e.target.value)),
                        ),
                      ),
                    }
                  : i,
              ),
            })
          }
        />
        <b>{a.value}</b>
        <button
          className="icon-button"
          aria-label={"删除属性" + a.name}
          onClick={() =>
            patch({
              attributes: profile.attributes.filter(
                (i) => i.id !== a.id,
              ),
            })
          }
        >
          <X size={14} />
        </button>
      </div>
    ))}
  </section>
  <ListEditor<Skill>
    title="技能、法术与专长"
    items={profile.skills}
    onAdd={() => onPickSkills()}
    fields={[
      ...textFields,
      { key: "rank", label: "评级 / 等级" },
      { key: "kind", label: "能力类别", type: "select", options: [{ value: "skill", label: "技能" }, { value: "spell", label: "法术" }, { value: "specialty", label: "专长" }] },
      { key: "common", label: "通用能力（阅读默认收起）", type: "checkbox" },
      { key: "featured", label: "重点能力（始终显示）", type: "checkbox" },
    ]}
    add={() => ({ ...entry(), rank: "" })}
    onChange={(skills) => patch({ skills })}
    onUpload={onUpload}
  />
    </>
  );
}
