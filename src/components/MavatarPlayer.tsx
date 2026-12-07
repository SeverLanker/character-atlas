import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MutableRefObject,
  type PointerEvent,
} from "react";
import { Sparkles, Sun, UserRound, Wand2, Smile } from "lucide-react";
import { readAsset } from "../storage";
import { reducedMotion } from "../motion";
import {
  MAVATAR_EXPRESSIONS,
  MAVATAR_LIGHTING_PRESETS,
  mavatarMotionLabel,
  type MavatarExpressionId,
  type MavatarLightingPresetId,
} from "../portrait-media";
import {
  AvatarPointerFollow,
  loadMavatarIntoCanvas,
  mavatarPreviewUrl,
  nextMavatarReaction,
  normalizeAvatarPointer,
  tracksAvatarPointer,
  type AvatarManifest,
  type LoadedMavatar,
  type MavatarMotionOption,
  type MavatarOverlayOption,
} from "../mavatar";

export interface MavatarReadyInfo {
  manifest: AvatarManifest;
  overlays: MavatarOverlayOption[];
  motions: MavatarMotionOption[];
  hasReactions: boolean;
}

export function MavatarPlayer({
  assetRef,
  living,
  expression = "neutral",
  lightingPreset = "off",
  activeOverlays = [],
  fit = "contain",
  label = "2D 网格动态立绘",
  className = "",
  interactive = true,
  disableClickReaction = false,
  onReady,
  onActiveMotionChange,
  reactionTriggerRef,
  playMotionRef,
}: {
  assetRef: string;
  living: boolean;
  expression?: MavatarExpressionId;
  lightingPreset?: MavatarLightingPresetId;
  activeOverlays?: string[];
  fit?: "contain" | "cover";
  label?: string;
  className?: string;
  interactive?: boolean;
  disableClickReaction?: boolean;
  onReady?: (info: MavatarReadyInfo) => void;
  onActiveMotionChange?: (motionId: string | null) => void;
  reactionTriggerRef?: MutableRefObject<(() => void) | null>;
  playMotionRef?: MutableRefObject<((id: string) => void) | null>;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const loadedRef = useRef<LoadedMavatar | null>(null);
  const followRef = useRef(new AvatarPointerFollow());
  const followRafRef = useRef(0);
  const lastStepTimeRef = useRef(0);
  const lastReactionRef = useRef<string | null>(null);
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;
  const onMotionRef = useRef(onActiveMotionChange);
  onMotionRef.current = onActiveMotionChange;

  const [status, setStatus] = useState<"loading" | "ready" | "fallback" | "error">("loading");
  const [fallbackUrl, setFallbackUrl] = useState("");
  const [errorNote, setErrorNote] = useState("");

  const stopFollowLoop = useCallback(() => {
    if (followRafRef.current) {
      cancelAnimationFrame(followRafRef.current);
      followRafRef.current = 0;
    }
  }, []);

  const ensureFollowLoop = useCallback(() => {
    if (followRafRef.current) return;
    lastStepTimeRef.current = performance.now();
    const tick = (now: number) => {
      followRafRef.current = 0;
      const loaded = loadedRef.current;
      if (!loaded) return;
      const dt = Math.min(0.1, Math.max(0, (now - lastStepTimeRef.current) / 1000));
      lastStepTimeRef.current = now;
      const update = followRef.current.step(now, dt);
      if (update === "clear") {
        loaded.avatar.setParameters({});
        return;
      }
      if (update) {
        loaded.avatar.setParameters(update.parameters, update.weight);
        followRafRef.current = requestAnimationFrame(tick);
      }
    };
    followRafRef.current = requestAnimationFrame(tick);
  }, []);

  const playMotion = useCallback((id: string) => {
    const loaded = loadedRef.current;
    if (!loaded || reducedMotion()) return;
    lastReactionRef.current = id;
    loaded.avatar.play(id);
  }, []);

  const triggerReaction = useCallback(() => {
    const loaded = loadedRef.current;
    if (!loaded || reducedMotion()) return;
    const next = nextMavatarReaction(loaded.avatar.motions, lastReactionRef.current);
    if (!next) return;
    lastReactionRef.current = next;
    loaded.avatar.play(next);
  }, []);

  useEffect(() => {
    if (reactionTriggerRef) reactionTriggerRef.current = triggerReaction;
    return () => {
      if (reactionTriggerRef && reactionTriggerRef.current === triggerReaction) {
        reactionTriggerRef.current = null;
      }
    };
  }, [reactionTriggerRef, triggerReaction]);

  useEffect(() => {
    if (playMotionRef) playMotionRef.current = playMotion;
    return () => {
      if (playMotionRef && playMotionRef.current === playMotion) {
        playMotionRef.current = null;
      }
    };
  }, [playMotionRef, playMotion]);

  // Load `.mavatar` archive bytes into WebGL engine, with static preview fallback.
  // Note: `mesh-avatar` automatically tracks canvas clientWidth/clientHeight * DPR on each frame.
  useEffect(() => {
    let alive = true;
    let offMotion: (() => void) | null = null;
    setStatus("loading");
    setErrorNote("");
    setFallbackUrl("");
    lastReactionRef.current = null;
    followRef.current.reset();
    stopFollowLoop();
    onMotionRef.current?.(null);

    const canvas = canvasRef.current;
    const onContextLost = (event: Event) => {
      event.preventDefault();
      if (alive) setStatus("fallback");
    };
    canvas?.addEventListener("webglcontextlost", onContextLost);

    mavatarPreviewUrl(assetRef)
      .then((url) => {
        if (alive && url) setFallbackUrl(url);
      })
      .catch(() => {
        /* preview fallback is best-effort */
      });

    (async () => {
      try {
        const bytes = await readAsset(assetRef);
        if (!alive || !canvasRef.current) return;
        const loaded = await loadMavatarIntoCanvas(canvasRef.current, bytes, { fit });
        if (!alive) {
          loaded.destroy();
          return;
        }
        loadedRef.current = loaded;
        offMotion = loaded.avatar.onMotion((motionId) => {
          if (alive) onMotionRef.current?.(motionId);
        });
        setStatus("ready");
        const motions: MavatarMotionOption[] = loaded.avatar.motions.map((m) => ({
          id: m.id,
          label: mavatarMotionLabel(m),
          idle: Boolean(m.idle),
        }));
        const hasReactions =
          nextMavatarReaction(loaded.avatar.motions, null) !== null;
        onReadyRef.current?.({
          manifest: loaded.manifest,
          overlays: loaded.overlays,
          motions,
          hasReactions,
        });
      } catch (error) {
        if (!alive) return;
        const message = error instanceof Error ? error.message : String(error);
        // If preview exists (e.g. WebGL unavailable in headless/constrained GPU), show graceful static fallback.
        try {
          const url = await mavatarPreviewUrl(assetRef);
          if (alive && url) {
            setFallbackUrl(url);
            setErrorNote(message);
            setStatus("fallback");
            return;
          }
        } catch {
          /* archive itself is unreadable */
        }
        if (alive) {
          setErrorNote(message);
          setStatus("error");
        }
      }
    })();

    return () => {
      alive = false;
      stopFollowLoop();
      offMotion?.();
      canvas?.removeEventListener("webglcontextlost", onContextLost);
      const current = loadedRef.current;
      loadedRef.current = null;
      current?.destroy();
    };
  }, [assetRef, fit, stopFollowLoop]);

  // Apply living motion toggle (breathing, blinking, sway).
  useEffect(() => {
    const loaded = loadedRef.current;
    if (!loaded || status !== "ready") return;
    const active = living && !reducedMotion();
    loaded.avatar.setAutoIdle(active);
    loaded.avatar.setAutoMotion(active);
    if (!active) {
      stopFollowLoop();
      const cleared = followRef.current.reset();
      if (cleared === "clear") loaded.avatar.setParameters({});
    }
  }, [living, status, stopFollowLoop]);

  // Apply expression.
  useEffect(() => {
    const loaded = loadedRef.current;
    if (!loaded || status !== "ready") return;
    loaded.avatar.setExpression(expression);
  }, [expression, status]);

  // Apply real-time normal-mapped WebGL lighting preset.
  useEffect(() => {
    const loaded = loadedRef.current;
    if (!loaded || status !== "ready") return;
    const preset =
      MAVATAR_LIGHTING_PRESETS.find((item) => item.id === lightingPreset) ??
      MAVATAR_LIGHTING_PRESETS[0];
    loaded.avatar.setLighting(preset.settings);
  }, [lightingPreset, status]);

  // Apply overlay layers (e.g. glasses / accessories).
  const overlayKey = activeOverlays.join("\0");
  useEffect(() => {
    const loaded = loadedRef.current;
    if (!loaded || status !== "ready") return;
    loaded.avatar.setOverlays(overlayKey ? overlayKey.split("\0") : []);
  }, [overlayKey, status]);

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (
      !interactive ||
      status !== "ready" ||
      !living ||
      !tracksAvatarPointer(event.pointerType, reducedMotion()) ||
      !hostRef.current
    ) {
      return;
    }
    const rect = hostRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    followRef.current.move(
      normalizeAvatarPointer(event.clientX, event.clientY, rect),
      performance.now(),
    );
    ensureFollowLoop();
  }

  function onPointerLeave() {
    if (status !== "ready") return;
    followRef.current.release();
    ensureFollowLoop();
  }

  function onCanvasClick() {
    if (!interactive || disableClickReaction || status !== "ready") return;
    triggerReaction();
  }

  return (
    <div
      ref={hostRef}
      className={`mavatar-player${status === "ready" ? " is-ready" : ""}${className ? ` ${className}` : ""}`}
      role="img"
      aria-label={label}
      data-mavatar-status={status}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      onClick={onCanvasClick}
    >
      <canvas
        ref={canvasRef}
        className="mavatar-canvas"
        aria-hidden="true"
      />
      {status !== "ready" && fallbackUrl && (
        <img
          src={fallbackUrl}
          alt={label}
          className="mavatar-fallback-img"
        />
      )}
      {status === "loading" && !fallbackUrl && (
        <div className="portrait-placeholder mavatar-status-overlay">
          <Sparkles size={28} strokeWidth={1.3} />
          <span>载入 2D 网格立绘…</span>
        </div>
      )}
      {status === "fallback" && (
        <span
          className="mavatar-fallback-badge"
          title={errorNote || "当前环境暂不支持 WebGL，已显示静态封面"}
        >
          静态预览
        </span>
      )}
      {status === "error" && (
        <div className="portrait-placeholder mavatar-status-overlay">
          <UserRound size={36} strokeWidth={1.1} />
          <span>动态立绘暂不可用</span>
        </div>
      )}
    </div>
  );
}

