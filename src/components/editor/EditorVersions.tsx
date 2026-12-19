import { Check, Copy, Trash2 } from "lucide-react";
import { defaultVersion, type Character, type Version } from "../../model";

export function EditorVersions({
  character,
  version,
  versionName,
  onVersionName,
  onSelectVersion,
  onSetDefault,
  onVersion,
  onDuplicate,
  onDeleteVersion,
}: {
  character: Character;
  version: Version;
  versionName: string;
  onVersionName: (name: string) => void;
  onSelectVersion: (id: string) => void;
  onSetDefault: () => void;
  onVersion: (p: Partial<Pick<Version, "name" | "date" | "note">>) => void;
  onDuplicate: (name: string) => void;
  onDeleteVersion: () => void;
}) {
  return (
    <>
      <div className="panel-intro">
        <Copy size={24} strokeWidth={1.2} />
        <h3>每一段人生，都值得保留。</h3>
        <p>
          版本包含完整资料、图片引用与秘密身份。复制后独立编辑，不影响原版本。
        </p>
      </div>
      <div className="version-editor-list">
        {character.versions.map((item) => (
          <button
            key={item.id}
            className={item.id === version.id ? "active" : ""}
            onClick={() => onSelectVersion(item.id)}
          >
            <div>
              <strong>
                {item.name}
                {defaultVersion(character).id === item.id ? " · 默认" : ""}
              </strong>
              <small>{item.date || "未填写剧情时间"}</small>
            </div>
            {item.id === version.id && <Check size={16} />}
          </button>
        ))}
      </div>
      <button
        className="button small"
        disabled={defaultVersion(character).id === version.id}
        onClick={onSetDefault}
      >
        {defaultVersion(character).id === version.id
          ? "当前为默认展示版本"
          : "设为默认展示版本"}
      </button>
      <p className="editor-hint">
        角色书架显示默认版本的表层身份卡，打开角色时也从此版本开始。
      </p>
      <label className="field">
        <span>当前版本名称</span>
        <input
          value={version.name}
          onChange={(e) => onVersion({ name: e.target.value })}
        />
      </label>
      <label className="field">
        <span>剧情时间</span>
        <input
          placeholder="例如：第二章 · 雨夜之后"
          value={version.date}
          onChange={(e) => onVersion({ date: e.target.value })}
        />
      </label>
      <label className="field">
        <span>版本备注</span>
        <textarea
          rows={3}
          value={version.note}
          onChange={(e) => onVersion({ note: e.target.value })}
        />
      </label>
      <section className="edit-section">
        <h3>从当前版本复制</h3>
        <div className="inline-form">
          <input
            placeholder="新版本名称"
            value={versionName}
            onChange={(e) => onVersionName(e.target.value)}
          />
          <button
            className="button primary small"
            disabled={!versionName.trim()}
            onClick={() => {
              onDuplicate(versionName.trim());
              onVersionName("");
            }}
          >
            <Copy size={14} />
            复制
          </button>
        </div>
      </section>
      <button
        className="button danger-outline"
        disabled={character.versions.length < 2}
        onClick={onDeleteVersion}
      >
        <Trash2 size={14} />
        删除当前版本
      </button>
      <p className="editor-hint">每个角色至少保留一个剧情版本。</p>
    </>
  );
}
