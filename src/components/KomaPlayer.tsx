import { variantTrack } from "../koma/variant";
import { useEffect, useRef, useState } from "react";
import { openKomaArchive, decodeKomaImage } from "../koma/archive";
import { DEFAULT_RIG_PARAMS, turnSettings } from "../koma/defaults";
import { createInitialPhysicsState, stepPhysics } from "../koma/engine/physics";
import { Live2DWebGLRenderer } from "../koma/engine/live2dRenderer";
import { readAsset } from "../storage";
import { Portrait } from "./Portrait";

export function KomaPlayer({ assetRef, living, label, controls = false }: { assetRef: string; living: boolean; label?: string; controls?: boolean }) {
  const variant = useRef(false);
  const [option, setOption] = useState("");
  const [alternate, setAlternate] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const target = useRef({ x: 0, y: 0 });
  const talkStart = useRef(-Infinity);
  const [hasMouth, setHasMouth] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const el = canvas.current;
    if (!living || !el) return;
    let active = true;
    let frame = 0;
    let renderer: Live2DWebGLRenderer | undefined;
    function lost(event: Event) {
      event.preventDefault();
      cancelAnimationFrame(frame);
      setFailed(true);
    }
    el.addEventListener("webglcontextlost", lost);
    async function start() {
      const { model, files } = openKomaArchive(await readAsset(assetRef));
      if (!active || !el) return;
      renderer = new Live2DWebGLRenderer(el);
      for (const part of model.parts) {
        const img = await decodeKomaImage(files[part.imageUrl], part.imageUrl);
        if (!active) return;
        renderer.addPart(part, img);
      }
      const track = variantTrack(model.parts);
      variant.current = false;
      setAlternate(false);
      setOption(track?.label ?? "");
      setHasMouth(model.parts.some(part => part.role === "mouth_open" && part.visible));
      const params = { ...DEFAULT_RIG_PARAMS, cheekBlush: 0 };
      const { liveYaw, gaze, gazeY } = turnSettings(model.turnProfile);
      const physics = createInitialPhysicsState();
      const startTime = performance.now();
      let previous = startTime;
      const draw = (now: number) => {
        if (!active || !renderer) return;
        const t = (now - startTime) / 1000;
        const dt = Math.min((now - previous) / 1000, 0.05);
        previous = now;
        const ease = 1 - Math.exp(-dt * 8);
        const aim = liveYaw(target.current.x, t);
        params.angleX += (aim - params.angleX) * ease;
        params.angleY += (target.current.y * 12 - params.angleY) * ease;
        params.angleZ = Math.sin(t * 0.7) * 1.6;
        params.eyeBallX = gaze(params.angleX);
        params.eyeBallY = gazeY(params.angleY);
        params.eyeLOpen = params.eyeROpen = Math.min(1, Math.abs(t % 3.7 - 2.1) / 0.13);
        const talk = (now - talkStart.current) / 1600;
        params.mouthOpenY = talk >= 0 && talk < 1 ? Math.abs(Math.sin(talk * Math.PI * 5)) * Math.sin(talk * Math.PI) : 0;
        params.breath = (Math.sin(t * 1.6) + 1) / 2;
        track?.update(variant.current, t);
        stepPhysics(physics, params, dt, true);
        renderer.resize(el.clientWidth, el.clientHeight, Math.min(window.devicePixelRatio || 1, 2));
        renderer.render(model, params, physics, { panX: 0, panY: 0, zoom: 1 }, { showMesh: false, highlightedPartId: null });
        frame = requestAnimationFrame(draw);
      };
      draw(startTime);
      setReady(true);
    }
    start().catch(() => { if (active) setFailed(true); });
    return () => {
      active = false;
      cancelAnimationFrame(frame);
      el.removeEventListener("webglcontextlost", lost);
      renderer?.dispose();
    };
  }, [assetRef, living]);
  return <div className="koma-player" data-koma-status={failed ? "fallback" : ready && living ? "ready" : "preview"}>
    {(!living || !ready || failed) && <Portrait image={assetRef} label={label} />}
    {living && !failed && <canvas ref={canvas} aria-label={label || "KomaRig 动态立绘"}
      onPointerMove={event => {
        if (event.pointerType === "touch") return;
        const rect = event.currentTarget.getBoundingClientRect();
        target.current = { x: 2 * (event.clientX - rect.left) / rect.width - 1, y: 1 - 2 * (event.clientY - rect.top) / rect.height };
      }}
      onPointerLeave={() => { target.current = { x: 0, y: 0 }; }} />}
    {option && ready && living && !failed && <button type="button" className="button small" style={{position:"absolute", left:12, bottom:12, zIndex:3, pointerEvents:"auto"}} aria-pressed={alternate} onClick={event => {
      event.stopPropagation();
      variant.current = !variant.current;
      setAlternate(variant.current);
    }}>{alternate ? "恢复常态" : option}</button>}
    {controls && ready && living && !failed && hasMouth && <button type="button" className="button small koma-talk" onClick={() => { talkStart.current = performance.now(); }}>试播口型</button>}
    {failed && <small className="mavatar-fallback-badge">已显示静态原画</small>}
  </div>;
}