type ControlDeckTab = "expression" | "motion" | "lighting";

/** Shared compact 3-tab control deck for expression, full motion list, overlays, and lighting. */
export function MavatarControlDeck({
  expression,
  onExpressionChange,
  lighting,
  onLightingChange,
  overlays,
  activeOverlays,
  onToggleOverlay,
  motions,
  activeMotionId,
  onPlayMotion,
  lightbox = false,
}: {
  expression: MavatarExpressionId;
  onExpressionChange: (next: MavatarExpressionId) => void;
  lighting: MavatarLightingPresetId;
  onLightingChange: (next: MavatarLightingPresetId) => void;
  overlays: MavatarOverlayOption[];
  activeOverlays: string[];
  onToggleOverlay: (name: string) => void;
  motions: MavatarMotionOption[];
  activeMotionId: string | null;
  onPlayMotion: (id: string) => void;
  lightbox?: boolean;
}) {
  const [tab, setTab] = useState<ControlDeckTab>("expression");
  const [showIdleMotions, setShowIdleMotions] = useState(false);

  const actionMotions = motions.filter((m) => !m.idle);
  const idleMotions = motions.filter((m) => m.idle);

  return (
    <div
      className={`mavatar-controls-bar${lightbox ? " lightbox" : ""}`}
      aria-label="2D 网格立绘控制台"
    >
      <div className="mavatar-deck-tabs" role="tablist" aria-label="立绘控制分组">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "expression"}
          className={`mavatar-deck-tab${tab === "expression" ? " active" : ""}`}
          onClick={() => setTab("expression")}
        >
          <Smile size={11} />
          <span>表情</span>
          {expression !== "neutral" && <i className="mavatar-tab-dot" aria-hidden="true" />}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "motion"}
          className={`mavatar-deck-tab${tab === "motion" ? " active" : ""}`}
          onClick={() => setTab("motion")}
        >
          <Wand2 size={11} />
          <span>动作{motions.length ? ` (${motions.length})` : ""}</span>
          {activeMotionId && <i className="mavatar-tab-dot" aria-hidden="true" />}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "lighting"}
          className={`mavatar-deck-tab${tab === "lighting" ? " active" : ""}`}
          onClick={() => setTab("lighting")}
        >
          <Sun size={11} />
          <span>布光</span>
          {lighting !== "off" && <i className="mavatar-tab-dot" aria-hidden="true" />}
        </button>
      </div>

      {tab === "expression" && (
        <>
          <div className="mavatar-expr-strip" role="group" aria-label="切换表情">
            {MAVATAR_EXPRESSIONS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`mavatar-pill${expression === item.id ? " active" : ""}`}
                aria-pressed={expression === item.id}
                onClick={() => onExpressionChange(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          {overlays.length > 0 && (
            <div className="mavatar-overlay-strip" role="group" aria-label="切换饰品图层">
              {overlays.map((ov) => {
                const on = activeOverlays.includes(ov.name);
                return (
                  <button
                    key={ov.name}
                    type="button"
                    className={`mavatar-pill overlay${on ? " active" : ""}`}
                    aria-pressed={on}
                    onClick={() => onToggleOverlay(ov.name)}
                  >
                    {ov.label}
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}

      {tab === "motion" && (
        <div className="mavatar-motion-panel">
          {motions.length > 0 ? (
            <>
              <div className="mavatar-expr-strip" role="group" aria-label="播放互动动作">
                {actionMotions.map((motion) => (
                  <button
                    key={motion.id}
                    type="button"
                    className={`mavatar-pill${activeMotionId === motion.id ? " active" : ""}`}
                    aria-pressed={activeMotionId === motion.id}
                    onClick={() => onPlayMotion(motion.id)}
                  >
                    {motion.label}
                  </button>
                ))}
                {idleMotions.length > 0 && (
                  <button
                    type="button"
                    className={`mavatar-pill overlay${showIdleMotions ? " active" : ""}`}
                    aria-expanded={showIdleMotions}
                    onClick={() => setShowIdleMotions((v) => !v)}
                  >
                    {showIdleMotions ? "收起待机动作" : `待机动作 +${idleMotions.length}`}
                  </button>
                )}
              </div>
              {showIdleMotions && idleMotions.length > 0 && (
                <div className="mavatar-overlay-strip" role="group" aria-label="播放待机动作">
                  {idleMotions.map((motion) => (
                    <button
                      key={motion.id}
                      type="button"
                      className={`mavatar-pill${activeMotionId === motion.id ? " active" : ""}`}
                      aria-pressed={activeMotionId === motion.id}
                      onClick={() => onPlayMotion(motion.id)}
                    >
                      {motion.label}
                    </button>
                  ))}
                </div>
              )}
            </>
          ) : (
            <span className="mavatar-deck-empty">正在读取动作列表，或当前环境为静态预览</span>
          )}
        </div>
      )}

      {tab === "lighting" && (
        <div className="mavatar-expr-strip" role="group" aria-label="切换布光预设">
          {MAVATAR_LIGHTING_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className={`mavatar-pill${lighting === preset.id ? " active" : ""}`}
              aria-pressed={lighting === preset.id}
              onClick={() => onLightingChange(preset.id)}
            >
              {preset.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Fullscreen preview modal player with expression, motion, overlay, and lighting controls. */
export function MavatarLightbox({
  assetRef,
  label,
}: {
  assetRef: string;
  label?: string;
}) {
  const [expr, setExpr] = useState<MavatarExpressionId>("neutral");
  const [lighting, setLighting] = useState<MavatarLightingPresetId>("off");
  const [overlays, setOverlays] = useState<MavatarOverlayOption[]>([]);
  const [activeOverlays, setActiveOverlays] = useState<string[]>([]);
  const [motions, setMotions] = useState<MavatarMotionOption[]>([]);
  const [activeMotionId, setActiveMotionId] = useState<string | null>(null);
  const playMotionRef = useRef<((id: string) => void) | null>(null);

  return (
    <div className="preview-mavatar-stage">
      <div className="preview-mavatar-canvas-wrap">
        <MavatarPlayer
          assetRef={assetRef}
          living={!reducedMotion()}
          expression={expr}
          lightingPreset={lighting}
          activeOverlays={activeOverlays}
          label={label || "2D 网格动态立绘预览"}
          playMotionRef={playMotionRef}
          onActiveMotionChange={setActiveMotionId}
          onReady={(info) => {
            setOverlays(info.overlays);
            setMotions(info.motions);
          }}
        />
      </div>
      <MavatarControlDeck
        expression={expr}
        onExpressionChange={setExpr}
        lighting={lighting}
        onLightingChange={setLighting}
        overlays={overlays}
        activeOverlays={activeOverlays}
        onToggleOverlay={(name) =>
          setActiveOverlays((cur) =>
            cur.includes(name) ? cur.filter((x) => x !== name) : [...cur, name],
          )
        }
        motions={motions}
        activeMotionId={activeMotionId}
        onPlayMotion={(id) => playMotionRef.current?.(id)}
        lightbox
      />
    </div>
  );
}
