import { useRef, useState } from "react";
import { flowPrompt } from "../koma/flow-prompt";
import { bindSheet, fitDefaults, readSheet, type Fit } from "../koma/flow-rig";
import { downloadExport } from "../storage";
import "../styles/flow-binding.css";

const controls: [keyof Fit, string, number, number][] = [
  ["eyeGap", "眼距 %", 78, 122], ["eyeY", "眼高偏移", -48, 48], ["mouthY", "嘴高偏移", -48, 48],
  ["faceWidth", "脸宽 %", 82, 114], ["fringe", "刘海长度 %", 65, 125], ["sideY", "侧发偏移", -130, 100], ["neckY", "颈肩偏移", -90, 40],
  ["lockLength", "侧发长度 %", 65, 125], ["lockWidth", "侧发宽度 %", 60, 145],
];

export function FlowBinding({ preview, busy }: {
  preview: (load: (check: () => void) => Promise<Uint8Array>) => Promise<void>;
  busy: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const text = useRef<HTMLTextAreaElement>(null);
  const [name, setName] = useState("");
  const [gaze, setGaze] = useState(true);
  const [fit, setFit] = useState(fitDefaults);
  const [image, setImage] = useState<File>();
  const [status, setStatus] = useState("");

  async function generate(file: File, settings: Fit) {
    if (busy) return;
    setStatus("正在提取部件并绑定…");
    try {
      await preview(async check => {
        const sheet = await readSheet(file);
        check();
        return bindSheet(sheet, name, settings, gaze);
      });
      setImage(file);
      setFit(settings);
      setStatus("已生成初绑。可调整下方参数重新绑定，或在预检中另存角色包。");
    } catch (error) { setStatus(error instanceof Error ? error.message : String(error)); }
  }

  return <div className="flow-binding">
    <strong>Flow 九宫格自动初绑</strong>
    <p>在 <a href="https://flow.google.com/" target="_blank" rel="noreferrer">Google Flow</a> 附上正面半身定稿，选 Nano Banana 3、1:1、2K、单张。确认点数后生成，下载透明 PNG。Flow 重绘可能改变脸型和眼色。</p>
    <details><summary>拆件提示词与排版</summary>
      <textarea readOnly aria-label="Flow 拆件提示词" ref={text} value={flowPrompt} rows={5} />
      <div className="flow-row">
        <button className="button small" type="button" onClick={async () => {
          try { await navigator.clipboard.writeText(flowPrompt); setStatus("提示词已复制。"); }
          catch { text.current?.select(); setStatus("已选中提示词，请按 Ctrl+C 复制。"); }
        }}>复制提示词</button>
        <button type="button" className="text-button" onClick={async () => {
          try {
            const ok = await downloadExport(new TextEncoder().encode(flowPrompt), "Flow-九宫格提示词.md", "md");
            setStatus(ok ? "已导出提示词。" : "");
          } catch (error) { setStatus(String(error)); }
        }}>导出提示词</button>
      </div>
      <div className="flow-map">{["后发", "脸底含眉", "刘海", "画左侧发", "颈肩衣服", "画右侧发", "双眼", "双闭眼线", "上闭下开口"].map(label => <span key={label}>{label}</span>)}</div>
    </details>
    <p>初绑按拆件脸底的原始宽高比排布。九格间需留透明间隔。正面眼型可尝试拆出虹膜，识别不足时保留整眼。若出现重影请关闭后重新初绑。</p>
    <label className="flow-gaze"><input type="checkbox" checked={gaze} disabled={busy} onChange={e => setGaze(e.target.checked)} />尝试独立视线跟随</label>
    <div className="flow-row">
      <input aria-label="初绑名称" placeholder="初绑名称（可选）" value={name} maxLength={48} disabled={busy} onChange={e => setName(e.target.value)} />
      <button type="button" className="button small" disabled={busy} onClick={() => input.current?.click()}>选择九宫格 PNG 初绑</button>
      <input type="file" hidden ref={input} aria-label="Flow 九宫格 PNG" accept="image/png" disabled={busy} onChange={e => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (file) void generate(file, fitDefaults);
      }} />
    </div>
    <div role="status">{status}</div>
    {image && <details><summary>调整初绑比例 · {image.name}</summary>
      <p>纵向偏移向下为正，单位为像素。重新绑定从原始 PNG 开始，不保留预检里的单层修改。</p>
      {controls.map(([key, label, min, max]) => <label key={key}>{label}
        <input type="range" min={min} max={max} value={fit[key]} disabled={busy} onChange={e => setFit({ ...fit, [key]: Number(e.target.value) })} />
        {fit[key]}
      </label>)}
      <button type="button" className="button small" disabled={busy} onClick={() => generate(image, fit)}>重新初绑</button>
      <button type="button" className="text-button" disabled={busy} onClick={() => setFit(fitDefaults)}>恢复默认参数</button>
    </details>}
  </div>;
}
