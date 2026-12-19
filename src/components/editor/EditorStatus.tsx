import type { Overrides, Profile, Version } from "../../model";
import { CocStateEditor } from "../CocPanel";
import { blankCoc } from "../../coc";
import { BodyImageEditor } from "../BodyImageEditor";
import { BodyImport } from "../BodyImport";
import { AnatomyFieldsEditor } from "../AnatomyFieldsEditor";
import { ListEditor } from "./ListEditor";
import { entry, textFields } from "./editorFields";
import { EditorProse } from "./EditorProse";

export function EditorStatus({
  hidden,
  version,
  profile,
  patch,
  onUpload,
  onInherit,
  characterId,
}: {
  hidden: boolean;
  version: Version;
  profile: Profile;
  patch: (patch: Overrides) => void;
  onUpload: (file: File) => Promise<string>;
  onInherit: (keys: (keyof Profile)[]) => void;
  characterId: string;
}) {
  return (
    <>
  <h3>当前身体数值</h3>
  <CocStateEditor
    sheet={profile.coc ?? blankCoc()}
    onPatch={(coc) => patch({ coc })}
  />
  <EditorProse hidden={hidden} version={version} profile={profile} patch={patch} field="statusNote" label="状态记录备注" rows={3} />
  <BodyImageEditor images={profile.bodyImages ?? (profile.body ? { front: profile.body.front, back: profile.body.back } : undefined)} context={`${characterId}/${version.id}/${hidden}`} hidden={hidden} onUpload={onUpload}
    onChange={bodyImages => patch({ bodyImages })}
    onInherit={hidden && version.secret.overrides.bodyImages !== undefined ? () => onInherit(["bodyImages"]) : undefined} />
  <BodyImport body={profile.body} hidden={hidden}
    onChange={(body) => patch({ body, ...(!body && !profile.bodyImages && profile.body && (profile.body.front || profile.body.back) ? { bodyImages: { front: profile.body.front, back: profile.body.back } } : {}) })}
    onInherit={hidden && version.secret.overrides.body !== undefined ? () => onInherit(["body"]) : undefined} />
  <p className="editor-empty">标题建议“系统名 · 状态或功能名”。正文可按参数、功能状态、历史变化分段填写；部位支持自由输入，例如皮肤、感官、恢复力。</p>
  <ListEditor
    title="身体状态"
    items={profile.conditions}
    extra={(row, change) => <AnatomyFieldsEditor row={row} change={change} />}
    fields={[
      ...textFields,
      {
        key: "area",
        label: "身体部位",
        suggestions: [
          "全身",
          "头部",
          "颈部",
          "躯干",
          "胸部",
          "腹部",
          "背部",
          "左手",
          "右手",
          "左脚",
          "右脚",
          "左臂",
          "右臂",
          "左腿",
          "右腿",
          "皮肤",
          "感官",
          "神经系统",
          "呼吸系统",
          "循环系统",
          "消化系统",
          "免疫系统",
          "恢复力",
        ],
      },
      {
        key: "severity",
        label: "状态级别",
        type: "select",
        options: [
          { value: "stable", label: "状态稳定" },
          { value: "notice", label: "需要关注" },
          { value: "danger", label: "重点观察" },
        ],
      },
    ]}
    add={() => ({
      ...entry(),
      area: "全身",
      severity: "stable" as const,
    })}
    onChange={(conditions) => patch({ conditions })}
    onUpload={onUpload}
  />
    </>
  );
}
