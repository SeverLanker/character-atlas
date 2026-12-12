import { useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Maximize2, Minimize2, Pause, Play, RotateCw } from "lucide-react";
import { anatomy, heightOf, layer, layers, levelOf, partLabel, targets, visible, type Mode, type PartId } from "../anatomy";
import type { Profile } from "../model";
import { reducedMotion, subscribeReducedMotion } from "../motion";
import { figure, type Piece } from "../atlas/figure";
import { animatePlate } from "../atlas/rig";
import { useAtlas } from "./AtlasContext";

function Graticule({ height, front, uid }: { height?: number; front: boolean; uid: string }) {
  const ticks = height ? Math.floor(height / 5) : 32;
  return <g aria-hidden="true" pointerEvents="none">
    <defs>
      <pattern id={uid+"hatch"} patternUnits="userSpaceOnUse" width="4" height="4" patternTransform="rotate(31)">
        <path d="M1 0V4" stroke="#674a30" strokeWidth="1.15"/>
      </pattern>
      <pattern id={uid+"metal"} patternUnits="userSpaceOnUse" width="6" height="6">
        <path d="M0 6V0 H6" fill="none" stroke="#145e68" strokeWidth="1.8"/>
      </pattern>
      <linearGradient id={uid+"vellum"} x2="1" y2=".24">
        <stop stopColor="#c9b391"/><stop offset=".27" stopColor="#ebdcc1"/><stop offset=".58" stopColor="#fff7dc"/>
        <stop offset=".85" stopColor="#eee1c5"/><stop offset="1" stopColor="#c8af88"/>
      </linearGradient>
    </defs>
    <g stroke="#aa8651" fill="none" opacity=".52">
      <circle cy="391" r="275"/><circle cy="391" r="263" strokeWidth=".7"/>
      <path d="M-212 179H212V603H-212Z M-212 179L212 603 M212 179L-212 603" opacity=".65"/>
      <path d="M0 16V742 M-286 391H286 M-244 54H244 M-244 725H244" strokeDasharray="4 5"/>
      {Array.from({ length:120 }, (_,i) => <path key={i} transform={`rotate(${i*3} 0 391)`} d={i%5 ? "M0 116v4" : "M0 116v11"}/>)}
      <path d="M-283 54V725 M-289 54H-266 M-289 725H-266 M-5 32L0 19L5 32L0 45Z M-10 32H10"/>
      {Array.from({ length:ticks+1 }, (_,i) => <path key={i} d={`M-283 ${725-i*671/(height ? height/5 : 32)} h${i%4 ? 6 : 14}`}/>)}
      {[0,1,2,3,4,5,6,7,8].map(i => <path key={i} d={`M-95 ${54 + i*83.875}h190`} strokeDasharray="2 6"/>)}
    </g>
    <g className="engraved" fill="#785f3d">
      <text x="-283" y="35">{height ? height+" cm" : "1 : 8"}</text>
      <text x="276" y="35" textAnchor="end">{front ? "ANTERIOR" : "POSTERIOR"}</text>
      <text x="-103" y="405">{front ? "R" : "L"}</text><text x="92" y="405">{front ? "L" : "R"}</text>
      <text x="0" y="763" textAnchor="middle">F I G . {front ? "I" : "II"} · {front ? "正 面" : "背 面"}</text>
    </g>
  </g>;
}

const hints: Record<Mode, PartId[]> = {
  ext: ["ext_head","ext_thorax","ext_upper_back","ext_hand_l","ext_calf_r"],
  skel: ["skel_cranium","skel_ribcage","skel_spine","skel_pelvis","skel_leg_l"],
  visc: ["visc_brain","visc_heart","visc_lungs","visc_stomach","visc_liver_spleen","visc_kidneys"],
  xray: ["visc_brain","visc_heart","skel_ribcage","skel_pelvis","skel_spine","ext_hand_r","skel_leg_l"],
};
const rank = { danger: 3, notice: 2, stable: 1 };
const colors = { stable: "#2d5a4c", notice: "#a66a1b", danger: "#b44332" };
const moving = new Set(["ext_thorax","ext_upper_back","skel_ribcage","visc_lungs","visc_heart","visc_core"]);
const numbered = (id: PartId) => ({ext: "I", skel: "II", visc: "III"})[layer(id)];
const accessible = (activate: () => void) => ({
  role: "button", tabIndex: 0, onClick: activate,
  onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); activate(); } },
});

function caption(text: string) {
  let result = "", width = 0;
  for (const ch of text) {
    width += ch.charCodeAt(0) < 128 ? 1 : 2;
    if (width > 13) return result + "…";
    result += ch;
  }
  return result;
}

