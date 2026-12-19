import { useLayoutEffect, useRef, useState } from "react";
import type { BodyImages } from "../body";
import { exportParts, makeMap, mapKey, type BodySide } from "../body-parts";
import { bodyWorkflow } from "../body-workflow";
import { downloadExport } from "../storage";
import { Portrait } from "./Portrait";

const emptyImages: BodyImages = { front: "", back: "" };
export function BodyImageEditor({ images = emptyImages, context, hidden, onChange, onInherit, onUpload }: {
  images?: BodyImages; context: string; hidden: boolean;
  onChange: (images: BodyImages) => void; onInherit?: () => void;
  onUpload: (file: File) => Promise<string>;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const pending = useRef(false), mounted = useRef(false);
  const current = useRef({ images, context, onChange });
  useLayoutEffect(() => { current.current = { images, context, onChange }; });
  useLayoutEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  async function update(side: BodySide, action: "upload" | "split" | "export", file?: File) {
    if (pending.current) return;
    pending.current = true; setBusy(true); setMessage("");
    const before = current.current;
    try {
      const key = mapKey[side];
      const label = side === "front" ? "正面" : "背面";
      if (action === "export") {
        const result = await exportParts(images[side], images[key]!, side);
        if (mounted.current && current.current.context === before.context) {
          const saved = await downloadExport(result, label + "-人体部件.zip", "zip");
          if (mounted.current && saved) setMessage(label + "部件已导出。");
        }
        return;
      }
      const image = action === "split" ? await makeMap(images[side], side, file) : file!;
      if (!mounted.current || current.current.context !== before.context) return;
      const ref = await onUpload(image);
      if (!mounted.current) return;
      const latest = current.current;
      if (latest.context !== before.context || (["front", "back", "frontMap", "backMap", "display", "model", "layered"] as const).some(k => latest.images[k] !== before.images[k])) {
        setMessage("身体图或当前档案已变化，未覆盖新内容，请重新选择图片。"); return;
      }
      const patch = action === "split" ? { [key]: ref } : { [side]: ref, [key]: undefined };
      latest.onChange({ ...latest.images, ...patch, display: "image", model: undefined, layered: undefined });
      setMessage(label + (action === "split" ? "分区已保存，可在人体图谱点选部位。" : "图已更新。"));
    } catch (error) {
      if (mounted.current) setMessage((action === "upload" ? "上传失败：" : "处理失败：") + (error instanceof Error ? error.message : String(error)));
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  return <section className="edit-section body-image-editor" aria-label="身体图编辑">
    <div className="edit-section-title"><h3>身体图</h3></div>
    <p className="editor-help">可直接上传 PNG、JPEG 或 WebP，也可使用 Body Validator 导出的正／背面图，无需先导入参数。图片随当前剧情版本保存。{hidden ? "当前编辑秘密档案，修改后独立保存。" : ""}</p>
    <details className="body-parameter-import">
      <summary>制作与拆分人体图谱</summary>
      <p>用 GPT 或本地 ComfyUI 生成正面，再用定稿作参考生成背面。两张图各自导出透明 PNG，上传后选择「按轮廓拆分」。</p>
      <button type="button" className="text-button" onClick={async () => {
        try {
          const saved = await downloadExport(bodyWorkflow(), "叙册-人体图谱-ComfyUI.zip", "zip");
          setMessage(saved ? "已导出站姿参考和工作流，请按包内说明选择角色原画。" : "");
        } catch (error) { setMessage(String(error)); }
      }}>导出正背面 ComfyUI 工作流</button>
      <p>原画提示词：同一位角色，正交全身，正面平视或严格背面。保持原服装、比例与发型。双臂斜向下呈 A 字，手腕与腰侧留空，双腿略分开。头顶和鞋底完整，纯色背景，无文字、道具和投影。</p>
      <p>需要精修时，可让 Nano Banana 3 单独提取部位，保持原画布尺寸和位置。按角色自身左右命名，透明 PNG 放在 ZIP 根目录。导入会替换该面全部分区，只读取透明度，重叠时以较不透明的部件为准。未覆盖的部分无法点选。</p>
      <p>正面使用头部、颈部、胸部、腹部、左臂、右臂、左手、右手、左腿、右腿、左脚、右脚。背面将胸部和腹部合为背部。</p>
    </details>
    <fieldset disabled={busy} className="body-image-fields" aria-busy={busy}>
      <legend className="sr-only">替换正面与背面图片</legend>
      <label className="field body-image-style"><span>身体图样式</span><select value={images.layered ? "layered" : images.model ? "model" : images.display ?? "image"} onChange={event => {
          const style = event.target.value;
          if (style === "layered") onChange({ ...images, layered: true });
          else onChange({ ...images, layered: undefined, model: style === "model" ? "porcelain" : undefined,
            display: style === "model" ? images.display : style as BodyImages["display"] });
        }}>
        <option value="image">自定义图片</option><option value="layered">分层人体图谱 · 解剖手稿</option><option value="model">风格化 3D · 瓷质人体</option><option value="diagram">SVG 人体示意（备用）</option>
      </select><small>3D 支持旋转和部位选择；切换样式会保留图片。SVG 可作备用。</small></label>
      {images.layered && <div className="anatomy-fields">
        <label className="field"><span>图谱模板</span><select value={images.template ?? ""} onChange={e => onChange({ ...images, template: (e.target.value || undefined) as BodyImages["template"] })}>
          <option value="">自动 · 体型或性别</option><option value="female">女性</option><option value="male">男性</option>
        </select></label>
        <label className="field"><span>动画心率（BPM）</span><input type="number" min="0" max="300" placeholder="68" value={images.heartRateBpm ?? ""}
          onChange={e => onChange({ ...images, heartRateBpm: e.target.value ? Math.min(300, Math.max(0, e.target.valueAsNumber)) : undefined })}/></label>
        <small>图谱使用示意体型。性别未匹配时默认女性，可手动指定。心率为 0 时停搏，留空按 68 播放。</small>
      </div>}
      {(["front", "back"] as const).map(side => {
        const label = side === "front" ? "正面" : "背面";
        return <div className="body-image-slot" key={side}>
          <h4>{label}图</h4>
          {images[side] ? <Portrait image={images[side]} className="body-image-preview" label={label + "身体图预览"} /> : <div className="body-image-empty">尚未添加{label}图</div>}
          <label className="field"><span>上传{label}图</span><input type="file" accept="image/png,image/jpeg,image/webp" onChange={event => {
            const file = event.target.files?.[0]; event.target.value = "";
            if (file) void update(side, "upload", file);
          }} /></label>
          {images[side] && <div className="body-parts-actions">
            <button type="button" className="button small" onClick={() => void update(side, "split")}>{images[mapKey[side]] ? "重新拆分" : "按轮廓拆分"}{label}</button>
            {images[mapKey[side]] && <>
              <button type="button" className="text-button" onClick={() => void update(side, "export")}>导出{label}部件 ZIP</button>
              <button type="button" className="text-button" onClick={() => { onChange({ ...images, [mapKey[side]]: undefined }); setMessage(label + "分区已移除。"); }}>移除{label}分区</button>
            </>}
            <label className="field"><span>导入{label}分区 ZIP</span><input type="file" accept=".zip" onChange={event => {
              const file = event.target.files?.[0]; event.target.value = "";
              if (file) void update(side, "split", file);
            }} /></label>
          </div>}
          <button type="button" className="text-button" disabled={!images[side]} onClick={() => { onChange({ ...images, [side]: "", [mapKey[side]]: undefined }); setMessage(label + "图已清除。"); }}>清除{label}图</button>
        </div>;
      })}
      {onInherit && <button className="button small" onClick={() => { onInherit(); setMessage("已恢复沿用公开身体图。"); }}>沿用公开身体图</button>}
    </fieldset>
    {(busy || message) && <p className="editor-help" role="status">{busy ? "正在处理身体图…" : message}</p>}
  </section>;
}
