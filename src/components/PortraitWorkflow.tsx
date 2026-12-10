import { useState } from "react";
import workflow from "../workflows/portrait-sdxl.json";
import { downloadExport } from "../storage";

const prompt = "按我的角色设定绘制一张供 Live2D 拆件的精细半身原画。角色正面平视，双眼自然睁开、闭口，头顶与肩部留白，手臂避开面部。保持左右眼、眉、前后发和衣领的轮廓清楚，保留发丝、眼睛和服装细节。单角色、均匀光照、纯色或透明背景，画面无文字。";

export function PortraitWorkflow() {
  const [message, setMessage] = useState("");
  return <details className="portrait-workflow">
    <summary>制作 Live2D 立绘</summary>
    <ol>
      <li><strong>生成精细原画</strong>。在 GPT 附上角色设定或参考图，使用下方提示词。使用本地 ComfyUI 时，载入工作流，选择已安装的 SDXL 模型，改写正向提示词后运行。
        <details><summary>GPT 原画提示词</summary><p>{prompt}</p></details>
        <button type="button" className="text-button" onClick={async () => {
          try {
            const saved = await downloadExport(new TextEncoder().encode(JSON.stringify(workflow, null, 2)), "叙册-精细立绘-ComfyUI.json", "json");
            setMessage(saved ? "已导出 ComfyUI 工作流" : "");
          } catch (error) { setMessage(String(error)); }
        }}>导出 ComfyUI 工作流</button>
        <span role="status">{message}</span>
      </li>
      <li><strong>用 Nano Banana 3 拆件</strong>。在 KomaRig 的创作工坊上传定稿 PNG，选择「精细全部件逐层拆解」。在舞台检查眨眼、张嘴和转头时的遮挡，再导出单角色 ZIP。<a href="https://koma.vibeshell.ai/" target="_blank" rel="noreferrer">打开 KomaRig 工坊</a><a href="https://github.com/haskaomni/koma-rig" target="_blank" rel="noreferrer">KomaRig 本地安装说明</a></li>
      <li><strong>导入叙册</strong>。点击「选择图片」选取该 ZIP，保存角色后在画幅台打开「灵动开」。</li>
    </ol>
  </details>;
}