// Reserve the hand band and pack labels by increasing height on either side.
function positions(items: Piece[]) {
  const slots = [100,174,248,322,464,538,612,686];
  const result = new Map<PartId, { sign: number; y: number }>();
  const columns = [[], []] as Piece[][];
  for (const p of items) {
    const col = p.x === 0 ? Number(columns[0].length > columns[1].length) : Number(p.x > 0);
    columns[columns[col].length < slots.length ? col : 1-col].push(p);
  }
  columns.forEach((col, i) => {
    let last = -1;
    col.sort((a,b) => a.y - b.y).forEach((p,j) => {
      let n = last+1;
      while (n < slots.length-col.length+j && Math.abs(slots[n+1]-p.y) < Math.abs(slots[n]-p.y)) n++;
      result.set(p.id, { sign: i ? 1 : -1, y: slots[n] });
      last = n;
    });
  });
  return result;
}

export function AnatomyPlate({ profile }: { profile: Profile }) {
  const atlas = useAtlas()!;
  const { mode, side, selected, hover, template } = atlas;
  const [paused, pause] = useState(false);
  const [expanded, expand] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const reduce = useSyncExternalStore(subscribeReducedMotion, reducedMotion);
  const uid = useId().replace(/[^a-z0-9_-]/gi,"");
  const svg = useRef<SVGSVGElement>(null);
  const bpm = profile.bodyImages?.heartRateBpm ?? 68;
  const front = side === "front";
  const parts = useMemo(() => figure(template,side).map(piece => {
    const rows = profile.conditions.filter(c => targets(c,piece.id));
    const level = levelOf(rows);
    const metal = rows.some(c => c.category === "implant");
    const color = level === "stable" && metal ? "#2e6f7e" : level ? colors[level] : "#365d51";
    return { ...piece, rows, level, metal, color };
  }).filter(p => p.id !== "visc_core" || p.rows.length), [template, side, profile.conditions]);
  const live = parts.filter(p => visible(p.id, side, mode));
  const focus = live.find(p => p.id === hover)?.id ?? selected;
  const priority = (p: typeof live[number]) => p.id === selected ? 6 : p.level ? rank[p.level] :
    hints[mode].includes(p.id) ? (10-hints[mode].indexOf(p.id))/20 : -1;
  // Broad legacy regions still tint their full area but share a single caption.
  const shown = new Set<string>();
  const indexed = live.filter(p => priority(p) >= 0).sort((a,b) => priority(b)-priority(a) ||
    (a.id.startsWith("ext_hand") ? 1 : 0) - (b.id.startsWith("ext_hand") ? 1 : 0))
    .filter(p => {
      if (!p.rows.length || p.rows.some(row => row.partId)) return true;
      const key = JSON.stringify(p.rows.map(row => row.id));
      if (shown.has(key)) return false;
      shown.add(key);
      return true;
    }).slice(0, Math.min(10, Math.max(6, live.filter(p => priority(p)>=1).length)));
  const pins = positions(indexed);
  useLayoutEffect(() => {
    if (svg.current) return animatePlate(svg.current,bpm,paused || reduce);
  }, [bpm, paused, reduce, parts, mode, selected, atlas.record, atlas.preview, expanded]);

  useLayoutEffect(() => {
    if (expanded && !dialog.current?.open) dialog.current?.showModal();
  }, [expanded]);
  const plate = <section className="anatomy" data-paused={paused || reduce || undefined} aria-label="分层人体图谱">
    <div className="anatomy-toolbar">
      <div role="group" aria-label="图谱层级">{(Object.keys(layers) as Mode[]).map(k =>
        <button key={k} disabled={!front && k==="visc"} aria-pressed={mode === k} onClick={() => atlas.navigate({ mode:k })}>{layers[k]}</button>)}</div>
      <button className="anatomy-expand" aria-label={expanded ? "缩小图谱" : "放大图谱"} onClick={() => expand(!expanded)}>
        {expanded ? <Minimize2 size={15}/> : <Maximize2 size={15}/>}
      </button>
      <button aria-label={front ? "切换到背面" : "切换到正面"} onClick={() => atlas.navigate({ side:front?"back":"front" })}><RotateCw size={14}/>{front ? "背面" : "正面"}</button>
    </div>
    <svg ref={svg} viewBox="-310 0 620 780" className="anatomy-study" role="group" aria-label="人体解剖分层示意" data-mode={mode} data-side={side} data-template={template}>
      <Graticule height={heightOf(profile)} front={front} uid={uid}/>
      <g key={side + template} className="anatomy-ink">
        {parts.map(p => {
          const k = layer(p.id);
          const active = visible(p.id, side, mode);
          if (!active && k !== "ext") return null;
          const opacity = mode === "xray" ? {ext:.22,skel:.85,visc:.95}[k] : active ? 1 : .2;
          const hot = active && focus === p.id;
          return <g key={p.id} opacity={hot ? 1 : opacity} data-motion={moving.has(p.id) ? p.id : undefined} pointerEvents={active ? "auto":"none"}>
            <g transform={`scale(${p.mirror} 1)`} data-part={active ? p.id : undefined}
              data-level={active ? p.level : undefined} data-implant={active && p.metal || undefined}
              {...active && accessible(() => atlas.select(p.id))}
              aria-label={active ? partLabel(p.id)+"，"+p.rows.length+" 条记录" : undefined}
              aria-pressed={active ? selected===p.id : undefined} aria-hidden={!active}
              onMouseEnter={() => active && atlas.highlight(p.id)} onMouseLeave={() => active && atlas.highlight()}
              stroke={hot ? p.color : "#594a38"} strokeWidth={hot ? 2.5 : 1.35}>
              <path d={p.shape} fill={p.wash ?? "url(#"+uid+"vellum)"}/>
              <g pointerEvents="none" stroke="none">
                <path d={p.shape} fill={"url(#"+uid+"hatch)"} opacity=".16"/>
                {p.shade && <path d={p.shade} fill={"url(#"+uid+"hatch)"} opacity=".85"/>}
                {active && (hot || p.level) && <path d={p.shape} fill={p.color} opacity={hot ? .52 : .32} className={p.level === "danger" ? "atlas-alarm" : ""}/>}
                {active && p.metal && <path d={p.shape} fill={"url(#"+uid+"metal)"}/>}
              </g>
              <path d={p.lines} fill="none" strokeWidth="1.05" opacity=".84"/>
              {active && <title>{partLabel(p.id)}</title>}
            </g>
          </g>;
        })}
      </g>
      {indexed.map(p => {
        const { sign, y } = pins.get(p.id)!;
        const row = p.rows.find(c => c.id === (atlas.preview ?? atlas.record)) ?? p.rows.find(c => c.severity === p.level);
        const bar = row?.integrity;
        const px = p.x + (row?.pinOffset?.x ?? 0)*11, py = p.y + (row?.pinOffset?.y ?? 0)*11;
        const hot = focus === p.id;
        const broad = row && !row.partId && live.some(other => other !== p && other.rows.includes(row));
        const name = broad && p.id !== selected ? row.area : anatomy[p.id].name;
        const desc = bar ? (bar.label || "完好度") + " " + bar.current + "/" + bar.max :
          row?.summary || row?.title || layers[layer(p.id)] + "层";
        return <g key={p.id} color={p.color} className="anatomy-callout">
          <g pointerEvents="none" fill="none" stroke="currentColor" strokeWidth={hot ? 2 : 1.1} opacity={hot||row ? 1 : .65}>
            <line x1={px} y1={py} x2={sign*145} y2={y}/>
            <g data-motion={moving.has(p.id) ? p.id : undefined} data-pin={p.id} data-px={px} data-py={py}>
              <circle cx={px} cy={py} r={hot ? 8 : 5.5} fill="#fff8e5"/>
              <circle cx={px} cy={py} r="2.7" fill="currentColor" stroke="none"/>
            </g>
          </g>
          <g transform={`translate(${sign*206} ${y})`} {...accessible(() => atlas.select(p.id))}
            aria-label={"定位"+partLabel(p.id)} aria-pressed={selected===p.id}
            onMouseEnter={() => atlas.highlight(p.id)} onMouseLeave={() => atlas.highlight()}>
            <rect x="-64" y="-31" width="128" height="62" rx="2" fill={hot ? p.color : "#fbf6e7"} fillOpacity={hot?1:.95} stroke={p.color} strokeOpacity={row ? .75 : .35}/>
            <g fill={hot ? "#fff" : "currentColor"} pointerEvents="none">
              <text x="-54" y="-5" fontSize="17" fontWeight="600">{name}</text>
              <text x="54" y="-5" fontSize="14" textAnchor="end">{name.length > 4 ? "" : row ? "×"+p.rows.length : numbered(p.id)}</text>
              <text x="-54" y="16" fontSize="14">{caption(desc)}</text>
              {bar && <path d={`M-63 27 h${126*bar.current/bar.max} v4 H-63Z`}/>}
            </g>
            <title>{desc}</title>
          </g>
        </g>;
      })}
    </svg>
    <div className="anatomy-controls">
      <select aria-label="临时切换体型" value={template} onChange={e => atlas.navigate({template:e.target.value === "male" ? "male" : "female"})}>
        <option value="female">女性</option><option value="male">男性</option>
      </select>
      <select aria-label="精确选择图谱部位" value={selected ?? ""} onChange={e => atlas.select(e.target.value as PartId || undefined)}>
        <option value="">{hover ? partLabel(hover) : "全部部位"}</option>
        {live.map(p => <option key={p.id} value={p.id}>{partLabel(p.id)}{p.rows.length ? " ("+p.rows.length+")" : ""}</option>)}
      </select>
      <button disabled={reduce} onClick={() => pause(!paused)} aria-label={paused || reduce ? "播放图谱动画" : "暂停图谱动画"}>
        {paused || reduce ? <Play size={13}/> : <Pause size={13}/>}{reduce ? "静态" : front && (mode==="visc" || mode==="xray") ? bpm+" BPM" : "动态"}
      </button>
    </div>
  </section>;
  return expanded ? <dialog ref={dialog} className="atlas-lightbox" aria-label="放大人体图谱" onClose={() => expand(false)}>{plate}</dialog> : plate;
}
