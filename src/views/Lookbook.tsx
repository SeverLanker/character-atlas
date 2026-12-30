import { useState } from "react";
import { Check, Copy, PencilLine, Plus, Search, Shirt, Star, Trash2 } from "lucide-react";
import { captureLook, changeLook, lookFields, wearing, type LookAction } from "../lookbook";
import { effectiveProfile, uid, type Character, type CharacterLook, type Version } from "../model";
import type { Update } from "../history";
import { ImageInput } from "../components/ImageInput";
import { Portrait } from "../components/Portrait";
import { Modal } from "./Modal";
import "../styles/lookbook.css";

interface Props {
  character: Character;
  version: Version;
  hidden: boolean;
  setLibrary: (update: Update, checkpoint: boolean, whenLocked: "reject") => void;
  upload: (file: File) => Promise<string>;
  onClose: () => void;
  onApplied: (message: string) => void;
}
const fields = Object.keys(lookFields) as (keyof typeof lookFields)[];
type Draft = { base: Character; value: CharacterLook; editing: boolean; dirty: boolean };

export default function Lookbook({ character, version, hidden, setLibrary, upload, onClose, onApplied }: Props) {
  const profile = effectiveProfile(version, hidden);
  const looks = (character.looks ?? []).filter(l => l.secret === hidden);
  const current = looks.find(l => wearing(profile, l));
  const [selection, select] = useState(current?.id ?? "");
  const [query, search] = useState("");
  const [starred, filter] = useState(false);
  const [draft, setDraft] = useState<Draft>();
  const [busy, setBusy] = useState(false);
  const [discard, setDiscard] = useState(false);
  const [remove, setRemove] = useState<CharacterLook>();
  const [error, setError] = useState("");
  const visible = looks.filter(l => (!starred || l.favorite) && [l.name, ...fields.map(key => l[key])]
    .some(text => text.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())));
  const picked = visible.find(l => l.id === selection) ?? visible[0];
  const applied = picked && wearing(profile, picked);
  const canInherit = hidden && (version.secret.overrides.portrait !== undefined || !!version.secret.overrides.look);
  function commit(action: LookAction, base = character) {
    try {
      setLibrary(lib => changeLook(lib, base, version.id, hidden, action), true, "reject");
      setError(""); setRemove(undefined);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "未能保存造型");
      return false;
    }
  }
  function start(value: CharacterLook, editing = false) {
    setDraft({ value, editing, dirty: false, base: character });
    setError(""); setDiscard(false); setRemove(undefined);
  }
  function patch(changes: Partial<CharacterLook>) {
    setDraft(previous => previous && ({ ...previous, value: { ...previous.value, ...changes }, dirty: true }));
    setError(""); setDiscard(false);
  }
  function close() {
    if (busy) return;
    if (remove) setRemove(undefined);
    else if (draft?.dirty) setDiscard(!discard);
    else if (draft) { setDraft(undefined); setError(""); }
    else onClose();
  }
  function save(apply: boolean) {
    if (!draft || busy) return;
    const look = draft.value;
    if (!commit({ type: draft.editing ? "edit" : "add", look, apply }, draft.base)) return;
    select(look.id); search(""); filter(false); setDraft(undefined);
    if (apply) onApplied(hidden ? "已保存并应用秘密造型" : "已保存并应用「" + look.name.trim() + "」");
  }
  const sources = new Map<string, string>();
  if (profile.portrait) sources.set(profile.portrait, "当前立绘");
  for (const photo of profile.gallery) if (photo.image && !sources.has(photo.image))
    sources.set(photo.image, "影像集 · " + (photo.caption || "未命名"));
  for (const v of character.versions) {
    if (hidden && !v.secret.enabled) continue;
    const ref = effectiveProfile(v, hidden).portrait;
    if (ref && !sources.has(ref)) sources.set(ref, "版本 · " + v.name);
  }

  return <Modal title="角色造型库" className="lookbook" onClose={close}>
    <div className="look-context">
      <span>{hidden ? "秘密身份" : "公开档案"} · {profile.basics.name || character.name} / {version.name}</span>
      <span>当前造型 · <strong>{profile.look?.name ?? "未指定"}</strong></span>
    </div>
    {error && <div className="look-warning" role="alert">{error}</div>}
    {draft ? <form className="look-edit" onSubmit={e => { e.preventDefault(); save(false); }}>
      <div className="look-edit-body">
        <section>
          <h3>{draft.editing ? "编辑造型" : "新建造型"}</h3>
          <ImageInput value={draft.value.portrait} portraitFiles
            onUpload={async file => {
              setBusy(true);
              try { return await upload(file); } finally { setBusy(false); }
            }} onChange={portrait => patch({ portrait })}/>
          {!!sources.size && <label>已有图像
            <select value={sources.has(draft.value.portrait) ? draft.value.portrait : ""} disabled={busy}
              onChange={e => patch({ portrait: e.target.value })}>
              <option value="" disabled>从影像集或其他版本选择</option>
              {[...sources].map(([ref, title]) => <option key={ref} value={ref}>{title}</option>)}
            </select>
          </label>}
          <small>没有配图时，应用造型会保留当前立绘。</small>
        </section>
        <section>
          <label>造型名称<input autoFocus required maxLength={100} value={draft.value.name} placeholder="例如，雨夜行装" onChange={e => patch({ name: e.target.value })}/></label>
          {fields.map(key => <label key={key}>{lookFields[key]}
            {key === "occasion" ? <input value={draft.value[key]} maxLength={100} placeholder="日常、典礼、旅行…" onChange={e => patch({ occasion: e.target.value })}/> :
              <textarea rows={key === "outfit" ? 3 : 2} maxLength={2000} value={draft.value[key]} onChange={e => patch({ [key]: e.target.value })}/>}
          </label>)}
        </section>
      </div>
      {/* Remount when swapping actions so the browser cannot submit a reused button. */}
      <footer key={discard ? "confirm" : "save"} className="look-controls">
        {discard ? <>
          <span role="alert">放弃未保存的造型？</span>
          <button autoFocus className="button" type="button" onClick={e => { e.preventDefault(); setDiscard(false); }}>继续编辑</button>
          <button className="button danger-button" type="button" onClick={() => { setDraft(undefined); setDiscard(false); setError(""); }}>放弃修改</button>
        </> : <>
          <button className="text-button" type="button" disabled={busy} onClick={close}>取消</button>
          <button className="button" type="submit" disabled={busy}>保存到造型库</button>
          <button className="button primary" type="button" disabled={busy || !draft.value.name.trim()} onClick={() => save(true)}>保存并应用</button>
        </>}
      </footer>
    </form> : <>
      <div className="look-tools">
        <label><Search size={15}/><input type="search" aria-label="搜索造型" placeholder="搜索造型、场合或服饰…" value={query} onChange={e => { search(e.target.value); setRemove(undefined); }}/></label>
        <button className="button small" aria-pressed={starred} onClick={() => { filter(!starred); setRemove(undefined); }}><Star size={14} fill={starred ? "currentColor" : "none"}/>只看收藏</button>
        <button className="button small" onClick={() => start(captureLook(profile, hidden, version.name))}>收录当前造型</button>
        <button className="button primary small" onClick={() => start(captureLook({ ...profile, look: undefined, portrait: "" }, hidden))}><Plus size={15}/>新建造型</button>
      </div>
      <div className="look-main">
        <div className="look-list" aria-label="已收录造型">
          <small>共 {visible.length} 套 · {hidden ? "仅秘密身份可用" : "跨剧情版本共用"}</small>
          {visible.map(l => <button className="look-card" key={l.id} aria-pressed={l === picked}
            onClick={() => { select(l.id); setRemove(undefined); setError(""); }}>
            {l.portrait ? <Portrait image={l.portrait} paused/> : <Shirt size={22}/>}
            <span><strong>{l.name}</strong><small>{l.occasion || "未设场合"}</small></span>
            {l.favorite && <Star size={13} fill="currentColor"/>}
            {wearing(profile, l) && <Check size={15} aria-label="当前造型"/>}
          </button>)}
          {!visible.length && <p>{looks.length ? "没有匹配的造型。" : "从当前立绘开始，或新建一套造型。"}</p>}
        </div>
        <div className="look-hero">
          {(picked?.portrait || profile.portrait) ? <Portrait image={picked?.portrait || profile.portrait}/> : <Shirt size={68} strokeWidth={1}/>}
          <span>{picked?.portrait ? "造型预览" : "当前立绘"}</span>
        </div>
        <section key={picked?.id} className="look-info">
          {picked ? <>
            <div className="look-line">
              <small>{applied ? "当前造型" : "造型详情"}</small>
              <button className="icon-button" aria-pressed={picked.favorite} aria-label={picked.favorite ? "取消收藏造型" : "收藏造型"}
                onClick={() => commit({ type: "favorite", id: picked.id })}><Star size={18} fill={picked.favorite ? "currentColor" : "none"}/></button>
            </div>
            <h3>{picked.name}</h3>
            {fields.map(key => picked[key] && <div key={key}><small>{lookFields[key]}</small><p>{picked[key]}</p></div>)}
            {!picked.portrait && <small>这套造型沿用当前立绘。</small>}
            <div className="look-buttons">
              <button className="button small" onClick={() => start(picked, true)}><PencilLine size={13}/>编辑造型</button>
              <button className="button small" onClick={() => start({ ...picked, id: uid(), favorite: false, name: picked.name.slice(0, 95) + " · 副本" })}><Copy size={13}/>复制</button>
              <button className="icon-button" aria-label="删除造型" onClick={() => setRemove(picked)}><Trash2 size={15}/></button>
            </div>
          </> : !looks.length ? <>
            <small>角色造型库</small>
            <h3>为{profile.basics.name || character.name}收录第一套造型</h3>
            <p>记录服装、发型与妆容、配饰，配上立绘，或先写下搭配想法。</p>
            <p>同一套造型可用于多个剧情版本。应用后，当前版本会保留当时的样子。</p>
          </> : <p>试试其他关键词或取消收藏筛选。</p>}
        </section>
      </div>
      <footer className="look-controls">
        {remove && remove === picked ? <>
          <span role="alert">从库中删除「{remove.name}」？已应用的版本会保留原样。</span>
          <button className="button" onClick={close}>取消</button>
          <button className="button danger-button" onClick={() => commit({ type: "delete", id: remove.id })}>确认删除造型</button>
        </> : <>
          <span>{hidden ? "仅应用于当前版本的秘密身份。沿用公开造型会移除当前秘密立绘和说明。" : "仅应用于当前版本及沿用它的身份。换图时，未收录的原立绘会自动保留。"}</span>
          {canInherit ? <button className="button small" onClick={() => commit({ type: "inherit" }) && onApplied("已沿用公开造型")}>沿用公开造型</button>
            : profile.look && !hidden && <button className="text-button" onClick={() => commit({ type: "clear" }) && onApplied("已清除说明，立绘保留")}>清除造型说明</button>}
          {picked && <button className="button primary" disabled={applied}
            onClick={() => commit({ type: "apply", id: picked.id }) && onApplied(hidden ? "已应用秘密造型" : "已应用「" + picked.name + "」")}>
            <Check size={16}/>{applied ? "已应用" : "应用到当前版本"}
          </button>}
        </>}
      </footer>
    </>}
  </Modal>;
}
