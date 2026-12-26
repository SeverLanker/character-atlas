import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { decodeKomaImage } from "../../koma/archive";
import { Live2DWebGLRenderer } from "../../koma/engine/live2dRenderer";
import { createInitialPhysicsState } from "../../koma/engine/physics";
import type { Change, RigSource } from "../../koma/inspection";
import { eyeCamera, faceCamera } from "../../koma/inspection-render";
import { eyeMotion, rehearsal, rehearsalFps, rehearsalFrames } from "../../koma/rehearsal";
import { variantTrack } from "../../koma/variant";
import type { AvatarModel, RigParams } from "../../koma/types/rig";

export function useStage(source: RigSource, changes: Map<string, Change>) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [renderer, setRenderer] = useState<Live2DWebGLRenderer>();
  const [failure, setFailure] = useState("");
  const [attempt, setAttempt] = useState(0);
  const fail = useCallback((message: string) => {
    setRenderer(undefined);
    setFailure(message);
  }, []);
  useEffect(() => {
    if (failure) return;
    const el = canvas.current!;
    let active = true;
    let stage: Live2DWebGLRenderer | undefined;
    const lost = () => {
      active = false;
      fail("WebGL 连接中断，已保留本次调整。");
    };
    el.addEventListener("webglcontextlost", lost);
    async function start() {
      // Skip the cancelled mount in StrictMode. On retry, upload the edited PNGs
      // into a fresh context without changing the model or the edit history.
      await Promise.resolve();
      if (!active) return;
      stage = new Live2DWebGLRenderer(el);
      if (source.files["source.png"]) await decodeKomaImage(source.files["source.png"], "source.png");
      for (const part of source.model.parts) {
        if (!active) return;
        const bytes = changes.get(part.imageUrl)?.bytes ?? source.files[part.imageUrl];
        const img = await decodeKomaImage(bytes, part.imageUrl);
        if (!active) return;
        stage.addPart(part, img);
      }
      if (active) setRenderer(stage);
    }
    start().catch(error => { if (active) fail("预检失败，请检查 PNG 和 WebGL 支持。" + String(error)); });
    return () => {
      active = false;
      el.removeEventListener("webglcontextlost", lost);
      stage?.dispose();
    };
    // A change to one layer is uploaded in place by the editor.
  }, [source, attempt, failure, fail]);
  function retry() {
    setAttempt(value => value + 1);
    setFailure("");
  }
  return { canvas, renderer, failure, attempt, retry, fail };
}

type Mode = "pose" | "playing" | "paused";
export type Track = "turn" | "eyes";
export type View = "full" | "face" | "eyes";

type Scene = {
  stage: ReturnType<typeof useStage>;
  model: AvatarModel;
  manual: RigParams;
  sampleTurn: typeof eyeMotion;
  view: View;
  highlight: string | null;
  suspended: boolean;
  alternate: boolean;
};

