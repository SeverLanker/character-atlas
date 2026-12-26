import { Check, Eye, Shield } from "lucide-react";
import type { Profile, Secret, Version } from "../../model";
import { ImageInput } from "../ImageInput";

export function EditorSecret({
  characterId,
  hidden,
  version,
  onSecret,
  onSetHidden,
  onUpload,
  onInherit,
  onEnterContent,
}: {
  characterId: string;
  hidden: boolean;
  version: Version;
  onSecret: (s: Partial<Secret>) => void;
  onSetHidden: (hidden: boolean) => void;
  onUpload: (file: File) => Promise<string>;
  onInherit: (keys: (keyof Profile)[]) => void;
  onEnterContent: () => void;
}) {
  return (
    <>
      <div className="panel-intro">
        <Shield size={25} strokeWidth={1.2} />
        <h3>名字背后，还有另一个故事。</h3>
        <p>
          秘密身份属于当前剧情版本。启用后，可以切换整份档案的内容与视觉风格。
        </p>
      </div>
      <label className="toggle-row">
        <div>
          <strong>启用秘密档案</strong>
          <small>关闭后保留已填写的秘密内容</small>
        </div>
        <input
          type="checkbox"
          checked={version.secret.enabled}
          onChange={(e) => {
            onSecret({ enabled: e.target.checked });
            if (!e.target.checked) onSetHidden(false);
          }}
        />
      </label>
      {version.secret.enabled && (
        <>
          <label className="field">
            <span>秘密档案名称</span>
            <input
              value={version.secret.label}
              onChange={(e) =>
                onSecret({ label: e.target.value })
              }
            />
          </label>
          <label className="field">
            <span>切换触发元素</span>
            <select
              value={version.secret.trigger}
              onChange={(e) =>
                onSecret({
                  trigger: e.target.value as Secret["trigger"],
                })
              }
            >
              <option value="portrait">点击角色照片</option>
              <option value="name">点击角色姓名</option>
              <option value="emblem">点击角色徽记</option>
            </select>
          </label>
          <section className="edit-section" aria-label="秘密身份照片">
            <h3>秘密身份照片</h3>
            <p className="editor-help">切换身份时，详细档案使用这张照片。未单独设置时沿用公开照片；移除后秘密身份不显示照片。已保存证件的照片在证件夹中独立修改。</p>
            <ImageInput
              key={JSON.stringify([characterId, version.id, hidden])}
              inherited={version.secret.overrides.portrait === undefined}
              value={version.secret.overrides.portrait ?? version.profile.portrait}
              onChange={portrait => onSecret({ overrides: { portrait } })}
              onUpload={onUpload}
              allowMavatar
            />
            {version.secret.overrides.portrait !== undefined && <button className="text-button" onClick={() => onInherit(['portrait'])}>照片恢复沿用公开档案</button>}
          </section>
          <section className="edit-section">
            <h3>隐藏档案样式</h3>
            <div className="theme-options">
              {(
                [
                  {
                    id: "prison",
                    name: "监狱档案",
                    desc: "灰白纸面 · 编号 · 收押印章",
                  },
                  {
                    id: "noir",
                    name: "暗色密卷",
                    desc: "炭黑底色 · 暗金线条",
                  },
                  {
                    id: "clinical",
                    name: "研究记录",
                    desc: "冷白纸面 · 蓝色记录",
                  },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  className={
                    "theme-option " +
                    t.id +
                    (version.secret.theme === t.id ? " active" : "")
                  }
                  onClick={() => onSecret({ theme: t.id })}
                >
                  <div className="theme-sample">
                    <i />
                    <i />
                    <i />
                  </div>
                  <strong>{t.name}</strong>
                  <small>{t.desc}</small>
                  {version.secret.theme === t.id && <Check size={14} />}
                </button>
              ))}
            </div>
          </section>
          <button
            className="button primary"
            onClick={() => {
              onSetHidden(!hidden);
              onEnterContent();
            }}
          >
            <Eye size={15} />
            {hidden ? "切回表层并编辑" : "进入秘密档案并编辑"}
          </button>
          <p className="editor-hint">
            进入秘密档案后编辑各页，修改内容会单独保存；没有修改的内容继续沿用表层。
          </p>
        </>
      )}
    </>
  );
}
