import { useRef, useState } from "react";
import workflow from "../workflows/portrait-sdxl.json";
import { downloadExport, readAsset } from "../storage";
import { checkedRig, portraitLimit, type RigSource } from "../koma/inspection";
import { RigInspection } from "./RigInspection";
import { FlowBinding } from "./FlowBinding";

const prompt = "按我的角色设定绘制一张供 Live2D 拆件的精细半身原画。角色正面平视，双眼自然睁开、闭口，头顶与肩部留白，手臂避开面部。保持左右眼、眉、前后发和衣领的轮廓清楚，保留发丝、眼睛和服装细节。单角色、均匀光照、纯色或透明背景，画面无文字。";

export function PortraitWorkflow({ portrait, onApply }: { portrait: string; onApply: (file: File) => Promise<void> }) {
  const [message, setMessage] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(false);
  const [rig, setRig] = useState<{ source: RigSource; original: Uint8Array }>();
  async function inspect(file?: File) {
    setMessage("");
    setLoading(true);
    try {
      if (file && file.size > portraitLimit) throw new Error("拆件包超过 12 MB。");
      const original = file ? new Uint8Array(await file.arrayBuffer()) : await readAsset(portrait);
      setRig({ original, source: checkedRig(original) });
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setLoading(false); }
  }
  return <details className="portrait-workflow">
    <summary>制作 Live2D 立绘</summary>
    <p>已有满意的角色包时，直接点「预检单角色 ZIP」或「预检当前立绘」，打开「逐层头发透视」后另存。原脸、五官和锚点沿用原包。Flow 重绘可能改变脸型和眼色。</p>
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
      <li><FlowBinding preview={original => setRig({ original, source: checkedRig(original) })} />
        <details><summary>其他路线 · KomaRig 工坊拆件</summary>
          在工坊上传定稿 PNG，选择「精细全部件逐层拆解」，在舞台检查眨眼、张嘴和转头时的遮挡，再导出单角色 ZIP。
          <a href="https://koma.vibeshell.ai/" target="_blank" rel="noreferrer">打开 KomaRig 工坊</a><a href="https://github.com/haskaomni/koma-rig" target="_blank" rel="noreferrer">KomaRig 本地安装说明</a>
        </details>
      </li>
      <li><strong>拆件预检与校准</strong>。可离线试播 KomaRig 单角色 ZIP。先检查转头和表情，再按层微调。
        <details><summary>补画与分层提示词</summary><p>以定稿为唯一坐标基准，所有部件保持母图画幅、位置和比例，透明底。分开后发、颈肩、脸底、左右眼白、虹膜、睫毛、眉、闭眼线、闭口与张嘴、侧发、刘海和饰品。补足刘海下的额头、下颌后的颈部和发束后的衣领。发饰与手臂按前后遮挡独立成层。眼白作为虹膜裁剪范围。小部件放大修补后贴回原位。</p></details>
        <button type="button" className="button small" disabled={loading} onClick={() => input.current?.click()}>预检单角色 ZIP</button>
        {/\.komarig$/i.test(portrait) && <button type="button" className="button small" disabled={loading} onClick={() => inspect()}>预检当前立绘</button>}
        <input hidden type="file" ref={input} accept=".zip,.komarig" aria-label="选择预检拆件包" onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void inspect(file);
        }} />
      </li>
      <li><strong>导入叙册</strong>。在预检中点「用作立绘」，或用「选择图片」直接导入角色 ZIP。保存后可在画幅台开启灵动。</li>
    </ol>
    <span role="status">{loading ? "正在读取拆件…" : message}</span>
    {rig && <RigInspection {...rig} onClose={() => setRig(undefined)} onApply={onApply} />}
  </details>;
}
