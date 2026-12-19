import { Settings2, Trash2 } from "lucide-react";
import type { Character } from "../../model";

export function EditorCharacter({
  character,
  onCharacter,
  onDeleteCharacter,
}: {
  character: Character;
  onCharacter: (
    p: Partial<Pick<Character, "name" | "collection" | "accent">>,
  ) => void;
  onDeleteCharacter: () => void;
}) {
  return (
    <>
      <div className="panel-intro">
        <Settings2 size={24} strokeWidth={1.2} />
        <h3>整理这一本设定册</h3>
        <p>
          书架名称和系列用于管理角色，不会替换各剧情版本内的身份姓名。
        </p>
      </div>
      <label className="field">
        <span>角色管理名</span>
        <input
          value={character.name}
          onChange={(e) => onCharacter({ name: e.target.value })}
        />
      </label>
      <label className="field">
        <span>所属系列 / 世界观</span>
        <input
          value={character.collection}
          onChange={(e) =>
            onCharacter({ collection: e.target.value })
          }
        />
      </label>
      <label className="field">
        <span>角色主题色</span>
        <div className="color-input">
          <input
            type="color"
            value={
              /^#[0-9a-f]{6}$/i.test(character.accent) ? character.accent : "#53695c"
            }
            onChange={(e) =>
              onCharacter({ accent: e.target.value })
            }
          />
          <span>{character.accent}</span>
        </div>
      </label>
      <div className="danger-zone">
        <h3>删除角色</h3>
        <p>将移除该角色及其全部剧情版本。建议先在资料库中导出备份。</p>
        <button
          className="button danger-outline"
          onClick={onDeleteCharacter}
        >
          <Trash2 size={15} />
          删除这个角色
        </button>
      </div>
    </>
  );
}