export function useRehearsal({ stage, model, manual, sampleTurn, view, highlight, suspended, alternate }: Scene) {
  const { renderer, canvas, fail } = stage;
  const [mode, setMode] = useState<Mode>("pose");
  const [track, setTrack] = useState<Track>("turn");
  const [speed, setSpeed] = useState(1);
  const [seekId, setSeekId] = useState(0);
  const cursor = useRef(0);
  const cycles = useRef(0);
  const scrub = useRef<HTMLInputElement>(null);
  const counter = useRef<HTMLSpanElement>(null);
  const readout = useRef<HTMLSpanElement>(null);
  const profile = model.turnProfile;
  const sample = useMemo(() => rehearsal(t => (track === "turn" ? sampleTurn : eyeMotion)(t, profile)), [track, profile, sampleTurn]);
  const [still, setStill] = useState<ReturnType<typeof sample> & { index: number; cycle: number; track: Track }>();
  const variant = useMemo(() => {
    const parts = model.parts.map(p => ({ ...p }));
    return { parts, track: variantTrack(parts) };
  }, [model.parts]);

  function stop(reset = false) {
    const saved = !reset && still?.track === track ? still : undefined;
    cursor.current = saved?.index ?? 0;
    cycles.current = saved?.cycle ?? 0;
    if (reset) setStill(undefined);
    setMode("pose");
  }
  function capture() {
    // The integrator advances in place. Retain just one independent frame for
    // posing, including secondary motion and the exact alternate animation phase.
    const index = Math.round(cursor.current);
    const shot = structuredClone(sample(index));
    setStill({ ...shot, index, cycle: cycles.current, track });
    setMode("pose");
    return shot.params;
  }
  function seek(frame: number) {
    cursor.current = Math.min(rehearsalFrames, Math.max(0, Math.round(frame)));
    setMode("paused");
    setSeekId(id => id + 1);
  }
  function play() {
    if (mode === "playing") return seek(cursor.current);
    if (cursor.current >= rehearsalFrames) {
      cursor.current = 0;
      cycles.current++;
    }
    setMode("playing");
  }
  function selectTrack(next: Track) {
    if (next === track) return;
    setTrack(next);
    cursor.current = 0;
    cycles.current = 0;
    if (mode === "paused") seek(0);
  }

  useEffect(() => {
    if (!renderer || suspended) return;
    const el = canvas.current!;
    const preview = alternate ? { ...model, parts: variant.parts } : model;
    const rest = createInitialPhysicsState();
    // Only cloned parts are animated. Neither saving nor exporting contact
    // sheets should ever capture the visibility of a transient variant frame.
    if (alternate) {
      variant.track?.update(false, 0);
      variant.track?.update(true, 0);
    }
    let frame = 0;
    let previous: number | undefined;
    let lastDrawn = -1;
    let active = true;
    function draw(force = false) {
      if (!active) return;
      const index = Math.round(cursor.current);
      if (!force && lastDrawn === index) return;
      try {
        lastDrawn = index;
        const captured = mode === "pose" ? still : undefined;
        const { params, physics } = mode !== "pose" ? sample(index) : {
          params: captured ? {
            ...manual, angleZ: captured.params.angleZ, breath: captured.params.breath, wind: captured.params.wind,
          } : manual,
          // Preserve the sampled blink lag until a new vertical gaze is
          // selected. Manual posing then uses the lid target immediately.
          physics: captured && captured.params.eyeBallY !== manual.eyeBallY
            ? { ...captured.physics, lidDown: undefined } : captured?.physics ?? rest,
        };
        // A variant may have any frame count. Its 12 fps loop remains continuous
        // even when it does not divide the 12 s head-motion cycle.
        const phase = (captured?.cycle ?? cycles.current) * rehearsalFrames + (captured?.index ?? index);
        if (alternate) variant.track?.update(true, phase / rehearsalFps);
        renderer!.resize(el.clientWidth, el.clientHeight, Math.min(window.devicePixelRatio || 1, 2));
        const camera = view === "eyes" ? eyeCamera(model, el.width, el.height)
          : view === "face" ? faceCamera(model, el.width, el.height) : { zoom: 1, panX: 0, panY: 0 };
        renderer!.render(preview, params, physics, camera, { showMesh: false, highlightedPartId: highlight });
        const time = (index / rehearsalFps).toFixed(2) + " s";
        if (scrub.current) {
          scrub.current.valueAsNumber = index;
          scrub.current.setAttribute("aria-valuetext", time + "，帧 " + index);
        }
        if (counter.current) counter.current.textContent = time;
        if (readout.current) {
          readout.current.textContent = `帧 ${index} · X ${+params.angleX.toFixed(1)}  Y ${+params.angleY.toFixed(1)} · 睁眼 ${Math.round(params.eyeLOpen * 100)}% · 口型 ${Math.round(params.mouthOpenY * 100)}%`;
        }
      } catch (error) {
        active = false;
        fail("绘制中断，已保留本次调整。" + String(error));
      }
    }
    function tick(now: number) {
      const dt = Math.min(100, Math.max(0, now - (previous ?? now)));
      previous = now;
      cursor.current += dt * rehearsalFps * speed / 1000;
      if (cursor.current >= rehearsalFrames) {
        cursor.current -= rehearsalFrames;
        cycles.current++;
      }
      draw();
      if (active) frame = requestAnimationFrame(tick);
    }
    function visibilityChanged() {
      cancelAnimationFrame(frame);
      previous = undefined;
      if (!document.hidden && active) {
        draw(true);
        if (mode === "playing" && active) frame = requestAnimationFrame(tick);
      }
    }
    const observer = new ResizeObserver(() => { if (!document.hidden) draw(true); });
    observer.observe(el);
    document.addEventListener("visibilitychange", visibilityChanged);
    visibilityChanged();
    return () => {
      active = false;
      observer.disconnect();
      document.removeEventListener("visibilitychange", visibilityChanged);
      cancelAnimationFrame(frame);
    };
  }, [renderer, canvas, fail, suspended, model, manual, view, highlight, mode, track, sample, seekId, speed, alternate, variant, still]);

  return {
    mode, track, selectTrack, speed, setSpeed, scrub, counter, readout, stop, seek, play, capture,
    step: (delta: number) => seek(Math.round(cursor.current) + delta), variantName: variant.track?.label,
  };
}
