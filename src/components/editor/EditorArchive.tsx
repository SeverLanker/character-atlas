import {
  basicLabels,
  type Basics,
  type Character,
  type Overrides,
  type Profile,
  type Version,
} from "../../model";
import { RelationshipEditor } from "../Relationships";
import { ImageInput } from "../ImageInput";
import { ListEditor } from "./ListEditor";
import { entry, textFields } from "./editorFields";
import { EditorProse } from "./EditorProse";
import { EditorBasics } from "./EditorBasics";

export function EditorArchive({
  hidden,
  version,
  profile,
  patch,
  onUpload,
  onOpenLooks,
  characters,
  characterId,
  onBasicInherit,
}: {
  hidden: boolean;
  version: Version;
  profile: Profile;
  patch: (patch: Overrides) => void;
  onOpenLooks?: () => void;
  onUpload: (file: File) => Promise<string>;
  characters: Character[];
  characterId: string;
  onBasicInherit: (key: keyof Basics) => void;
}) {
  return (
    <>
      <section className="edit-section">
        <h3>角色照片</h3>
        {onOpenLooks && <button className="button small" type="button" onClick={onOpenLooks}>打开造型库</button>}
        <ImageInput
          key={JSON.stringify([characterId, version.id, hidden])}
          inherited={hidden && version.secret.overrides.portrait === undefined}
          value={profile.portrait}
          onChange={(portrait) => patch({ portrait })}
          onUpload={onUpload}
          allowMavatar
        />
      </section>
      <EditorProse hidden={hidden} version={version} profile={profile} patch={patch} field="quote" label="角色引言" rows={3} />
      <EditorProse hidden={hidden} version={version} profile={profile} patch={patch} field="summary" label="一句话简介" rows={3} />
      <EditorBasics hidden={hidden} version={version} profile={profile} patch={patch} onBasicInherit={onBasicInherit} />
      <details className="field-visibility">
        <summary>阅读显示设置</summary>
        <label className="check-label">
          <input
            type="checkbox"
            checked={profile.display?.hideEmpty !== false}
            onChange={(e) =>
              patch({
                display: {
                  hideEmpty: e.target.checked,
                  hiddenBasics: profile.display?.hiddenBasics ?? [],
                },
              })
            }
          />{" "}
          自动隐藏未填写字段
        </label>
        <p className="editor-help">
          取消勾选的字段在书架身份卡和详细档案中隐藏，原有内容仍保留。已保存的证件独立管理，请在证件夹中编辑。
        </p>
        <div className="visibility-options">
          {(Object.keys(basicLabels) as (keyof Basics)[]).map(
            (key) => (
              <label className="check-label" key={key}>
                <input
                  type="checkbox"
                  aria-label={basicLabels[key] + "字段显示"}
                  checked={!profile.display?.hiddenBasics.includes(key)}
                  onChange={(e) =>
                    patch({
                      display: {
                        hideEmpty: profile.display?.hideEmpty ?? true,
                        hiddenBasics: e.target.checked
                          ? (profile.display?.hiddenBasics ?? []).filter(
                              (k) => k !== key,
                            )
                          : [
                              ...(profile.display?.hiddenBasics ?? []),
                              key,
                            ],
                      },
                    })
                  }
                />
                显示{basicLabels[key]}
              </label>
            ),
          )}
        </div>
      </details>
      <EditorProse hidden={hidden} version={version} profile={profile} patch={patch} field="appearance" label="外貌特征" />
      <EditorProse hidden={hidden} version={version} profile={profile} patch={patch} field="personality" label="性格" />
      <EditorProse hidden={hidden} version={version} profile={profile} patch={patch} field="background" label="背景故事" rows={7} />
      <p className="editor-empty">经历标题可写“年份 · 事件名”；每个主题独立成条，长文可分段填写。</p>
      <ListEditor
        title="经历时间线"
        items={profile.events}
        fields={textFields}
        add={entry}
        onChange={(events) => patch({ events })}
        onUpload={onUpload}
      />
      <RelationshipEditor items={profile.relationships} characters={characters ?? []} currentId={characterId} onChange={(relationships) => patch({ relationships })} />
      <section className="edit-section" aria-label="档案主题模板">
        <h3>快捷添加主题</h3>
        <p>仅添加空白条目，已有同名主题不会重复创建。</p>
        <div className="area-filter">
          {["行为模式", "需求周期", "对伴侣的要求", "禁忌", "恢复力", "感知阈值"].map((title) => (
            <button key={title} disabled={profile.customFields.some((field) => field.title === title)}
              onClick={() => patch({ customFields: [...profile.customFields, { ...entry(), title }] })}>
              添加{title}
            </button>
          ))}
        </div>
      </section>
      <ListEditor
        title="自定义字段"
        items={profile.customFields}
        fields={[
          { key: "title", label: "字段名称" },
          { key: "text", label: "字段内容", type: "textarea" },
        ]}
        add={entry}
        onChange={(customFields) => patch({ customFields })}
        onUpload={onUpload}
      />
    </>
  );
}
