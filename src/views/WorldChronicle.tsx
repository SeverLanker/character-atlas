import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, BookOpen, Network, Plus } from "lucide-react";
import { changeName, distinguishMembers, relationshipsAt, timeline, writeEvent, type Moment } from "../chronicle";
import { buildRelationshipGraph } from "../graph";
import type { Character, Library, World, WorldEvent } from "../model";
import type { WorldScope } from "../worlds";
import { WorldEventEditor } from "./WorldEventEditor";
import { RelationshipGraphView } from "./RelationshipGraphView";
import { Modal } from "./Modal";
import "../styles/chronicle.css";

export type ChronicleLocation = { worldId: string; moment?: string; graph: boolean };
export interface ChronicleNavigation {
  start?: ChronicleLocation;
  onStage?: (character: Character, versionId: string | undefined, secret: boolean, location: ChronicleLocation) => void;
}
interface Props extends ChronicleNavigation {
  world: World; library: Library; scope: WorldScope;
  onChange: (next: Library, expected?: Library) => void;
  onEnterCharacter: (character: Character) => void;
}

export function WorldChronicle({ world, library, scope, onChange, onStage, onEnterCharacter, start }: Props) {
  const owner = scope === "owner";
  const resume = start?.worldId === world.id ? start : undefined;
  const [graph, setGraph] = useState(resume?.graph ?? false);
  const [chosen, choose] = useState(resume?.moment ?? "");
  const [secrets, setSecrets] = useState(false);
  const [query, setQuery] = useState("");
  const [person, setPerson] = useState("");
  const [kind, setKind] = useState("");
  const [edit, setEdit] = useState<WorldEvent | "new" | null>(null);
  const [remove, setRemove] = useState<WorldEvent | null>(null);
  const [error, setError] = useState("");
  const section = useRef<HTMLElement>(null);
  const [limit, setLimit] = useState(40);
  useEffect(() => {
    if (graph || chosen) {
      const target = graph ? section.current : section.current?.querySelector(".is-current");
      target?.scrollIntoView?.({ block: "start" });
    }
  }, [graph, chosen]);
  const [pair, setPair] = useState<string[]>([]);
  const members = useMemo(() => library.characters.filter(c => c.worldId === world.id), [library.characters, world.id]);
  const people = useMemo(() => distinguishMembers(members), [members]);
  const byId = new Map(people.map(c => [c.id, c]));
  const name = (id: string) => byId.get(id)?.name ?? "成员已移出";
  const rows = useMemo(() => timeline(world, people, scope, secrets), [world, people, scope, secrets]);
  const dated = useMemo(() => rows.filter(row => row.order !== undefined), [rows]);
  const selected = rows.find(row => row.key === chosen);
  const before = chosen === "before";
  const current = before ? undefined : selected ?? dated.at(-1) ?? rows[0];
  const index = current ? dated.indexOf(current) : -1;
  const needle = query.trim().toLocaleLowerCase();
  const filtered = rows.filter(row => (!kind || row.type === kind) && (!person || row.members.includes(person)) &&
    (!needle || [row.date, row.title, row.text, ...row.members.map(name),
      ...row.event?.participants.flatMap(p => [p.perspective, p.secretNote]) ?? [],
      ...row.event?.changes.map(changeName) ?? []].join(" ").toLocaleLowerCase().includes(needle)));
  const shown = Math.max(limit, filtered.findIndex(row => row.key === chosen) + 1);
  function open(id: string, versionId?: string, hidden = false, key = before ? "before" : current?.key) {
    const c = members.find(member => member.id === id);
    if (!c) return;
    if (onStage) onStage(c, versionId, hidden, { worldId: world.id, moment: key, graph });
    else onEnterCharacter(c);
  }
  function showGraph(row?: Moment) {
    const anchor = row?.order === undefined ? dated.at(-1) : row;
    choose(anchor?.key ?? (before ? "before" : "")); setPair([]); setGraph(true);
  }
  function erase() {
    if (!remove) return;
    try {
      const latest = world.events?.find(e => e.id === remove.id);
      if (JSON.stringify(latest) !== JSON.stringify(remove)) throw new Error("事件已改变，请重新核对后删除");
      onChange(writeEvent(library, world.id, remove, "delete"), library);
      setError("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "未删除"); }
    setRemove(null);
  }
  function renderEvent(row: Moment) {
    const event = row.event!;
    return <>
      {event.participants.map(p => {
        const c = byId.get(p.characterId);
        const v = c?.versions.find(v => v.id === p.versionId);
        return <div className="event-viewpoint" key={p.characterId}>
          <button className="text-button" disabled={!c || (!!p.versionId && !v)}
            onClick={() => {
              const at = dated.indexOf(row);
              const version = v ?? (at >= 0 ? relationshipsAt(people, dated, at, scope).versions.get(p.characterId) : undefined);
              open(p.characterId, version?.id, !!(secrets && version?.secret.enabled), row.key);
            }}>{name(p.characterId)}{v ? " · " + v.name : p.versionId && c ? " · 版本已失效" : ""} ↗</button>
          {p.perspective && <p>{p.perspective}</p>}
          {secrets && p.secretNote && <p className="chron-secret">秘密记录 · {p.secretNote}</p>}
        </div>;
      })}
      {event.changes.map((change, i) => <div className="chron-change" key={i}>
        {name(change.from)} {change.mutual ? "⇄" : "→"} {name(change.to)} <strong>{changeName(change)}</strong>
      </div>)}
      <div className="chron-actions">
        {row.order !== undefined && <button className="button small" onClick={() => showGraph(row)}>查看此时关系</button>}
        {owner && <>
          <button className="text-button" onClick={() => setEdit(world.events!.find(e => e.id === event.id)!)}>编辑事件</button>
          <button className="text-button" onClick={() => setRemove(world.events!.find(e => e.id === event.id)!)}>删除事件</button>
        </>}
      </div>
    </>;
  }
  const events = rows.filter(row => row.event);
  return <section ref={section} className="chronicle" aria-label="世界编年">
    <div className="chron-head">
      <div><small>CHRONICLE</small><h2>世界编年</h2></div>
      <div className="chron-tabs">
        <button aria-pressed={!graph} onClick={() => setGraph(false)}><BookOpen size={15}/>统一时间线</button>
        <button aria-pressed={graph} onClick={() => showGraph(current)}><Network size={15}/>动态关系图</button>
      </div>
      {owner && <button className="button primary" onClick={() => setEdit("new")}><Plus size={16}/>新建世界事件</button>}
    </div>
    <div className="chron-meta">
      <span>{events.length} 个世界事件 · {people.length} 位成员{owner && ` · ${rows.length - events.length} 条个人记录`}</span>
      {owner ? <label><input type="checkbox" checked={secrets} onChange={e => {
        setSecrets(e.target.checked); setQuery(""); setPair([]);
        if (selected?.hidden) choose("");
      }}/> 包含秘密视角</label> : <span>只显示公开事件及其关系变化</span>}
    </div>
    {error && <p role="alert">{error}</p>}
    {graph ? <StageGraph people={people} rows={dated} scope={scope} secrets={secrets}
      index={!before && index < 0 ? dated.length - 1 : index} pair={pair} setPair={setPair}
      select={row => choose(row?.key ?? "before")} open={open} showRow={row => { choose(row.key); setGraph(false); setQuery(""); setKind(""); setPerson(""); }}/> :
      <>
        <div className="chron-filters">
          <input type="search" aria-label="搜索时间线" value={query} placeholder="搜索事件、角色、经过或关系…" onChange={e => setQuery(e.target.value)}/>
          <select aria-label="筛选参与角色" value={person} onChange={e => setPerson(e.target.value)}>
            <option value="">全部角色</option>{people.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {owner && <select aria-label="筛选记录类型" value={kind} onChange={e => setKind(e.target.value)}>
            <option value="">全部类型</option>{["世界事件","剧情版本","个人经历"].map(type => <option key={type}>{type}</option>)}
          </select>}
          <span>{filtered.length} 条</span>
        </div>
        {filtered.length ? <ol className="chron-rows" aria-label="统一时间线">
          {filtered.slice(0, shown).map(row => <li key={row.key} className={row.event ? "world-moment" : ""}>
            <div className="chron-date">{row.order === undefined && <small>时间待定</small>}{row.inheritedDate && <small>沿用版本时间</small>}{row.date || (row.order !== undefined ? "顺序 " + row.order : "")}</div>
            <article className={chosen === row.key ? "is-current" : ""}>
              <div className="chron-tag">{row.type}
                {owner && row.event && <span>{row.event.visibility === "public" ? "随世界公开" : "仅自己"}</span>}
                {!row.event && <span>{name(row.members[0])}{row.hidden ? " · 秘密视角" : ""}</span>}
              </div>
              <h3>{row.title || "未命名"}</h3>
              {row.text && <p>{row.text}</p>}
              {row.event ? renderEvent(row) : <div className="chron-actions">
                <button className="text-button" onClick={() => open(row.members[0], row.versionId, row.hidden, row.key)}>打开该版档案 ↗</button>
                {row.order !== undefined && <button className="text-button" onClick={() => showGraph(row)}>查看此时关系</button>}
              </div>}
            </article>
          </li>)}
          {filtered.length > shown && <li><span/><button className="button" onClick={() => setLimit(shown + 40)}>继续显示 · 还剩 {filtered.length - shown} 条</button></li>}
        </ol> : <p className="chron-empty">{rows.length ? "没有匹配的记录，试试调整筛选条件。" :
          owner ? "在这里写下第一个共同事件，或在下方编入角色，汇集各自的经历。" : "暂无公开事件。"}</p>}
      </>}
    {owner && edit && <WorldEventEditor world={world} people={people} library={library} initial={edit === "new" ? undefined : edit}
      onClose={() => setEdit(null)} onSave={(next, expected, id) => {
        onChange(next, expected); setEdit(null); setError(""); choose("event:" + id);
        setPerson(""); setKind(""); setQuery(""); setGraph(false);
      }}/>}
    {owner && remove && <Modal title="删除世界事件？" onClose={() => setRemove(null)}>
      <p>删除「{remove.title}」及其关系变化？此后的关系将重新计算。角色档案保持不变，可以撤销。</p>
      <div className="modal-actions"><button className="button" onClick={() => setRemove(null)}>取消</button>
        <button className="button danger-button" onClick={erase}>确认删除事件</button></div>
    </Modal>}
  </section>;
}

function StageGraph({ people, rows, scope, secrets, index, pair, setPair, select, open, showRow }: {
  people: Character[]; rows: Moment[]; scope: WorldScope; secrets: boolean; index: number;
  pair: string[]; setPair: (pair: string[]) => void; select: (row?: Moment) => void;
  open: (id: string, versionId?: string, secret?: boolean) => void; showRow: (row: Moment) => void;
}) {
  const snapshot = useMemo(() => relationshipsAt(people, rows, index, scope, secrets), [people, rows, index, scope, secrets]);
  const library = useMemo<Library>(() => ({ schemaVersion: 2, characters: people }), [people]);
  const network = useMemo(() => buildRelationshipGraph(library, snapshot.profiles), [library, snapshot]);
  const row = rows[index];
  const names = new Map(people.map(c => [c.id, c.name]));
  const history = rows.filter(r => r.event && pair.every(id => r.members.includes(id)));
  const openMember = (c: Character) => {
    const v = snapshot.versions.get(c.id);
    open(c.id, v?.id, !!(secrets && v?.secret.enabled));
  };
  return <div className="chron-stage">
    {rows.length ? <>
      <div className="chron-scrub">
        <button className="icon-button" aria-label="上一时刻" disabled={index < 0} onClick={() => select(rows[index - 1])}><ArrowLeft size={18}/></button>
        <input type="range" aria-label="剧情时间轴" min="-1" max={rows.length - 1} value={index}
          aria-valuetext={row ? row.date + " " + row.title : "故事开始前"} onChange={e => select(rows[Number(e.target.value)])}/>
        <button className="icon-button" aria-label="下一时刻" disabled={index === rows.length - 1} onClick={() => select(rows[index + 1])}><ArrowRight size={18}/></button>
        <span>{index + 1} / {rows.length}</span>
      </div>
      <div className="chron-now" aria-live="polite">
        {row ? <><strong>{row.date || "顺序 " + row.order} · {row.title}</strong><button className="text-button" onClick={() => showRow(row)}>回到这条记录</button></> : <strong>故事开始前</strong>}
      </div>
      {row?.text && <p className="chron-excerpt">{row.text}</p>}
    </> : <p>暂时没有排定时间的记录。为世界事件填写剧情时间或排序值即可回看关系。</p>}
    <div className="chron-network">
      {people.length ? <RelationshipGraphView library={library} snapshot={network} onOpen={openMember}
        onEdge={edge => setPair([edge.source, edge.target])}/> : <p>先在下方编入角色，再建立关系。</p>}
      <aside>
        <h3>此时关系 · {network.edges.length}</h3>
        {network.edges.map(edge => <button className="chron-edge" key={edge.id} onClick={() => setPair([edge.source, edge.target])}>
          {edge.labels.map((l, i) => <span key={i}>{names.get(l.from)} → {names.get(l.to)} <b>{l.title}</b></span>)}
        </button>)}
        {!network.edges.length && <p>暂无关系</p>}
        <h3>{pair.length ? pair.map(id => names.get(id)).join(" 与 ") + " · 共同事件" : "世界事件回看"}</h3>
        {!!pair.length && <button className="text-button" onClick={() => setPair([])}>查看全部事件</button>}
        {history.map(h => <button className="chron-edge" key={h.key} aria-pressed={h === row} onClick={() => select(h)}>
          <small>{h.date}</small>{h.title}
          {h.event!.changes.filter(c => !pair.length || pair.includes(c.from) && pair.includes(c.to)).map((c,i) =>
            <span key={i}>{names.get(c.from) ?? "已移出"} {c.mutual ? "⇄" : "→"} {names.get(c.to) ?? "已移出"} · {changeName(c)}</span>)}
        </button>)}
        {!history.length && <p>没有对应的世界事件。</p>}
        {scope === "owner" && <><h3>角色阶段</h3>{people.map(c => <button className="chron-edge" key={c.id} onClick={() => openMember(c)}>
          {c.name} · {snapshot.versions.get(c.id)?.name ?? "尚未进入剧情"} ↗</button>)}</>}
      </aside>
    </div>
  </div>;
}
