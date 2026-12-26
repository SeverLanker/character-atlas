import { useEffect, useRef, useState } from "react";
import workflow from "../workflows/portrait-sdxl.json";
import { downloadExport, readAsset } from "../storage";
import { checkedRig, portraitLimit, type RigSource } from "../koma/inspection";
import { FlowBinding } from "./FlowBinding";

const prompt = "按我的角色设定绘制一张供 Live2D 拆件的精细半身原画。角色正面平视，双眼自然睁开、闭口，头顶与肩部留白，手臂避开面部。保持左右眼、眉、前后发和衣领的轮廓清楚，保留发丝、眼睛和服装细节。单角色、均匀光照、纯色或透明背景，画面无文字。";

export type RigDraft = {
  source: RigSource;
  original: Uint8Array;
  Inspector: typeof import("./RigInspection").RigInspection;
};
type Props = {
  portrait: string;
  disabled: boolean;
  rig?: RigDraft;
  onPrepare: (read: (check: () => void) => Promise<RigDraft>) => Promise<void>;
  onApply: (file: File) => Promise<void>;
  onClose: () => void;
};

export function PortraitWorkflow({ portrait, disabled, rig, onPrepare, onApply, onClose }: Props) {
  const [message, setMessage] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const workflowRoot = useRef<HTMLDetailsElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (rig || disabled || !returnTo.current) return;
    const trigger = returnTo.current;
    returnTo.current = null;
    // The file button loses focus while it is disabled, before the modal
    // mounts. Restore it after closing, unless focus has already moved on.
    if (document.activeElement === document.body) trigger.focus({ preventScroll: true });
  }, [rig, disabled]);
  function preview(load: (check: () => void) => Promise<Uint8Array>) {
    const opener = document.activeElement;
    returnTo.current = opener instanceof HTMLElement && workflowRoot.current?.contains(opener)
      ? opener : workflowRoot.current?.querySelector("summary") ?? null;
    setMessage("");
    return onPrepare(async check => {
      const original = await load(check);
      check();
      const source = checkedRig(original);
      // Ordinary dossier edits do not need the WebGL workbench. Keep the
      // module request inside the same cancellable transaction as the ZIP.
      const { RigInspection } = await import("./RigInspection");
      return { original, source, Inspector: RigInspection };
    });
  }
  async function inspect(file?: File) {
    if (disabled) return;
    setLoading(true);
    try {
      if (file && file.size > portraitLimit) throw new Error("拆件包超过 12 MB。");
      await preview(async () => file ? new Uint8Array(await file.arrayBuffer()) : readAsset(portrait));
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setLoading(false); }
  }
  return <details ref={workflowRoot} className="portrait-workflow">
    <summary>制作 Live2D 立绘</summary>
    <p>已有角色包可直接预检，沿用原脸、五官和锚点。可调整上睑跟随和虹膜下移，暂停试播回看动作，再另存角色包。</p>
    <div className="image-input-actions">
      <button type="button" className="button small" disabled={disabled} onClick={() => input.current?.click()}>预检单角色 ZIP</button>
      {/\.komarig$/i.test(portrait) && <button type="button" className="button small" disabled={disabled} onClick={() => inspect()}>预检当前立绘</button>}
      <input hidden type="file" ref={input} accept=".zip,.komarig" aria-label="选择预检拆件包" disabled={disabled} onChange={event => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (file) void inspect(file);
      }} />
    </div>
    <span role="status">{loading ? "正在读取拆件…" : message}</span>
    <ol>
      <li><strong>生成精细原画</strong>。在 GPT 附上角色设定或参考图，使用下方提示词。使用本地 ComfyUI 时，载入工作流，选择已安装的 SDXL 模型，改写正向提示词后运行。
        <details><summary>GPT 原画提示词</summary><p>{prompt}</p></details>
        <button type="button" className="text-button" onClick={async () => {
          try {
            const saved = await downloadExport(new TextEncoder().encode(JSON.stringify(workflow, null, 2)), "叙册-精细立绘-ComfyUI.json", "json");
            setMessage(saved ? "已导出 ComfyUI 工作流" : "");
          } catch (error) { setMessage(String(error)); }
        }}>导出 ComfyUI 工作流</button>
      </li>
      <li><FlowBinding preview={preview} busy={disabled} />
        <details><summary>其他路线 · KomaRig 工坊拆件</summary>
          在工坊上传定稿 PNG，选择「精细全部件逐层拆解」，在舞台检查眨眼、张嘴和转头时的遮挡，再导出单角色 ZIP。
          <a href="https://koma.vibeshell.ai/" target="_blank" rel="noreferrer">打开 KomaRig 工坊</a><a href="https://github.com/haskaomni/koma-rig" target="_blank" rel="noreferrer">KomaRig 本地安装说明</a>
        </details>
      </li>
      <li><strong>拆件预检与校准</strong>。可离线试播 KomaRig 单角色 ZIP。先检查转头和表情，再按层微调。需要时打开「逐层头发透视」后另存。
        <details><summary>补画与分层提示词</summary><p>以定稿为唯一坐标基准，所有部件保持母图画幅、位置和比例，透明底。分开后发、颈肩、脸底、左右眼白、虹膜、睫毛、眉、闭眼线、闭口与张嘴、侧发、刘海和饰品。补足刘海下的额头、下颌后的颈部和发束后的衣领。发饰与手臂按前后遮挡独立成层。眼白作为虹膜裁剪范围。小部件放大修补后贴回原位。</p></details>
      </li>
      <li><strong>导入叙册</strong>。在预检中点「用作立绘」，或用「选择图片」直接导入角色 ZIP。保存后可在画幅台开启灵动。</li>
    </ol>
    {rig && <rig.Inspector source={rig.source} original={rig.original} onClose={onClose} onApply={onApply} />}
  </details>;
}
