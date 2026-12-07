import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MutableRefObject,
  type PointerEvent,
} from "react";
import { Sparkles, UserRound } from "lucide-react";
import { readAsset } from "../storage";
import { reducedMotion } from "../motion";
import { MAVATAR_EXPRESSIONS, type MavatarExpressionId } from "../portrait-media";
import {
  AvatarPointerFollow,
  loadMavatarIntoCanvas,
  mavatarPreviewUrl,
  nextMavatarReaction,
  normalizeAvatarPointer,
  tracksAvatarPointer,
  type AvatarManifest,
  type LoadedMavatar,
  type MavatarOverlayOption,
} from "../mavatar";

export interface MavatarReadyInfo {
  manifest: AvatarManifest;
  overlays: MavatarOverlayOption[];
  hasReactions: boolean;
}

export function MavatarPlayer({
  assetRef,
  living,
  expression = "neutral",
  activeOverlays = [],
  fit = "contain",
  label = "2D 网格动态立绘",
  className = "",
  interactive = true,
  disableClickReaction = false,
  onReady,
  reactionTriggerRef,
}: {
  assetRef: string;
  living: boolean;
  expression?: MavatarExpressionId;
  activeOverlays?: string[];
  fit?: "contain" | "cover";
  label?: string;
  className?: string;
  interactive?: boolean;
  disableClickReaction?: boolean;
  onReady?: (info: MavatarReadyInfo) => void;
  reactionTriggerRef?: MutableRefObject<(() => void) | null>;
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

  // Load `.mavatar` archive bytes into WebGL engine, with static preview fallback.
  // Note: `mesh-avatar` automatically tracks canvas clientWidth/clientHeight * DPR on each frame.
  useEffect(() => {
    let alive = true;
    setStatus("loading");
    setErrorNote("");
    setFallbackUrl("");
    lastReactionRef.current = null;
    followRef.current.reset();
    stopFollowLoop();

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
        setStatus("ready");
        const hasReactions =
          nextMavatarReaction(loaded.avatar.motions, null) !== null;
        onReadyRef.current?.({
          manifest: loaded.manifest,
          overlays: loaded.overlays,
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

/** Fullscreen preview modal player with expression & overlay switching. */
export function MavatarLightbox({
  assetRef,
  label,
}: {
  assetRef: string;
  label?: string;
}) {
  const [expr, setExpr] = useState<MavatarExpressionId>("neutral");
  const [overlays, setOverlays] = useState<MavatarOverlayOption[]>([]);
  const [activeOverlays, setActiveOverlays] = useState<string[]>([]);

  return (
    <div className="preview-mavatar-stage">
      <div className="preview-mavatar-canvas-wrap">
        <MavatarPlayer
          assetRef={assetRef}
          living={!reducedMotion()}
          expression={expr}
          activeOverlays={activeOverlays}
          label={label || "2D 网格动态立绘预览"}
          onReady={(info) => setOverlays(info.overlays)}
        />
      </div>
      <div className="mavatar-controls-bar lightbox">
        <div className="mavatar-expr-strip" role="group" aria-label="预览表情">
          {MAVATAR_EXPRESSIONS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`mavatar-pill${expr === item.id ? " active" : ""}`}
              aria-pressed={expr === item.id}
              onClick={() => setExpr(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        {overlays.length > 0 && (
          <div className="mavatar-overlay-strip" role="group" aria-label="预览饰品图层">
            {overlays.map((ov) => {
              const on = activeOverlays.includes(ov.name);
              return (
                <button
                  key={ov.name}
                  type="button"
                  className={`mavatar-pill overlay${on ? " active" : ""}`}
                  aria-pressed={on}
                  onClick={() =>
                    setActiveOverlays((cur) =>
                      cur.includes(ov.name)
                        ? cur.filter((x) => x !== ov.name)
                        : [...cur, ov.name],
                    )
                  }
                >
                  {ov.label}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
