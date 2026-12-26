import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Search } from "lucide-react";
import type { Change } from "../../koma/inspection";
import { decodeKomaImage } from "../../koma/archive";
import { analyzePartTexture } from "../../koma/engine/live2dMesh";
import type { RigPart } from "../../koma/types/rig";

const directions = [
  ["左移", ArrowLeft, -1, 0], ["上移", ArrowUp, 0, -1],
  ["下移", ArrowDown, 0, 1], ["右移", ArrowRight, 1, 0],
] as const;

// Frame the unshifted PNG so that small features are legible and nudging an
// iris by one pixel moves it on screen instead of recentering the zoom.
export function LayerPreview({ original, delta, file }: { original: Uint8Array; delta?: Change; file: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [zoom, setZoom] = useState(true);
  const [failure, setFailure] = useState("");
  const base = delta?.replacement ?? original;
  const x = delta?.x ?? 0, y = delta?.y ?? 0;
  useEffect(() => {
    const el = canvas.current!;
    let active = true;
    let observer: ResizeObserver | undefined;
    setFailure("");
    decodeKomaImage(base, file).then(img => {
      if (!active) return;
      const ctx = el.getContext("2d");
      if (!ctx) throw new Error("无法显示单层预览。");
      const { width, height } = img;
      const box = zoom ? analyzePartTexture(img, 1, 1).bounds : { x: 0, y: 0, w: 1, h: 1 };
      function draw() {
        if (!active) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        el.width = Math.max(1, Math.round(el.clientWidth * dpr));
        el.height = Math.max(1, Math.round(el.clientHeight * dpr));
        const scale = Math.min(el.width / (width * box.w), el.height / (height * box.h));
        const left = el.width / 2 - (box.x + box.w / 2) * width * scale;
        const top = el.height / 2 - (box.y + box.h / 2) * height * scale;
        ctx!.setTransform(scale, 0, 0, scale, left, top);
        ctx!.beginPath();
        ctx!.rect(0, 0, width, height);
        ctx!.clip();
        ctx!.imageSmoothingEnabled = scale < 2;
        ctx!.drawImage(img, x, y);
      }
      observer = new ResizeObserver(draw);
      observer.observe(el);
      draw();
    }).catch(error => { if (active) setFailure(String(error)); });
    return () => { active = false; observer?.disconnect(); };
  }, [base, file, zoom, x, y]);
  return <>
    <canvas ref={canvas} aria-label="所选图层预览" />
    <button type="button" className="rig-variant" aria-pressed={zoom} onClick={() => setZoom(!zoom)}>
      {zoom ? "原位查看" : "聚焦图层"}
    </button>
    {failure && <span className="rig-badge">{failure}</span>}
  </>;
}

type Props = {
  parts: RigPart[];
  changes: Map<string, Change>;
  index: number;
  select: (index: number) => void;
  solo: boolean;
  onSolo: () => void;
  mesh: boolean;
  onMesh: () => void;
  move: (x: number, y: number, replacement?: Uint8Array<ArrayBuffer>) => void;
  replace: (file: File) => void;
  download: () => void;
};

export function LayerTools({ parts, changes, index, select, solo, onSolo, mesh, onMesh, move, replace, download }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [stride, setStride] = useState(1);
  const part = parts[index];
  const file = part.imageUrl;
  const delta = changes.get(file);
  const x = delta?.x ?? 0, y = delta?.y ?? 0;
  const query = text.trim().toLowerCase();
  const rows = parts.map((p, i) => ({ p, i })).filter(({ p }) =>
    [p.id, p.name, p.role, p.imageUrl].some(name => String(name).toLowerCase().includes(query)));
  const shared = parts.filter(p => p.imageUrl === file).length;
  const found = rows.some(row => row.i === index);
  return <>
    <div className="rig-heading">
      <h3>图层 · {rows.length} / {parts.length}</h3>
      <div className="rig-row">
        <button type="button" disabled={!found && !solo} aria-pressed={solo} onClick={onSolo}>单层</button>
        <button type="button" disabled={!found && !mesh} aria-pressed={!solo && mesh} onClick={onMesh}>网格</button>
      </div>
    </div>
    <label className="rig-search">
      <Search />
      <input aria-label="搜索图层" type="search" placeholder="按名称、部位或文件查找" value={text} onChange={e => setText(e.target.value)} />
    </label>
    <select size={5} className="rig-layers" aria-label="校准图层" value={found ? index : -1} onChange={e => select(Number(e.target.value))}>
      {!found && <option disabled value={-1}>{rows.length ? "请选择匹配的图层" : "没有找到图层"}</option>}
      {rows.map(({ p, i }) => <option key={p.id} value={i}>
        {changes.has(p.imageUrl) ? "＊" : ""}{p.visible ? "" : "隐藏 · "}{String(p.name || p.id)} · {p.role}
      </option>)}
    </select>
    <fieldset disabled={!found}>
    <p className="rig-file">{found ? file : "请先选择图层，或清空搜索。"} {found && delta?.replacement && " · 已替换"}{found && shared > 1 && " · 共用该图的 " + shared + " 层将同步变更"}</p>
    <div className="rig-heading">
      <h3>偏移 ({x}, {y}) px</h3>
      <div className="rig-row">
        {[1, 5].map(n => <button key={n} type="button" aria-pressed={stride === n} onClick={() => setStride(n)}>{n} px</button>)}
      </div>
    </div>
    <div className="rig-row rig-nudge">
      {directions.map(([name, Icon, dx, dy]) => <button type="button" aria-label={name} key={name}
        onClick={() => move(x + dx * stride, y + dy * stride, delta?.replacement)}><Icon /></button>)}
      <button type="button" title="恢复本层原图和位置" disabled={!delta} onClick={() => move(0, 0)}>复位</button>
    </div>
    <div className="rig-row">
      <button type="button" onClick={download}>导出本层 ZIP</button>
      <button type="button" onClick={() => input.current?.click()}>换 PNG</button>
      <input hidden ref={input} aria-label="替换所选图层" type="file" accept="image/png" onChange={e => {
        const png = e.target.files?.[0];
        e.target.value = "";
        if (found && png) replace(png);
      }} />
    </div>
    <p>导出当前偏移后的 PNG，越界部分会裁切。换入同尺寸 PNG 后偏移归零，原封面和锚点不变。</p>
    </fieldset>
  </>;
}
