import { strToU8, zipSync } from "fflate";
import workflow from "./workflows/body-views.json";
import front from "./workflows/A_front.png?inline";
import back from "./workflows/A_back.png?inline";

function guide(url: string) {
  return Uint8Array.from(atob(url.split(",")[1]), c => c.charCodeAt(0));
}

export function bodyWorkflow() {
  return zipSync({
    "body-views.json": strToU8(JSON.stringify(workflow, null, 2)),
    ["input/" + workflow["49"].inputs.image]: guide(front),
    ["input/" + workflow["149"].inputs.image]: guide(back),
    "使用说明.txt": strToU8([
      "把 input 下的站姿图目录复制到 ComfyUI/input。将自己的角色图放到同目录并命名为 reference.png，或在节点 1 选择原画。",
      "在 ComfyUI 打开 body-views.json。选择本机的 Qwen Image Edit 2511、Qwen 2.5 VL、Qwen Image VAE、Lightning 4 步 LoRA 与 BiRefNet 权重。",
      "在节点 48 写入角色服装和下装细节。节点 51 控制共用画风。运行后检查 output/atlas 下的正背面透明 PNG，背面设计需自行确认。",
      "在叙册的身体图编辑区分别上传两张图，按轮廓拆分。若站姿不标准，可用同画布、同位置的透明 PNG 分区包替换自动结果。",
    ].join("\r\n")),
  }, { level: 0 });
}
