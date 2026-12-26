import { useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type PointerEvent } from "react";
import { PortraitWork } from "./portrait-activity";
import { createPortal } from "react-dom";
import { openKomaArchive, decodeKomaImage } from "../koma/archive";
import { DEFAULT_RIG_PARAMS, hasIndependentGaze, turnSettings } from "../koma/defaults";
import { createInitialPhysicsState, stepPhysics } from "../koma/engine/physics";
import { Live2DWebGLRenderer } from "../koma/engine/live2dRenderer";
import { variantTrack } from "../koma/variant";
import { reducedMotion, subscribeReducedMotion } from "../motion";
import { readAsset } from "../storage";
import { Portrait } from "./Portrait";

type Props = {
  assetRef: string;
  living: boolean;
  label?: string;
  controls?: boolean;
  previewHost?: HTMLDivElement | null;
};

export function KomaPlayer({ assetRef, living, label, controls, previewHost }: Props) {
  const reduced = useSyncExternalStore(subscribeReducedMotion, reducedMotion);
  const expanded = !!controls || !!previewHost;
  const [trial, setTrial] = useState(false);
  const inline = useRef<HTMLDivElement>(null);
  const [mount] = useState(() => document.createElement("div"));

  // Move the portal container between two empty hosts. React keeps ownership
  // of all its children, including the same canvas and animation session.
  useLayoutEffect(() => {
    mount.className = "koma-mount";
    (previewHost ?? inline.current!).appendChild(mount);
    return () => mount.remove();
  }, [mount, previewHost]);
  useEffect(() => {
    if (!expanded || reduced || living) setTrial(false);
  }, [expanded, reduced, living]);

  return <>
    <div className="koma-mount" ref={inline} hidden={!!previewHost} />
    {previewHost && <Portrait image={assetRef} label={label} className="koma-cover" />}
    {createPortal(
      <div className="koma-mount" onClick={expanded ? e => e.stopPropagation() : undefined}>
        {!reduced && (living || (expanded && trial)) ? (
          <Playback key={assetRef} assetRef={assetRef} label={label} controls={expanded}
            onStopTrial={trial ? () => setTrial(false) : undefined} />
        ) : (
          <div className="koma-player" data-koma-status="preview">
            <Portrait image={assetRef} label={label} />
            {(expanded || (living && reduced)) && <div className="koma-tools">
              <small role="status">{reduced ? "已减弱动效" : "画幅台已设为静态"}</small>
              {!reduced && <button type="button" className="button small" onClick={() => setTrial(true)}>仅本次试播</button>}
            </div>}
          </div>
        )}
      </div>, mount)}
  </>;
}

type PlaybackState = { status: "preview" | "fallback" } | {
  status: "ready"; option?: string; mouth: boolean; gaze: boolean; draw: (seconds: number) => void; fail: () => void;
};
type PlaybackProps = Pick<Props, "assetRef" | "label" | "controls"> & { onStopTrial?: () => void };

const clamp = (n: number) => Math.min(1, Math.max(-1, n));
const directions: Record<string, [number, number]> = {
  ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
};

