import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useAtlas } from "./AtlasContext";
import { categories, details, hasOriginalDiagram, locate, partLabel, targets } from "../anatomy";
import { BodyDiagram } from "./BodyDiagram";
import { BodyArtwork } from "./BodyArtwork";
import { areaMatches, bodyRegionAreas } from "../body";
import { documentTemplates, orderDocuments, type CharacterDocument } from "../documents";
import { Relationships } from "./Relationships";
import type { Character } from "../model";
import {
  Bandage, Cog, Fingerprint, Dna, Activity,
  ArrowUpRight,
  Bookmark,
  ContactRound,
  Flower2,
  HeartPulse,
  Package,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { basicLabels, visibleBasic, isProminentAbility, type Page, type Profile, type Skill } from "../model";
import {
  CocAttributes,
  CocSkills,
  CocVitals,
  ThresholdValue,
} from "./CocPanel";
import { useReadingTarget } from "./reading-target";
import { ReadingText } from "./ReadingView";
import { Portrait } from "./Portrait";
const AnatomyPlate = lazy(() => import("./AnatomyPlate").then((module) => ({ default: module.AnatomyPlate })));
const dash = (s: string) => s || "未记录";
function Empty({ text }: { text: string }) {
  return (
    <div className="empty-inline">
      <Bookmark size={24} strokeWidth={1} />
      <p>{text}</p>
      <span>点击「编辑档案」，写下属于这个角色的故事。</span>
    </div>
  );
}
function SectionHeading({
  n,
  title,
  en,
}: {
  n: string;
  title: string;
  en: string;
}) {
  return (
    <div className="section-heading">
      <span>{n}</span>
      <div>
        <small>{en}</small>
        <h2>{title}</h2>
      </div>
    </div>
  );
}
/** Shelf summary only; detailed independent documents live in DocumentWallet. */
export function IdentityCard({ profile, hidden }: { profile: Profile; hidden: boolean }) {
  return <div className="id-card shelf-identity-card">
    <div className="id-top"><Flower2 size={15} /><span>CHARACTER ATLAS</span><span>{hidden ? '秘密身份' : '角色身份'}</span></div>
    <div className="id-main">
      <Portrait image={profile.portrait} className="id-photo" />
      <div className="id-copy">
        {visibleBasic(profile, 'name') && <span className="id-name">{profile.basics.name || '未命名'}</span>}
        <div className="id-fields">{(['age', 'gender', 'occupation'] as const).filter(key => visibleBasic(profile, key)).map(key => <span key={key}>{key === 'occupation' ? '身份' : basicLabels[key]} <b>{dash(profile.basics[key])}</b></span>)}</div>
        {visibleBasic(profile, 'code') && <div className="id-number">{dash(profile.basics.code)}</div>}
      </div>
    </div>
  </div>;
}

function Archive({
  p,
  hidden,
  characters,
  currentId,
  onOpenCharacter,
  onPreview,
  onToggleSecret,
  inlineEdit = false,
  onPatch,
  documents = [],
  onPickupDoc,
}: {
  p: Profile;
  hidden: boolean;
  characters: Character[];
  currentId: string;
  onOpenCharacter?: (c: Character) => void;
  onPreview: (ref: string, caption: string) => void;
  onToggleSecret?: () => void;
  inlineEdit?: boolean;
  onPatch?: (patch: Partial<Profile>) => void;
  documents?: CharacterDocument[];
  onPickupDoc?: (id: string) => void;
}) {
  const orderedDocs = orderDocuments(documents);
  return (
    <>
      <section className={`paper-page${inlineEdit ? " is-inline-editing" : ""}`}>
        <div className="folio-top">
          <span>COMPLETE PERSONAL RECORD</span>
          <span>01 / DOSSIER</span>
        </div>
        <SectionHeading
          n="01"
          title={hidden ? "完整人员档案" : "详细档案"}
          en="THE PERSON BEHIND THE NAME"
        />
        {inlineEdit && (
          <div className="inline-edit-hint" role="note">
            页内轻编辑已开启：可直接修改下方引言、简介、外貌、性格与背景正文，左侧视觉画幅实时同步。
          </div>
        )}
        <div className="archive-identity">
          <Portrait image={p.portrait} onClick={p.portrait ? () => onPreview(p.portrait, `${p.basics.name || "角色"}的照片`) : undefined} label="放大角色照片" />
          <div>
            {visibleBasic(p, "code") && <small data-target="basics:code">{p.basics.code}</small>}
            {visibleBasic(p, "name") && <h3 data-target="basics:name" aria-label={p.basics.name}>{onToggleSecret ? <button className="text-button archive-name" onClick={onToggleSecret} title={hidden ? '点击返回公开档案' : '点击切换秘密档案'} aria-label={`${p.basics.name} · ${hidden ? '返回公开档案' : '切换秘密档案'}`}>{p.basics.name}</button> : p.basics.name}</h3>}
            {visibleBasic(p, "occupation") && (
              <p data-target="basics:occupation">{p.basics.occupation || "身份待记录"}</p>
            )}
          </div>
        </div>
        {inlineEdit && onPatch ? (
          <label className="inline-field-block">
            <span>扉页引言</span>
            <textarea
              className="inline-paper-textarea quote"
              rows={2}
              value={p.quote}
              placeholder="写下一句代表这个角色的话…"
              onChange={(e) => onPatch({ quote: e.target.value })}
            />
          </label>
        ) : (
          p.quote && <blockquote data-target="quote" className="archive-quote">{p.quote}</blockquote>
        )}
        {inlineEdit && onPatch ? (
          <label className="inline-field-block">
            <span>一句话简介</span>
            <input
              className="inline-paper-input"
              value={p.summary}
              placeholder="简短概述角色此刻的状态…"
              onChange={(e) => onPatch({ summary: e.target.value })}
            />
          </label>
        ) : (
          p.summary && <ReadingText target="summary" className="archive-summary" text={p.summary} />
        )}
        <div className="dossier-grid">
          {Object.entries(basicLabels)
            .filter(
              ([key]) =>
                key !== "name" &&
                key !== "occupation" &&
                key !== "code" &&
                visibleBasic(p, key as keyof typeof basicLabels),
            )
            .map(([key, label]) => (
              <div key={key} data-target={`basics:${key}`}>
                <span>{label}</span>
                <strong>
                  {dash(p.basics[key as keyof typeof basicLabels] ?? "")}
                </strong>
              </div>
            ))}
        </div>
        {p.customFields.length > 0 && (
          <div className="custom-fields">
            {p.customFields.map((f) => (
              <div key={f.id} data-target={`customFields:${f.id}`}>
                <span>{f.title}</span>
                <ReadingText target={`customFields:${f.id}`} text={f.text} />
              </div>
            ))}
          </div>
        )}
        {p.look && <div className="prose-block look-description" data-target="look">
          <small>当前造型{p.look.occasion && " · " + p.look.occasion}</small>
          <h3>{p.look.name}</h3>
          {[["服装", p.look.outfit], ["发型与妆容", p.look.hair], ["配饰", p.look.accessories]].map(([label, value]) =>
            value && <p key={label}><b>{label}</b> {value}</p>)}
        </div>}
        {(inlineEdit || p.display?.hideEmpty === false || p.appearance.trim()) && (
          <div className="prose-block">
            <small>APPEARANCE</small>
            <h3>外貌特征</h3>
            {inlineEdit && onPatch ? (
              <textarea
                className="inline-paper-textarea"
                rows={3}
                value={p.appearance}
                placeholder="记录发色、神态、衣着与细节…"
                onChange={(e) => onPatch({ appearance: e.target.value })}
              />
            ) : (
              <ReadingText target="appearance" text={p.appearance || "尚未记录。"} />
            )}
          </div>
        )}
        <div className="folio-bottom">
          <span>IDENTITY & APPEARANCE</span>
          <span>01</span>
        </div>
      </section>
      <section className={`paper-page${inlineEdit ? " is-inline-editing" : ""}`}>
        <div className="folio-top">
          <span>A HISTORY IN FRAGMENTS</span>
          <span>BACKGROUND</span>
        </div>
        {(inlineEdit || p.display?.hideEmpty === false || p.personality.trim()) && (
          <div className="prose-block first">
            <small>PERSONALITY</small>
            <h3>性格侧写</h3>
            {inlineEdit && onPatch ? (
              <textarea
                className="inline-paper-textarea"
                rows={3}
                value={p.personality}
                placeholder="写下性格、习惯与处事方式…"
                onChange={(e) => onPatch({ personality: e.target.value })}
              />
            ) : (
              <ReadingText target="personality" text={p.personality || "尚未记录。"} />
            )}
          </div>
        )}
        {(inlineEdit || p.display?.hideEmpty === false || p.background.trim()) && (
          <div className="prose-block">
            <small>BACKGROUND</small>
            <h3>背景故事</h3>
            {inlineEdit && onPatch ? (
              <textarea
                className="inline-paper-textarea"
                rows={6}
                value={p.background}
                placeholder="写下角色走过的往事与转折…"
                onChange={(e) => onPatch({ background: e.target.value })}
              />
            ) : (
              <ReadingText target="background" text={p.background || "故事等待被写下。"} />
            )}
          </div>
        )}
        {(p.display?.hideEmpty === false || p.events.length > 0) && (
          <div className="prose-block">
            <small>CHRONOLOGY</small>
            <h3>{hidden ? "事件记录" : "经历时间线"}</h3>
            <div className="timeline">
              {p.events.length ? (
                p.events.map((e) => (
                  <div key={e.id} data-target={`events:${e.id}`}>
                    <i />
                    <h4>{e.title}</h4>
                    <ReadingText target={`events:${e.id}`} text={e.text} />
                  </div>
                ))
              ) : (
                <p>暂无经历记录。</p>
              )}
            </div>
          </div>
        )}
        <Relationships items={p.relationships} characters={characters} currentId={currentId} onOpen={onOpenCharacter}/>
        {onPickupDoc && orderedDocs.length > 0 && (
          <div className="quick-desk-tray">
            <div>
              <strong>案头随身证件</strong>
              <small>点击直接无边框拿起把玩与翻转</small>
            </div>
            <div className="quick-desk-chips">
              {orderedDocs.map((doc) => (
                <button
                  key={doc.id}
                  type="button"
                  className="mini-doc-chip"
                  onClick={() => onPickupDoc(doc.id)}
                >
                  <ContactRound size={13} />
                  <span>{doc.title || documentTemplates[doc.type].name}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="folio-bottom">
          <span>PERSONAL HISTORY</span>
          <span>02</span>
        </div>
      </section>
    </>
  );
}
export function NarrativeAbilities({ skills }: { skills: Skill[] }) {
  const target = useReadingTarget();
  const found = skills.findIndex(s => target === `skills:${s.id}`);
  const [all, setAll] = useState(found >= 0);
  const [limit, setLimit] = useState(Math.max(6, found + 1));
  const rows = skills.filter((skill) => all || isProminentAbility(skill));
  const hiddenCount = skills.filter(skill => !isProminentAbility(skill)).length;
  return <div className="prose-block ability-reading">
    <small>ABILITIES</small>
    <h3>技能、法术与专长</h3>
    <div className="reading-section-tools">
      <p>展示 {Math.min(limit, rows.length)} / {rows.length} 项{!all && hiddenCount > 0 ? ` · 另有 ${hiddenCount} 项低阶或通用能力已收起` : ""}</p>
      {hiddenCount > 0 && <button className="button small" aria-pressed={all} onClick={() => { setAll(!all); setLimit(6); }}>{all ? "仅看精选能力" : `查看全部能力（${skills.length}）`}</button>}
    </div>
    <div className="reading-card-list">
    {rows.slice(0, limit).map((skill) => <article data-target={`skills:${skill.id}`} className="reading-card ability-card" key={skill.id}>
      <h4>{skill.title || "未命名能力"}</h4>
      <div className="ability-meta"><span>{({ skill: "技能", spell: "法术", specialty: "专长" })[skill.kind ?? "skill"]}</span>{skill.rank && <span>{skill.rank}</span>}{skill.featured && <span className="ability-featured">★ 重点</span>}</div>
      <details><summary>查看说明<span className="sr-only">：{skill.title || "未命名能力"}</span></summary><p>{skill.text || "暂无说明"}</p></details>
    </article>)}
    </div>
    {!rows.length && <p className="coc-help">{skills.length ? "暂无精选能力，可查看全部或在编辑时标记重点。" : "尚未记录能力，可在编辑档案时从条目库添加。"}</p>}
    {rows.length > limit && <button className="text-button" onClick={() => setLimit(limit + 6)}>再显示 6 项能力</button>}
  </div>;
}
function Skills({ p, hidden }: { p: Profile; hidden: boolean }) {
  return (
    <>
      <section className="paper-page">
        <div className="folio-top">
          <span>CAPABILITY ASSESSMENT</span>
          <span>02 / ABILITIES</span>
        </div>
        <SectionHeading
          n="02"
          title={hidden ? "能力评估" : "属性与技能"}
          en="CHARACTERISTICS & STATE"
        />
        <CocAttributes profile={p} />
        {p.attributes.length > 0 && (
          <div className="prose-block">
            <h3>自定义属性</h3>
            <div className="coc-attributes">
              {p.attributes.map((a) => (
                <div key={a.id} data-target={`attributes:${a.id}`}>
                  <span>{a.name}</span>
                  <ThresholdValue label={a.name} value={a.value} />
                </div>
              ))}
            </div>
          </div>
        )}
        {p.skills.length > 0 && (
          <NarrativeAbilities skills={p.skills} />
        )}
      </section>
      <section className="paper-page">
        <div className="folio-top">
          <span>SKILL REGISTER</span>
          <Sparkles size={16} />
        </div>
        <div className="subsection-intro">
          <small>CALL OF CTHULHU · 7TH EDITION</small>
          <h2>技能记录</h2>
        </div>
        <CocSkills profile={p} />
      </section>
    </>
  );
}
function Collection({
  p,
  hidden,
  onPreview,
}: {
  p: Profile;
  hidden: boolean;
  onPreview: (ref: string, caption: string) => void;
}) {
  return (
    <>
      <section className="paper-page">
        <div className="folio-top">
          <span>THINGS THEY KEEP</span>
          <span>03 / COLLECTION</span>
        </div>
        <SectionHeading
          n="03"
          title={hidden ? "物品登记" : "随身收藏"}
          en="OBJECTS WITH A STORY"
        />
        <div className="item-list">
          {p.items.length ? (
            p.items.map((item, i) => (
              <article key={item.id} data-target={`items:${item.id}`}>
                {item.image ? (
                  <Portrait
                    image={item.image}
                    onClick={() => onPreview(item.image, item.title)}
                    label={"查看 " + item.title}
                  />
                ) : (
                  <div className="item-symbol">
                    <Package size={27} strokeWidth={1} />
                  </div>
                )}
                <div>
                  <small>OBJECT {String(i + 1).padStart(2, "0")}</small>
                  <h3>{item.title}</h3>
                  <p>{item.text}</p>
                </div>
              </article>
            ))
          ) : (
            <Empty text="暂时没有收藏物品" />
          )}
        </div>
        <div className="folio-bottom">
          <span>PERSONAL EFFECTS</span>
          <span>05</span>
        </div>
      </section>
      <section className="paper-page">
        <div className="folio-top">
          <span>VISUAL ARCHIVE</span>
          <span>IMAGES & REFERENCES</span>
        </div>
        <div className="subsection-intro">
          <small>FRAGMENTS OF A LIFE</small>
          <h2>影像与设定</h2>
          <p>被留下的模样，与故事的其他切面。</p>
        </div>
        <div className="gallery-grid">
          {p.gallery.length ? (
            p.gallery.map((photo, i) => (
              <figure key={photo.id} data-target={`gallery:${photo.id}`}>
                <Portrait
                  image={photo.image}
                  onClick={() => onPreview(photo.image, photo.caption)}
                  label={"放大 " + photo.caption}
                />
                <figcaption>
                  <span>FIG. {String(i + 1).padStart(2, "0")}</span>
                  <p>{photo.caption || "未命名图片"}</p>
                  <ArrowUpRight size={14} />
                </figcaption>
              </figure>
            ))
          ) : (
            <Empty text="还没有影像资料" />
          )}
        </div>
        <div className="folio-bottom">
          <span>CHARACTER VISUALS</span>
          <span>06</span>
        </div>
      </section>
    </>
  );
}
const categoryIcons = { injury: Bandage, pathology: Activity, implant: Cog, mark: Fingerprint, trait: Dna };
const areas = ["全部", "头部", "躯干", "左臂", "右臂", "左腿", "右腿"];
function Status({
  p,
  hidden,
  externalArea,
  onExternalArea,
  hideFigure = false,
}: {
  p: Profile;
  hidden: boolean;
  externalArea?: string;
  onExternalArea?: (area: string) => void;
  hideFigure?: boolean;
}) {
  const atlas = useAtlas();
  const chip = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (atlas?.filter && window.innerWidth > 960) chip.current?.scrollIntoView?.({ block: "center" });
  }, [atlas?.filter]);
  const [localArea, setLocalArea] = useState("全部");
  const area = externalArea ?? localArea;
  const setArea = (next: string) => {
    atlas?.select();
    setLocalArea(next);
    onExternalArea?.(next);
  };
  const [query, setQuery] = useState("");
  const availableAreas = [...new Set([...areas, ...bodyRegionAreas, ...p.conditions.map((c) => c.area).filter(Boolean)])];
  const selectedArea = availableAreas.includes(area) ? area : "全部";
  const search = query.trim().toLocaleLowerCase();
  const rows = p.conditions.filter(
    (c) => (atlas?.filter ? targets(c, atlas.filter) : areaMatches(c.area, selectedArea)) &&
      (!search || `${c.title} ${c.text} ${c.area} ${details(c)}`.toLocaleLowerCase().includes(search)),
  );
  return (
    <>
      {!hideFigure && (
      <section className="paper-page">
        <div className="folio-top">
          <span>PHYSICAL CONDITION</span>
          <span>04 / CONDITION</span>
        </div>
        <SectionHeading
          n="04"
          title={hidden ? "医疗与监测记录" : "身体状态"}
          en="A MOMENT IN THE STORY"
        />
        <div className="body-map-wrap">
          {atlas?.enabled ? <Suspense fallback={<p role="status">正在打开分层图谱…</p>}><AnatomyPlate profile={p}/></Suspense> : hasOriginalDiagram(p)
            ? <BodyDiagram body={p.body} images={p.bodyImages} conditions={p.conditions} active={selectedArea} onSelect={setArea} />
            : <BodyArtwork active={selectedArea} onSelect={setArea} conditions={p.conditions} />}
        </div>
        <div className="status-footnote">
          <HeartPulse size={16} />
          <span>由作者记录 · 随当前剧情版本保存<br />编辑档案 → 身体图，可选择分层手稿、图片、3D 或 SVG</span>
        </div>
        <div className="folio-bottom">
          <span>BODY STUDY / MANUAL RECORD</span>
          <span>07</span>
        </div>
      </section>
      )}
      <section className="paper-page">
        <div className="folio-top">
          <span>OBSERVATION NOTES</span>
          <span>{p.conditions.length} RECORDS</span>
        </div>
        <div className="subsection-intro">
          <small>CURRENT OBSERVATIONS</small>
          <h2>状态记录</h2>
          <p data-target="statusNote">{p.statusNote || "记录当前剧情阶段的伤势、特征与精神状态。"}</p>
        </div>
        <CocVitals profile={p} />
        <label className="field">
          <span>搜索状态记录</span>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="标题、系统或记录内容" />
        </label>
        {atlas?.filter && <button ref={chip} className="atlas-chip" onClick={() => setArea("全部")}>
          {partLabel(atlas.filter)} · {rows.length} 条 ×
        </button>}
        <div className="area-filter">
          {availableAreas.map((a) => (
            <button
              key={a}
              className={!atlas?.filter && selectedArea === a ? "active" : ""}
              aria-pressed={selectedArea === a}
              onClick={() => setArea(a)}
            >
              {a}
            </button>
          ))}
        </div>
        <div className="condition-list">
          {rows.length ? (
            rows.map((c) => {
              const Icon = c.category ? categoryIcons[c.category] : c.severity === "danger" ? ShieldAlert : HeartPulse;
              const part = locate(c);
              const link = part && atlas && (atlas.enabled || c.partId);
              return <article key={c.id} data-target={`conditions:${c.id}`} className={"condition " + c.severity + (link ? " linked" : "")}
                onMouseEnter={() => { if (link) atlas.highlight(part, c); }}
                onMouseLeave={() => { if (link) atlas.highlight(); }}
                onClick={() => { if (link) atlas.select(part, c); }}>
                <span className="condition-icon">
                  <Icon size={17} />
                </span>
                <div>
                  <div>
                    <h3>{c.title}</h3>
                    <small>{c.area}{c.category && " · " + categories[c.category]}</small>
                    {link && <button type="button" className="atlas-link" aria-pressed={atlas.record === c.id}
                      onFocus={() => atlas.highlight(part, c)} onBlur={() => atlas.highlight()}>
                      {partLabel(part)} ↗</button>}
                  </div>
                  {c.summary && <strong className="atlas-summary">{c.summary}</strong>}
                  <p>{c.text}</p>
                  {c.integrity && <div className="atlas-bar">
                    <span>{c.integrity.label || "完好度"} {c.integrity.current} / {c.integrity.max}</span>
                    <meter aria-label={c.integrity.label || "完好度"} min={0} max={c.integrity.max} value={c.integrity.current}/>
                  </div>}
                  {(c.recordedAt || c.tags?.length) && <small className="atlas-notes">{[c.recordedAt, ...(c.tags ?? [])].filter(Boolean).join(" · ")}</small>}
                  <span className="severity-label">
                    {c.severity === "stable"
                      ? "状态稳定"
                      : c.severity === "notice"
                        ? "需要关注"
                        : "重点观察"}
                  </span>
                </div>
              </article>;
            })
          ) : (
            <Empty
              text={search ? "没有匹配的状态记录" : !atlas?.filter && selectedArea === "全部" ? "尚未记录身体状态" : "这个部位暂无记录"}
            />
          )}
        </div>
        <div className="folio-bottom">
          <span>STATE AT THIS CHAPTER</span>
          <span>08</span>
        </div>
      </section>
    </>
  );
}
export function BookPages({
  characters = [], currentId = "", onOpenCharacter, onToggleSecret,
  page,
  profile,
  hidden,
  onPreview,
  inlineEdit = false,
  onPatch,
  documents,
  onPickupDoc,
  selectedBodyArea,
  onSelectBodyArea,
  hideBodyFigure = false,
}: {
  characters?: Character[]; currentId?: string; onOpenCharacter?: (c: Character) => void; onToggleSecret?: () => void;
  page: Page;
  profile: Profile;
  hidden: boolean;
  onPreview: (ref: string, caption: string) => void;
  inlineEdit?: boolean;
  onPatch?: (patch: Partial<Profile>) => void;
  documents?: CharacterDocument[];
  onPickupDoc?: (id: string) => void;
  selectedBodyArea?: string;
  onSelectBodyArea?: (area: string) => void;
  hideBodyFigure?: boolean;
}) {
  switch (page) {
    case "archive":
      return (
        <Archive
          p={profile}
          hidden={hidden}
          characters={characters}
          currentId={currentId}
          onOpenCharacter={onOpenCharacter}
          onPreview={onPreview}
          onToggleSecret={onToggleSecret}
          inlineEdit={inlineEdit}
          onPatch={onPatch}
          documents={documents}
          onPickupDoc={onPickupDoc}
        />
      );
    case "skills":
      return <Skills p={profile} hidden={hidden} />;
    case "collection":
      return <Collection p={profile} hidden={hidden} onPreview={onPreview} />;
    case "status":
      return (
        <Status
          p={profile}
          hidden={hidden}
          externalArea={selectedBodyArea}
          onExternalArea={onSelectBodyArea}
          hideFigure={hideBodyFigure}
        />
      );
  }
}
