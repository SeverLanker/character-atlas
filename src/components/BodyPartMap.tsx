import { useEffect, useRef, useState, type MouseEvent } from "react";
import { loadParts, partColors, parts } from "../body-parts";
import { regionHasCondition } from "../body";
import type { Condition } from "../model";

export function BodyPartMap({ image, mask, active, onSelect, conditions, onFailure }: {
  image: string;
  mask: string;
  active: string;
  onSelect: (area: string) => void;
  conditions: Condition[];
  onFailure: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [layers, setLayers] = useState<Awaited<ReturnType<typeof loadParts>>>();
  const [show, setShow] = useState(false);
  const [hover, setHover] = useState("");
  useEffect(() => {
    let alive = true;
    loadParts(image, mask).then(result => {
      if (alive) setLayers(result);
    }).catch(() => { if (alive) onFailure(); });
    return () => { alive = false; };
  }, [image, mask]);

  useEffect(() => {
    if (!layers || !canvas.current) return;
    const ctx = canvas.current.getContext("2d");
    if (!ctx) return onFailure();
    const { source, mask } = layers;
    const output = new ImageData(new Uint8ClampedArray(source.data), source.width, source.height);
    const tones = parts.map((area, id) => {
      const matches = conditions.filter(c => regionHasCondition(area, c.area));
      const color = matches.some(c => c.severity === "danger") ? "#c43838"
        : matches.some(c => c.severity === "notice") ? "#c98720" : matches.length ? "#358155" : partColors[id];
      const amount = active === area ? .64 : show ? .45 : matches.length ? .35 : 0;
      return { rgb: [1, 3, 5].map(n => parseInt(color.slice(n, n + 2), 16)), amount };
    });
    for (let i = 0; i < output.data.length; i += 4) {
      const id = mask.data[i];
      const tone = tones[id];
      if (!id || !tone?.amount) continue;
      for (let c = 0; c < 3; c++) {
        output.data[i + c] += (tone.rgb[c] - output.data[i + c]) * tone.amount;
      }
    }
    ctx.putImageData(output, 0, 0);
  }, [layers, active, conditions, show]);

  function areaAt(event: MouseEvent<HTMLCanvasElement>) {
    if (!layers) return "";
    const rect = event.currentTarget.getBoundingClientRect();
    const { width, height, data } = layers.mask;
    const x = Math.floor((event.clientX - rect.left) * width / rect.width);
    const y = Math.floor((event.clientY - rect.top) * height / rect.height);
    if (x < 0 || x >= width || y < 0 || y >= height) return "";
    const index = 4 * (y * width + x);
    return layers.source.data[index + 3] >= 24 ? parts[data[index]] || "" : "";
  }
  if (!layers) return <p role="status">正在读取身体分区…</p>;
  return <>
    <canvas className="body-part-canvas" ref={canvas} width={layers.source.width} height={layers.source.height}
      aria-label="身体部位图" role="img"
      onMouseMove={event => setHover(areaAt(event))} onMouseLeave={() => setHover("")}
      onClick={event => {
        const area = areaAt(event);
        if (area) onSelect(area === active ? "全部" : area);
      }} />
    <div className="body-map-controls">
      <select aria-label="按图谱部位筛选" value={active} onChange={event => onSelect(event.target.value)}>
        {[...new Set(["全部", ...parts.filter((_, id) => layers.present.has(id)), active])].map(area => <option value={area} key={area}>{area}</option>)}
      </select>
      <button type="button" className="text-button" aria-pressed={show} onClick={() => setShow(!show)}>{show ? "隐藏分区" : "显示分区"}</button>
      <span>{hover || "点选部位"}</span>
    </div>
  </>;
}
