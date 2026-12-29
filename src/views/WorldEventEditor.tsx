import { useState, type FormEvent } from "react";
import { Plus, X } from "lucide-react";
import { storyOrder, writeEvent } from "../chronicle";
import { uid, type Character, type EventParticipant, type Library, type RelationshipChange, type World, type WorldEvent } from "../model";
import { Modal } from "./Modal";

export function WorldEventEditor({ world, library, people, initial, onSave, onClose }: {
  world: World;
  library: Library;
  people: Character[];
  initial?: WorldEvent;
  onSave: (next: Library, expected: Library, id: string) => void;
  onClose: () => void;
}) {
  const [original] = useState(initial);
  const [event, set] = useState<WorldEvent>(() => initial ?? {
    id: uid(), title: "", date: "", text: "", visibility: "private", participants: [], changes: [],
  });
  const [error, setError] = useState("");
  const [discard, setDiscard] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [privateNotes, showNotes] = useState(false);
  const { participants, changes } = event;
  const byId = new Map(people.map(c => [c.id, c]));
  const available = people.filter(c => !participants.some(p => p.characterId === c.id));
  const name = (id: string) => byId.get(id)?.name ?? "已移出世界";
  function patch(change: Partial<WorldEvent>) {
    set({ ...event, ...change }); setDirty(true); setDiscard(false); setError("");
  }
  function participant(id: string, change: Partial<EventParticipant>) {
    patch({ participants: participants.map(p => p.characterId === id ? { ...p, ...change } : p) });
  }
  function relation(index: number, change: Partial<RelationshipChange>) {
    patch({ changes: changes.map((c, i) => i === index ? { ...c, ...change } : c) });
  }
  function save(e: FormEvent) {
    e.preventDefault();
    try {
      const latest = world.events?.find(item => item.id === event.id);
      if (JSON.stringify(latest) !== JSON.stringify(original)) throw new Error("这条事件刚被修改或删除，请核对后重新打开。");
      const next = writeEvent(library, world.id, { ...event, title: event.title.trim(), date: event.date.trim() }, original ? "edit" : "add");
      onSave(next, library, event.id);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "保存没有完成"); }
  }
  const auto = storyOrder(event.date);
  const options = participants.map(p => <option key={p.characterId} value={p.characterId}>{name(p.characterId)}</option>);
  const close = () => dirty ? setDiscard(true) : onClose();
  return <Modal title={original ? "编辑世界事件" : "新建世界事件"} className="event-modal" onClose={close}>
    <form className="event-form" onSubmit={save}>
      <div className="event-fields">
        <label>事件标题<input required maxLength={200} value={event.title} placeholder="例如，北塔停电" onChange={e => patch({ title: e.target.value })}/></label>
        <div className="event-pair">
          <label>剧情时间<input maxLength={120} value={event.date} placeholder="2045-03-12 或 雾历 204 年" onChange={e => patch({ date: e.target.value })}/></label>
          <label>排序值（可选）<input type="number" step="any" value={event.order ?? ""} placeholder={auto === undefined ? "时间待定" : String(auto)}
            onChange={e => patch({ order: e.target.value === "" ? undefined : e.target.valueAsNumber })}/></label>
        </div>
        <small>按年月日排序，如 2045-03-12 对应 20450312。自定义纪年可填排序值，同日可用小数。未定时间的事件暂不改变关系图。</small>
        <label>事件经过<textarea rows={3} maxLength={20000} value={event.text} onChange={e => patch({ text: e.target.value })}/></label>
        <label>事件可见范围<select aria-label="事件可见范围" value={event.visibility} onChange={e => patch({ visibility: e.target.value === "public" ? "public" : "private" })}>
          <option value="private">仅自己可见</option><option value="public">随世界公开</option>
        </select></label>
        {event.visibility === "public" && <small>世界公开时，事件经过、参与者视角和关系变化也将公开。秘密记录只在自己的秘密视角中显示。</small>}
        <fieldset><legend>参与者与角色视角</legend>
          <label>添加参与者<select aria-label="添加参与者" value="" disabled={!available.length} onChange={e => {
            if (e.target.value) patch({ participants: [...participants, { characterId: e.target.value, perspective: "" }] });
          }}>
            <option value="">{available.length ? "从世界成员中选择" : people.length ? "所有成员已加入" : "请先将角色编入世界"}</option>
            {available.map(c => <option value={c.id} key={c.id}>{c.name} · {c.collection || "未分组"}</option>)}
          </select></label>
          {!!participants.length && <button type="button" className="text-button" aria-pressed={privateNotes} onClick={() => showNotes(!privateNotes)}>{privateNotes ? "隐藏秘密记录" : "编辑秘密记录"}</button>}
          {participants.map(p => {
            const c = byId.get(p.characterId);
            const label = name(p.characterId);
            const stale = p.versionId && !c?.versions.some(v => v.id === p.versionId);
            return <div className="event-member" key={p.characterId}>
              <div className="event-line"><strong>{label}</strong>
                <select aria-label={label + "的剧情版本"} value={p.versionId ?? ""} onChange={e => participant(p.characterId, { versionId: e.target.value || undefined })}>
                  <option value="">沿用当时版本</option>
                  {stale && <option value={p.versionId}>版本已失效，请重新选择</option>}
                  {c?.versions.map(v => <option key={v.id} value={v.id}>{v.name} · {v.date || "未定时间"}</option>)}
                </select>
                <button type="button" className="icon-button" aria-label={"移除参与者" + label} onClick={() => {
                  if (changes.some(r => r.from === p.characterId || r.to === p.characterId)) {
                    setError("请先移除涉及这位角色的关系变化。"); return;
                  }
                  patch({ participants: participants.filter(row => row !== p) });
                }}><X size={16}/></button>
              </div>
              <textarea rows={2} maxLength={5000} aria-label={label + "的视角"} placeholder="这个人看见了什么？" value={p.perspective}
                onChange={e => participant(p.characterId, { perspective: e.target.value })}/>
              {privateNotes && <textarea rows={2} maxLength={5000} aria-label={label + "的秘密记录"} placeholder="仅自己可见的秘密记录" value={p.secretNote ?? ""}
                onChange={e => participant(p.characterId, { secretNote: e.target.value })}/>}
            </div>;
          })}
        </fieldset>
        <fieldset><legend>关系变化</legend>
          {changes.map((c, i) => <div key={i} className="event-member">
            <div className="event-line">
              <select aria-label={"关系发起者 " + (i + 1)} value={c.from} onChange={e => relation(i, { from: e.target.value })}>{options}</select>
              <select aria-label={"关系方向 " + (i + 1)} value={c.mutual ? "both" : "one"} onChange={e => relation(i, { mutual: e.target.value === "both" })}>
                <option value="one">→ 单向</option><option value="both">⇄ 双向</option>
              </select>
              <select aria-label={"关系对象 " + (i + 1)} value={c.to} onChange={e => relation(i, { to: e.target.value })}>{options}</select>
              <button className="icon-button" type="button" aria-label={"移除关系变化 " + (i + 1)} onClick={() => patch({ changes: changes.filter((_, j) => j !== i) })}><X size={16}/></button>
            </div>
            <div className="event-pair">
              <select aria-label={"关系动作 " + (i + 1)} value={c.action} onChange={e => relation(i, { action: e.target.value as RelationshipChange["action"], label: "" })}>
                <option value="set">建立或改变关系</option><option value="end">结束关系</option><option value="inherit">恢复档案关系</option>
              </select>
              {c.action === "set" && <input required aria-label={"关系名称 " + (i + 1)} list="relationship-presets" maxLength={80} placeholder="如 同伴、信任、敌对" value={c.label} onChange={e => relation(i, { label: e.target.value })}/>}
            </div>
          </div>)}
          <datalist id="relationship-presets">{["亲属","朋友","同伴","恋人","信任","提防","敌对","隶属"].map(s => <option key={s} value={s}/>)}</datalist>
          <button type="button" className="button small" disabled={participants.length < 2} onClick={() => patch({ changes: [...changes, {
            from: participants[0].characterId, to: participants[1].characterId, label: "", action: "set", mutual: false,
          }] })}><Plus size={14}/>添加关系变化</button>
          <small>至少需要两位参与者。变化从本事件起持续生效，选择「恢复档案关系」后重新跟随剧情版本。</small>
        </fieldset>
      </div>
      <footer>
        {error && <p role="alert">{error}</p>}
        {discard && <p role="alert">尚有未保存的内容，确定要放弃吗？</p>}
        <div className="modal-actions">
          {discard ? <><button type="button" className="button" onClick={() => setDiscard(false)}>继续编辑</button><button type="button" className="button danger-button" onClick={onClose}>放弃修改</button></> :
            <><button type="button" className="button" onClick={close}>取消</button><button type="submit" className="button primary">保存事件</button></>}
        </div>
      </footer>
    </form>
  </Modal>;
}
