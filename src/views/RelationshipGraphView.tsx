import { useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Maximize2, Minus, Network, Plus, Search } from "lucide-react";
import type { Character, Library } from "../model";
import { Portrait } from "../components/Portrait";
import {
  ALL_COLLECTIONS, buildRelationshipGraph, edgeLabel, filterGraph, graphCaption, layoutGraph, loadSavedPositions, neighbors, savePositions, type GraphEdge, type Positions, type RelationshipGraph,
} from "../graph";

const SIZE = 1000;
type Drag = { kind: "pan"; x: number; y: number; tx: number; ty: number } | { kind: "node"; id: string; x: number; y: number; moved: boolean };

/** Default public graph, or a read-only projection supplied by the world timeline. */
export function RelationshipGraphView({ library, onOpen, snapshot, onEdge }: {
  library: Library; onOpen: (character: Character) => void;
  snapshot?: RelationshipGraph; onEdge?: (edge: GraphEdge) => void;
}) {
  const full = useMemo(() => snapshot ?? buildRelationshipGraph(library), [library, snapshot]);
  const collections = useMemo(() => [...new Set(library.characters.map((c) => c.collection))], [library]);
  const [collection, setCollection] = useState(ALL_COLLECTIONS);
  const [hideIsolated, setHideIsolated] = useState(false);
  const [query, setQuery] = useState("");
  const [focus, setFocus] = useState("");
  const [hover, setHover] = useState("");
  const [saved, setSaved] = useState<Positions>(() => snapshot ? {} : loadSavedPositions());
  const [manual, setManual] = useState<Positions>({});
  const [view, setView] = useState({ tx: 0, ty: 0, scale: 1 });
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);
  const graph = useMemo(() => filterGraph(full, { collection, hideIsolated }), [full, collection, hideIsolated]);
  const compact = !!snapshot && graph.nodes.length <= 4;
  const R = compact ? 91 : snapshot && graph.nodes.length < 12 ? 50 : 34;
  const base = useMemo(() => {
    if (!compact) return layoutGraph(graph, saved, SIZE);
    // Keep a small cast in the same positions as links come and go.
    const slots = graph.nodes.length <= 2 ? [[200, 470], [800, 470]] :
      graph.nodes.length === 3 ? [[200, 670], [800, 670], [500, 205]] :
      [[205, 205], [795, 205], [205, 690], [795, 690]];
    return Object.fromEntries(graph.nodes.map((n, i) => [n.id, {
      x: graph.nodes.length === 1 ? 500 : slots[i][0], y: slots[i][1],
    }]));
  }, [compact, graph, saved]);
  const pos = { ...base, ...manual };
  const names = new Map(full.nodes.map((n) => [n.id, n.name]));
  const active = hover || focus;
  const lit = active ? neighbors(graph, active) : null;
  const characters = new Map(library.characters.map((c) => [c.id, c]));
  const matches = query.trim() ? graph.nodes.filter((n) => n.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())) : [];

  function toWorld(e: { clientX: number; clientY: number }) {
    const matrix = svg.current?.getScreenCTM?.();
    if (matrix) {
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
      return { x: (p.x - view.tx) / view.scale, y: (p.y - view.ty) / view.scale };
    }
    const rect = svg.current?.getBoundingClientRect();
    const sx = rect && rect.width ? SIZE / rect.width : 1, sy = rect && rect.height ? SIZE / rect.height : 1;
    return { x: ((e.clientX - (rect?.left ?? 0)) * sx - view.tx) / view.scale, y: ((e.clientY - (rect?.top ?? 0)) * sy - view.ty) / view.scale };
  }
  function zoom(factor: number) {
    setView((v) => {
      const scale = Math.min(3, Math.max(0.4, v.scale * factor));
      const c = SIZE / 2;
      return { scale, tx: c - ((c - v.tx) / v.scale) * scale, ty: c - ((c - v.ty) / v.scale) * scale };
    });
  }
  function center(id: string) {
    const p = pos[id]; if (!p) return;
    setFocus(id);
    setView((v) => ({ ...v, tx: SIZE / 2 - p.x * v.scale, ty: SIZE / 2 - p.y * v.scale }));
  }
  function move(id: string, p: { x: number; y: number }) { setManual((m) => ({ ...m, [id]: p })); }
  function onPointerDown(e: ReactPointerEvent<SVGSVGElement>) {
    if (onEdge && (e.target as Element).closest("[data-edge]")) return;
    const node = (e.target as Element).closest("[data-node]")?.getAttribute("data-node");
    drag.current = node ? { kind: "node", id: node, x: e.clientX, y: e.clientY, moved: false } : { kind: "pan", x: e.clientX, y: e.clientY, tx: view.tx, ty: view.ty };
    svg.current?.setPointerCapture?.(e.pointerId);
  }
  function onPointerMove(e: ReactPointerEvent<SVGSVGElement>) {
    const d = drag.current; if (!d) return;
    if (d.kind === "pan") {
      const rect = svg.current?.getBoundingClientRect(); const s = rect && rect.width && rect.height ? SIZE / Math.min(rect.width, rect.height) : 1;
      setView((v) => ({ ...v, tx: d.tx + (e.clientX - d.x) * s, ty: d.ty + (e.clientY - d.y) * s }));
    } else if (d.moved || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) {
      d.moved = true; move(d.id, toWorld(e));
    }
  }
  function onPointerUp() {
    const d = drag.current; drag.current = null;
    if (d?.kind === "node" && !d.moved) { const c = characters.get(d.id); if (c) onOpen(c); }
  }

  if (!library.characters.length)
    return <section className="relationship-graph empty"><Network size={30} /><h2>资料库还没有角色</h2><p>创建角色后，可以在「人际关系」中关联其他角色，这里会画出关系网。</p></section>;
  return (
    <section className="relationship-graph" aria-label="角色关系图">
      <div className="graph-toolbar">
        {!snapshot && <label className="sort-control"><span>世界观</span>
          <select aria-label="按世界观筛选" value={collection} onChange={(e) => { setCollection(e.target.value); setFocus(""); }}>
            <option value={ALL_COLLECTIONS}>{ALL_COLLECTIONS}</option>
            {collections.map((c) => <option key={c} value={c}>{c || "未分类"}</option>)}
          </select>
        </label>}
        <label className="graph-check"><input type="checkbox" checked={hideIsolated} onChange={(e) => setHideIsolated(e.target.checked)} />隐藏没有关系的角色</label>
        <label className="search-input"><Search size={15} />
          <input aria-label="搜索并定位角色" placeholder="定位角色…" value={query} onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && matches[0]) center(matches[0].id); }} />
        </label>
        <span className="graph-zoom" role="group" aria-label="缩放">
          <button className="icon-button" aria-label="缩小" onClick={() => zoom(1 / 1.2)}><Minus size={15} /></button>
          <button className="icon-button" aria-label="放大" onClick={() => zoom(1.2)}><Plus size={15} /></button>
          <button className="icon-button" aria-label="重置视图" onClick={() => setView({ tx: 0, ty: 0, scale: 1 })}><Maximize2 size={15} /></button>
        </span>
        {!snapshot && <button className="button small" onClick={() => { const next = { ...saved, ...pos }; savePositions(next); setSaved(next); setManual({}); }}>保存布局</button>}
        <button className="text-button" onClick={() => { if (!snapshot) savePositions(null); setSaved({}); setManual({}); }}>重置布局</button>
      </div>
      {!!matches.length && <div className="graph-matches">{matches.slice(0, 8).map((n) => <button key={n.id} className="button small" onClick={() => center(n.id)}>定位 {n.name}</button>)}</div>}
      {!graph.edges.length && <p className="graph-empty-note">{full.edges.length ? "当前筛选下没有关系。" : snapshot ? "此时还没有关系连线。" : "还没有关联角色的关系。在编辑档案 →「人际关系」中点「关联角色」，这里就会出现连线。"}</p>}
      <svg ref={svg} className={compact ? "graph-canvas small-cast" : "graph-canvas"} viewBox={`0 0 ${SIZE} ${SIZE}`} role="group" aria-label="关系网络"
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={() => (drag.current = null)}
        onWheel={(e) => zoom(e.deltaY < 0 ? 1.1 : 1 / 1.1)}>
        <g transform={`translate(${view.tx} ${view.ty}) scale(${view.scale})`}>
          {graph.edges.map((e) => {
            const a = pos[e.source], b = pos[e.target]; if (!a || !b) return null;
            const dim = lit && !(lit.has(e.source) && lit.has(e.target) && (e.source === active || e.target === active));
            return <g key={e.id} className={"graph-edge" + (e.mutual ? " mutual" : "") + (dim ? " dim" : lit ? " lit" : "")} data-edge={e.id}
              role={onEdge ? "button" : undefined} tabIndex={onEdge ? 0 : undefined}
              aria-label={onEdge ? `查看${names.get(e.source)}与${names.get(e.target)}的共同事件` : undefined}
              onClick={() => onEdge?.(e)}
              onKeyDown={event => { if (onEdge && ["Enter", " "].includes(event.key)) { event.preventDefault(); onEdge(e); } }}>
              {onEdge && <path d={`M${a.x} ${a.y}L${b.x} ${b.y}`} stroke="transparent" strokeWidth="24"/>}
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
              {compact ? e.labels.slice(0, 2).map((label, i) => {
                const from = pos[label.from], to = pos[label.to];
                const direction = Math.abs(to.x - from.x) > Math.abs(to.y - from.y)
                  ? (from.x < to.x ? "→" : "←") : (from.y < to.y ? "↓" : "↑");
                return <text key={i} x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 + (i ? 53 : -20)} textAnchor="middle">
                  {direction} {graphCaption(label.title, 7)}
                </text>;
              }) : <text x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - 6} textAnchor="middle">{snapshot ? graphCaption(edgeLabel(e, names), 24) : edgeLabel(e, names)}</text>}
            </g>;
          })}
          {graph.nodes.map((n) => {
            const p = pos[n.id]; if (!p) return null;
            const dim = lit && !lit.has(n.id);
            return <g key={n.id} data-node={n.id} transform={`translate(${p.x} ${p.y})`} tabIndex={0} role="button"
              aria-label={`${n.name}，${n.collection || "未分类"}，打开档案`}
              className={"graph-node" + (dim ? " dim" : "") + (active === n.id ? " active" : "")}
              style={{ ["--node-accent" as string]: n.accent }}
              onPointerEnter={() => setHover(n.id)} onPointerLeave={() => setHover("")}
              onFocus={() => setFocus(n.id)} onBlur={() => setFocus((f) => (f === n.id ? "" : f))}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") { e.preventDefault(); const c = characters.get(n.id); if (c) onOpen(c); }
                const step = { ArrowUp: [0, -20], ArrowDown: [0, 20], ArrowLeft: [-20, 0], ArrowRight: [20, 0] }[e.key];
                if (step) { e.preventDefault(); e.stopPropagation(); move(n.id, { x: p.x + step[0], y: p.y + step[1] }); }
              }}>
              <circle r={R + 4} className="graph-node-ring" />
              {snapshot && !n.portrait ? <text textAnchor="middle" y={R * .22} style={{ fontSize: R * .7 }}>{Array.from(n.name)[0]}</text> :
                <foreignObject x={-R} y={-R} width={R * 2} height={R * 2}><Portrait image={n.portrait} className="graph-portrait" paused={!!snapshot} /></foreignObject>}
              <text y={R + (compact ? 56 : 22)} textAnchor="middle"><title>{n.name}</title>{graphCaption(n.name)}</text>
            </g>;
          })}
        </g>
      </svg>
      <p className="graph-help">拖动空白处平移，滚轮或 ± 缩放，拖动头像调整位置，点击头像打开档案。键盘：Tab 选中角色，Enter 打开，方向键移动。{snapshot ? "点选连线可回看两人的共同事件。" : "关系来自各角色默认公开版本，不含秘密档案。"}</p>
    </section>
  );
}