function Playback({ assetRef, label, controls, onStopTrial }: PlaybackProps) {
  const { activity } = useContext(PortraitWork);
  const [state, setState] = useState<PlaybackState>({ status: "preview" });
  const failed = state.status === "fallback";
  const [alternate, setAlternate] = useState(false);
  const [onlyEyes, setOnlyEyes] = useState(false);
  const eyes = useRef(false);
  const variant = useRef(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const target = useRef({ x: 0, y: 0 });
  const seconds = useRef(0);
  const talkStart = useRef(-Infinity);
  function center() { target.current = { x: 0, y: 0 }; }
  function releasePoint(event: PointerEvent<HTMLCanvasElement>) {
    if (event.pointerType !== "touch" || event.isPrimary) center();
  }
  useLayoutEffect(() => {
    center();
    if (!controls) setOnlyEyes(false);
  }, [controls]);
  useLayoutEffect(() => { eyes.current = !!controls && onlyEyes; }, [controls, onlyEyes]);

  function point(event: PointerEvent<HTMLCanvasElement>) {
    if (event.pointerType === "touch" && (!controls || !event.isPrimary)) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    target.current = {
      x: clamp(2 * (event.clientX - rect.left) / rect.width - 1),
      y: clamp(1 - 2 * (event.clientY - rect.top) / rect.height),
    };
  }

  useEffect(() => {
    const el = canvas.current;
    if (failed || !el) return;
    let active = true;
    let renderer: Live2DWebGLRenderer | undefined;
    const stop = () => {
      if (!active) return;
      active = false;
      el.removeEventListener("webglcontextlost", fail);
      renderer?.dispose();
    };
    function fail() {
      if (!active) return;
      stop();
      setState({ status: "fallback" });
    }
    el.addEventListener("webglcontextlost", fail);
    const start = async () => {
      // A discarded StrictMode mount need not read or unpack the asset.
      await Promise.resolve();
      if (!active) return;
      const bytes = await readAsset(assetRef);
      if (!active) return;
      const { model, files } = openKomaArchive(bytes);
      const stage = new Live2DWebGLRenderer(el);
      renderer = stage;
      for (const part of model.parts) {
        const img = await decodeKomaImage(files[part.imageUrl], part.imageUrl);
        if (!active) return;
        stage.addPart(part, img);
      }
      const track = variantTrack(model.parts);
      const params = { ...DEFAULT_RIG_PARAMS, cheekBlush: 0 };
      const { liveYaw, gaze, gazeY } = turnSettings(model.turnProfile);
      const physics = createInitialPhysicsState();
      let gazeMix = 0, eyeX = 0, eyeY = 0;
      seconds.current = 0;
      talkStart.current = -Infinity;
      const draw = (elapsed: number) => {
        if (!active) return;
        seconds.current += elapsed;
        const t = seconds.current;
        const dt = Math.min(elapsed, 0.05);
        const ease = 1 - Math.exp(-dt * 8);
        const { x, y } = target.current;
        const aim = eyes.current ? 0 : liveYaw(x, t);
        params.angleX += (aim - params.angleX) * ease;
        params.angleY += ((eyes.current ? 0 : y * 12) - params.angleY) * ease;
        // Crossfade into manual gaze only on request. Preserve each rig's
        // original camera lock or automatic gaze exactly in ordinary playback.
        const eyeEase = 1 - Math.exp(-dt * 16);
        gazeMix += ((eyes.current ? 1 : 0) - gazeMix) * eyeEase;
        if (gazeMix < .0001) gazeMix = 0;
        eyeX += (x - eyeX) * eyeEase;
        eyeY += (y - eyeY) * eyeEase;
        params.angleZ = Math.sin(t * 0.7) * 1.6 * (1 - gazeMix);
        params.eyeBallX = gaze(params.angleX) * (1 - gazeMix) + eyeX * gazeMix;
        params.eyeBallY = gazeY(params.angleY) * (1 - gazeMix) + eyeY * gazeMix;
        params.eyeLOpen = params.eyeROpen = Math.min(1, Math.abs(t % 3.7 - 2.1) / 0.13);
        const talk = (t - talkStart.current) / 1.6;
        params.mouthOpenY = talk >= 0 && talk < 1 ? Math.abs(Math.sin(talk * Math.PI * 5)) * Math.sin(talk * Math.PI) : 0;
        params.breath = (Math.sin(t * 1.6) + 1) / 2;
        track?.update(variant.current, t);
        if (dt > 0) stepPhysics(physics, params, dt, true);
        stage.resize(el.clientWidth, el.clientHeight, Math.min(window.devicePixelRatio || 1, 2));
        stage.render(model, params, physics, { panX: 0, panY: 0, zoom: 1 }, { showMesh: false, highlightedPartId: null });
      };
      draw(0);
      if (!active) return;
      setState({ status: "ready", draw, fail, option: track?.label, gaze: hasIndependentGaze(model),
        mouth: model.parts.some(p => p.role === "mouth_open" && p.visible) });
    };
    start().catch(fail);
    return stop;
  }, [assetRef, failed]);

  // An inspection dialog covers the stage but does not change its intersection.
  // Suspend scheduling only, keeping loaded textures, time and selected variant.
  const covered = activity === "inspecting";
  useEffect(() => {
    if (state.status !== "ready" || covered || !canvas.current) return;
    return visibleFrames(canvas.current, state.draw, state.fail);
  }, [state, covered]);

  return <div className="koma-player" data-koma-status={state.status}>
    {state.status !== "ready" && <Portrait image={assetRef} label={label} />}
    {!failed && <canvas ref={canvas} aria-label={label || "KomaRig 动态立绘"}
      tabIndex={controls && state.status === "ready" ? 0 : undefined}
      title={controls ? "移动指针或触摸拖动，也可聚焦画面后按方向键调整、Home 回正" : undefined}
      onPointerMove={point}
      onPointerDown={event => { if (controls) point(event); }}
      onPointerUp={event => { if (event.pointerType === "touch" && event.isPrimary) center(); }}
      onPointerCancel={releasePoint} onPointerLeave={releasePoint} onBlur={center}
      onKeyDown={event => {
        if (!controls || event.altKey || event.metaKey || event.ctrlKey) return;
        const delta = directions[event.key];
        if (!delta && event.key !== "Home") return;
        event.preventDefault();
        event.stopPropagation();
        if (!delta) return center();
        const { x, y } = target.current;
        target.current = { x: clamp(x + delta[0] / 5), y: clamp(y + delta[1] / 5) };
      }} />}
    <div className="koma-tools" onClick={e => e.stopPropagation()}>
      {state.status === "ready" && state.option && <button type="button" className="button small" aria-pressed={alternate} onClick={() => {
        variant.current = !variant.current;
        setAlternate(variant.current);
      }}>{alternate ? "恢复常态" : state.option}</button>}
      {controls && state.status === "ready" && state.gaze && <button type="button" className="button small"
        title="固定正脸，用指针、触摸或方向键检查视线。关闭后恢复角色自己的视线规则。"
        aria-pressed={onlyEyes} onClick={() => {
          setOnlyEyes(value => !value);
          canvas.current?.focus({ preventScroll: true });
        }}>仅转眼</button>}
      {controls && state.status === "ready" && state.mouth && <button type="button" className="button small koma-talk"
        onClick={() => { talkStart.current = seconds.current; }}>试播口型</button>}
      {failed && <>
        <small role="status">动态立绘暂不可用</small>
        <button type="button" className="button small" onClick={() => setState({ status: "preview" })}>重试播放</button>
      </>}
      {onStopTrial && <button type="button" className="button small" onClick={onStopTrial}>结束试播</button>}
    </div>
  </div>;
}

// Drive every moving part from one visible-time clock, including mouth and
// alternate frames. Never integrate a background tab's elapsed wall time.
function visibleFrames(element: HTMLCanvasElement, draw: (seconds: number) => void, fail: () => void) {
  let previous: number | undefined;
  let frame: number | undefined;
  let visible = true;
  let stopped = false;
  function tick(now: number) {
    frame = undefined;
    if (stopped || document.hidden || !visible) return;
    const elapsed = Math.max(0, now - (previous ?? now)) / 1000;
    previous = now;
    try { draw(elapsed); }
    catch { fail(); return; }
    sync();
  }
  function sync() {
    if (stopped || document.hidden || !visible) {
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = previous = undefined;
    } else if (frame === undefined) frame = requestAnimationFrame(tick);
  }
  const observer = typeof IntersectionObserver === "undefined" ? undefined : new IntersectionObserver(entries => {
    visible = entries[entries.length - 1].isIntersecting;
    sync();
  });
  observer?.observe(element);
  document.addEventListener("visibilitychange", sync);
  sync();
  return () => {
    stopped = true;
    document.removeEventListener("visibilitychange", sync);
    observer?.disconnect();
    sync();
  };
}
