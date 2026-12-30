import { lazy, Suspense, useEffect, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import {
  ArrowRight,
  ContactRound,
  HeartPulse,
  Image as ImageIcon,
  Maximize2,
  Pause,
  Play,
  Smile,
  Shirt,
  Sparkles,
  UserRound,
} from "lucide-react";
import {
  defaultVersion,
  visibleBasic,
  type Character,
  type Profile,
  type Secret,
  type Version,
} from "../model";
import type { CharacterDocument } from "../documents";
import {
  effectivePortraitLiving,
  portraitMediaKind,
  readPortraitAmbientMode,
  secretDefaultExpression,
  writePortraitAmbientMode,
  type MavatarExpressionId,
  type MavatarLightingPresetId,
  type PortraitAmbientMode,
} from "../portrait-media";
import { Portrait } from "./Portrait";
import type { MavatarReadyInfo } from "./MavatarPlayer";
import { hasOriginalDiagram } from "../anatomy";
import { useAtlas } from "./AtlasContext";
import { BodyArtwork } from "./BodyArtwork";
import { BodyDiagram } from "./BodyDiagram";

const KomaPlayer = lazy(() => import("./KomaPlayer").then((module) => ({ default: module.KomaPlayer })));
const MavatarPlayer = lazy(() => import("./MavatarPlayer").then((module) => ({ default: module.MavatarPlayer })));
const MavatarControlDeck = lazy(() => import("./MavatarPlayer").then((module) => ({ default: module.MavatarControlDeck })));
const DeskDocuments = lazy(() => import("./DeskDocuments").then((module) => ({ default: module.DeskDocuments })));
const AnatomyPlate = lazy(() => import("./AnatomyPlate").then((module) => ({ default: module.AnatomyPlate })));

export type VisualPlateMode = "portrait" | "desk" | "body" | "gallery";

/** 目录页左侧 42% 全高艺术书封海报 */
export function DirectoryCoverStage({
  character,
  index,
  total,
  onEnter,
}: {
  character: Character | undefined;
  index: number;
  total: number;
  onEnter: (c: Character) => void;
}) {
  if (!character) {
    return (
      <aside className="visual-stage directory-visual-stage" aria-label="画册封面预览">
        <div className="plate-topbar">
          <span>CHARACTER ATLAS</span>
          <span>PRIVATE ARCHIVE</span>
        </div>
        <div className="plate-canvas plate-empty-state">
          <span className="plate-seal-mark">叙</span>
          <h2>等待翻开的第一册</h2>
          <p>点击右侧「创建角色」，在书房里落下第一个名字。</p>
        </div>
      </aside>
    );
  }

  const version = defaultVersion(character);
  const profile = version.profile;
  const displayName = visibleBasic(profile, "name")
    ? profile.basics.name || character.name
    : character.name;
  const displayCode = visibleBasic(profile, "code") ? profile.basics.code : "";
  const occupation = visibleBasic(profile, "occupation")
    ? profile.basics.occupation
    : "";

  return (
    <aside className="visual-stage directory-visual-stage" aria-label="画册封面预览">
      <div className="plate-topbar">
        <span>{displayCode ? `PLATE · ${displayCode}` : `PLATE · ${String(index + 1).padStart(2, "0")}`}</span>
        <span>
          {character.collection || "未分类"} · {String(index + 1).padStart(2, "0")}/{String(total).padStart(2, "0")}
        </span>
      </div>
      <div className="plate-canvas">
        <div className="artbook-poster">
          <div
            className="poster-art-frame"
            onClick={() => onEnter(character)}
            role="presentation"
          >
            <span className="plate-corner tl" aria-hidden="true" />
            <span className="plate-corner tr" aria-hidden="true" />
            <span className="plate-corner bl" aria-hidden="true" />
            <span className="plate-corner br" aria-hidden="true" />
            <div className="vertical-name-seal" aria-hidden="true">
              {displayName.split(/\s*\/\s*/)[0].slice(0, 6)}
            </div>
            <Portrait image={profile.portrait} className="poster-portrait" />
          </div>
          <div className="poster-colophon">
            <div className="poster-title-row">
              <div className="poster-title">{displayName}</div>
              {occupation && <span className="artbook-stamp accent">{occupation}</span>}
            </div>
            {(profile.quote || profile.summary) && (
              <p className="poster-quote">
                {(profile.quote || profile.summary).replace(/\n/g, " ")}
              </p>
            )}
            <div className="poster-footer">
              <span>
                {version.name} · {character.versions.length} 段篇章
              </span>
              <button
                type="button"
                className="button primary small"
                onClick={() => onEnter(character)}
              >
                翻开设定册
                <ArrowRight size={13} />
              </button>
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}

/** 角色设定册左侧 42% 恒定视觉画幅台（立绘 / 桌面证件 / 人体图谱 / 影像集） */
export function DossierVisualStage({
  character,
  version,
  profile,
  secret,
  hidden,
  mode,
  onModeChange,
  documents,
  pickedDocId,
  onPickupDoc,
  onOpenWalletManager,
  onOpenLooks,
  onReveal,
  onPreview,
  komaPreview,
  selectedBodyArea,
  onSelectBodyArea,
}: {
  character: Character;
  version: Version;
  profile: Profile;
  secret: Secret;
  hidden: boolean;
  mode: VisualPlateMode;
  onModeChange: (m: VisualPlateMode) => void;
  documents: CharacterDocument[];
  pickedDocId: string | null;
  onPickupDoc: (id: string) => void;
  onOpenWalletManager: () => void;
  onOpenLooks?: () => void;
  onReveal?: () => void;
  onPreview: (ref: string, caption: string) => void;
  komaPreview?: HTMLDivElement | null;
  selectedBodyArea: string;
  onSelectBodyArea: (area: string) => void;
}) {
  const atlas = useAtlas();
  const [ambient, setAmbient] = useState<PortraitAmbientMode>(() =>
    readPortraitAmbientMode(),
  );
  const [videoPaused, setVideoPaused] = useState(false);
  const [galleryIdx, setGalleryIdx] = useState(0);
  const [mavatarExpr, setMavatarExpr] = useState<MavatarExpressionId>(() =>
    hidden ? secretDefaultExpression(secret.theme) : "neutral",
  );
  const [mavatarLighting, setMavatarLighting] = useState<MavatarLightingPresetId>("off");
  const [mavatarOverlays, setMavatarOverlays] = useState<MavatarReadyInfo["overlays"]>([]);
  const [activeOverlays, setActiveOverlays] = useState<string[]>([]);
  const [mavatarMotions, setMavatarMotions] = useState<MavatarReadyInfo["motions"]>([]);
  const [activeMotionId, setActiveMotionId] = useState<string | null>(null);
  const [hasMavatarReactions, setHasMavatarReactions] = useState(false);
  const mavatarReactionRef = useRef<(() => void) | null>(null);
  const mavatarPlayMotionRef = useRef<((id: string) => void) | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  const mediaKind = portraitMediaKind(profile.portrait);
  const isKoma = mediaKind === "komarig";
  const isMavatar = mediaKind === "mavatar";
  const isRigged = isMavatar || isKoma;
  const living = effectivePortraitLiving(ambient) && mediaKind !== "empty";

  // Sync default expression when toggling secret dossier or switching portrait asset.
  useEffect(() => {
    if (!isMavatar) return;
    setMavatarExpr(hidden ? secretDefaultExpression(secret.theme) : "neutral");
  }, [hidden, secret.theme, profile.portrait, isMavatar]);

  useEffect(() => {
    setMavatarOverlays([]);
    setActiveOverlays([]);
    setMavatarMotions([]);
    setActiveMotionId(null);
    setHasMavatarReactions(false);
  }, [profile.portrait]);

  function toggleOverlay(name: string) {
    setActiveOverlays((current) =>
      current.includes(name) ? current.filter((item) => item !== name) : [...current, name],
    );
  }
  const displayName = visibleBasic(profile, "name")
    ? profile.basics.name || character.name
    : character.name;
  const displayCode = visibleBasic(profile, "code") ? profile.basics.code : "";
  const galleryItems = profile.gallery.filter((g) => g.image);
  const activeGallery = galleryItems[galleryIdx] ?? galleryItems[0];

  function toggleAmbient() {
    const next: PortraitAmbientMode = ambient === "living" ? "static" : "living";
    setAmbient(next);
    writePortraitAmbientMode(next);
  }

  function onPortraitMove(e: MouseEvent<HTMLDivElement>) {
    if (!living || isRigged || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    stageRef.current.style.setProperty("--px", `${nx * 8}px`);
    stageRef.current.style.setProperty("--py", `${ny * 6}px`);
    stageRef.current.style.setProperty("--rx", `${-ny * 3.5}deg`);
    stageRef.current.style.setProperty("--ry", `${nx * 4.5}deg`);
  }

  function onPortraitLeave() {
    if (!stageRef.current) return;
    stageRef.current.style.setProperty("--px", "0px");
    stageRef.current.style.setProperty("--py", "0px");
    stageRef.current.style.setProperty("--rx", "0deg");
    stageRef.current.style.setProperty("--ry", "0deg");
  }

  const modeLabel: Record<VisualPlateMode, string> = {
    portrait:
      isRigged
        ? "2D 网格动态立绘"
        : mediaKind === "video"
          ? "动态视频立绘"
          : mediaKind === "gif"
            ? "GIF 动态立绘"
            : "画幅立绘",
    desk: "桌面散落证件",
    body: "身体状态图谱",
    gallery: "影像剪贴集",
  };

  return (
    <aside className="visual-stage dossier-visual-stage" aria-label="角色视觉画幅台">
      <div className="plate-topbar">
        <span>
          {hidden ? "RESTRICTED" : "VISUAL STAGE"}
          {displayCode ? ` · ${displayCode}` : ""}
        </span>
        {onOpenLooks && mode === "portrait" ? <button type="button" className="plate-mini-btn look-trigger" onClick={onOpenLooks}
          aria-label="角色造型库" title={profile.look?.name ?? "角色造型库"}>
          <Shirt size={14}/>造型库{profile.look && <span> · {profile.look.name}</span>}
        </button> : <span>{modeLabel[mode]}</span>}
      </div>

      <div className="plate-canvas">
        {mode === "portrait" && (
          <div className="artbook-poster dossier-poster">
            <div className="portrait-media-toolbar">
              <span className="portrait-kind-pill">
                <Sparkles size={11} />
                {mediaKind === "video"
                  ? "视频循环"
                  : mediaKind === "gif"
                    ? "GIF 动图"
                    : isRigged
                      ? "2D 网格立绘"
                      : living
                        ? "灵动呼吸"
                        : "静态画幅"}
              </span>
              <div className="portrait-media-actions">
                {isMavatar && hasMavatarReactions && (
                  <button
                    type="button"
                    className="plate-mini-btn"
                    onClick={() => mavatarReactionRef.current?.()}
                    title="播放一次互动小动作"
                  >
                    <Smile size={11} />
                    <span>互动</span>
                  </button>
                )}
                {isRigged && (
                  <button
                    type="button"
                    className="plate-mini-btn"
                    onClick={() => onPreview(profile.portrait, `${displayName}的动态立绘`)}
                    title="放大预览动态立绘"
                  >
                    <Maximize2 size={11} />
                    <span>放大</span>
                  </button>
                )}
                {mediaKind === "video" ? (
                  <button
                    type="button"
                    className="plate-mini-btn"
                    onClick={() => setVideoPaused((p) => !p)}
                  >
                    {videoPaused ? <Play size={11} /> : <Pause size={11} />}
                    <span>{videoPaused ? "播放" : "暂停"}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className={`plate-mini-btn${ambient === "living" ? " active" : ""}`}
                    onClick={toggleAmbient}
                    title={
                      isRigged
                        ? "切换网格呼吸、眨眼与视线跟随（受减弱动效设置约束）"
                        : "切换单图轻呼吸与鼠标微视差（受减弱动效设置约束）"
                    }
                  >
                    <span>{ambient === "living" ? "灵动开" : "静态"}</span>
                  </button>
                )}
              </div>
            </div>

            <div
              ref={stageRef}
              className={`poster-art-frame dossier-portrait-frame${living && !isRigged ? " is-living" : ""}${isRigged ? " is-mavatar" : ""}`}
              style={{ "--px": "0px", "--py": "0px", "--rx": "0deg", "--ry": "0deg" } as CSSProperties}
              onMouseMove={onPortraitMove}
              onMouseLeave={onPortraitLeave}
              onClick={() => {
                if (secret.enabled && secret.trigger === "portrait" && onReveal) {
                  onReveal();
                } else if (!isMavatar && profile.portrait) {
                  onPreview(profile.portrait, `${displayName}的立绘`);
                }
              }}
            >
              <span className="plate-corner tl" aria-hidden="true" />
              <span className="plate-corner tr" aria-hidden="true" />
              <span className="plate-corner bl" aria-hidden="true" />
              <span className="plate-corner br" aria-hidden="true" />
              <div className="vertical-name-seal" aria-hidden="true">
                {displayName.split(/\s*\/\s*/)[0].slice(0, 6)}
              </div>
              {isKoma ? (
                <Suspense fallback={<p role="status">正在打开立绘…</p>}>
                  <KomaPlayer key={profile.portrait} assetRef={profile.portrait} living={ambient === "living"}
                    label={displayName} previewHost={komaPreview} />
                </Suspense>
              ) : isMavatar ? (
                <Suspense fallback={<p role="status">正在打开立绘…</p>}>
                  <MavatarPlayer
                    assetRef={profile.portrait}
                    living={living}
                    expression={mavatarExpr}
                    lightingPreset={mavatarLighting}
                    activeOverlays={activeOverlays}
                    label={`${displayName}的 2D 网格动态立绘`}
                    disableClickReaction={Boolean(secret.enabled && secret.trigger === "portrait" && onReveal)}
                    reactionTriggerRef={mavatarReactionRef}
                    playMotionRef={mavatarPlayMotionRef}
                    onActiveMotionChange={setActiveMotionId}
                    onReady={(info) => {
                      setMavatarOverlays(info.overlays);
                      setMavatarMotions(info.motions);
                      setHasMavatarReactions(info.hasReactions);
                    }}
                  />
                </Suspense>
              ) : (
                <div className="living-portrait-layer">
                  <Portrait
                    image={profile.portrait}
                    className="poster-portrait"
                    paused={videoPaused}
                  />
                </div>
              )}
            </div>

            {isMavatar && (
              <Suspense fallback={null}>
                <MavatarControlDeck
                  expression={mavatarExpr}
                  onExpressionChange={setMavatarExpr}
                  lighting={mavatarLighting}
                  onLightingChange={setMavatarLighting}
                  overlays={mavatarOverlays}
                  activeOverlays={activeOverlays}
                  onToggleOverlay={toggleOverlay}
                  motions={mavatarMotions}
                  activeMotionId={activeMotionId}
                  onPlayMotion={(id) => mavatarPlayMotionRef.current?.(id)}
                />
              </Suspense>
            )}

            <div className="poster-colophon">
              <div className="poster-title-row">
                <div className="poster-title">{displayName}</div>
                <span className={`artbook-stamp${hidden ? " red" : " accent"}`}>
                  {hidden ? secret.label || "秘密档案" : version.name}
                </span>
              </div>
              {visibleBasic(profile, "occupation") && (
                <div className="poster-role">
                  {profile.basics.occupation || "身份待记录"}
                  {profile.basics.affiliation ? ` · ${profile.basics.affiliation}` : ""}
                </div>
              )}
              {profile.quote && (
                <p className="poster-quote">{profile.quote.replace(/\n/g, " ")}</p>
              )}
            </div>
          </div>
        )}

        {mode === "desk" && (
          <Suspense fallback={<p role="status">正在打开桌面证件…</p>}>
            <DeskDocuments
              documents={documents}
              secret={secret}
              hidden={hidden}
              pickedId={pickedDocId}
              onPickup={onPickupDoc}
              onOpenManager={onOpenWalletManager}
            />
          </Suspense>
        )}

        {mode === "body" && (
          <div className="stage-body-plate">
            <div className="stage-body-head">
              <span>ANATOMICAL PLATE</span>
              {atlas && <button type="button" className="plate-mini-btn atlas-swap" onClick={() => {
                atlas.switchPlate(); onSelectBodyArea("全部");
              }}>{atlas.enabled ? "返回原图" : "分层图谱"}</button>}
              {(atlas?.selected || (selectedBodyArea && selectedBodyArea !== "全部")) && (
                <button
                  type="button"
                  className="plate-mini-btn active"
                  onClick={() => { atlas?.select(); onSelectBodyArea("全部"); }}
                >
                  {atlas?.record && !atlas.filter ? "解除定位" : "清除部位筛选"}
                </button>
              )}
            </div>
            <div className="stage-body-canvas">
              {atlas?.enabled ? <Suspense fallback={<p role="status">正在打开分层图谱…</p>}><AnatomyPlate profile={profile}/></Suspense> : hasOriginalDiagram(profile) ? (
                <BodyDiagram
                  body={profile.body}
                  images={profile.bodyImages}
                  conditions={profile.conditions}
                  active={selectedBodyArea || "全部"}
                  onSelect={onSelectBodyArea}
                />
              ) : (
                <BodyArtwork
                  conditions={profile.conditions}
                  active={selectedBodyArea || "全部"}
                  onSelect={onSelectBodyArea}
                />
              )}
            </div>
          </div>
        )}

        {mode === "gallery" && (
          <div className="artbook-poster gallery-plate-card">
            {activeGallery ? (
              <>
                <div
                  className="poster-art-frame"
                  onClick={() =>
                    onPreview(activeGallery.image, activeGallery.caption || "设定图")
                  }
                >
                  <span className="plate-corner tl" aria-hidden="true" />
                  <span className="plate-corner tr" aria-hidden="true" />
                  <span className="plate-corner bl" aria-hidden="true" />
                  <span className="plate-corner br" aria-hidden="true" />
                  <Portrait image={activeGallery.image} className="poster-portrait" />
                </div>
                <div className="poster-colophon">
                  <div className="poster-title-row">
                    <strong className="gallery-plate-caption">
                      {activeGallery.caption || "无题图版"}
                    </strong>
                    <span className="artbook-stamp">
                      {galleryIdx + 1} / {galleryItems.length}
                    </span>
                  </div>
                  {galleryItems.length > 1 && (
                    <div className="gallery-filmstrip">
                      {galleryItems.map((item, idx) => (
                        <button
                          key={item.id}
                          type="button"
                          className={`filmstrip-thumb${idx === galleryIdx ? " active" : ""}`}
                          onClick={() => setGalleryIdx(idx)}
                          aria-label={`查看图版 ${idx + 1}`}
                        >
                          <Portrait image={item.image} />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="plate-empty-state">
                <ImageIcon size={28} strokeWidth={1.3} />
                <p>尚未添加设定图与影像</p>
                <span>打开编辑抽屉 → 收藏与影像即可上传。</span>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="plate-switcher" role="tablist" aria-label="左侧视觉画幅模式">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "portrait"}
          className={`plate-mode-btn${mode === "portrait" ? " active" : ""}`}
          onClick={() => onModeChange("portrait")}
        >
          <UserRound size={14} />
          <span>动态立绘</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "desk"}
          className={`plate-mode-btn${mode === "desk" ? " active" : ""}`}
          onClick={() => onModeChange("desk")}
        >
          <ContactRound size={14} />
          <span>桌面证件 ({documents.length})</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "body"}
          className={`plate-mode-btn${mode === "body" ? " active" : ""}`}
          onClick={() => onModeChange("body")}
        >
          <HeartPulse size={14} />
          <span>人体图谱</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "gallery"}
          className={`plate-mode-btn${mode === "gallery" ? " active" : ""}`}
          onClick={() => onModeChange("gallery")}
        >
          <ImageIcon size={14} />
          <span>影像集</span>
        </button>
      </div>
    </aside>
  );
}
