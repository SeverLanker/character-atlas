import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cameraGaze } from "../koma/defaults";
import { decodeKomaImage } from "../koma/archive";
import { createInitialPhysicsState, stepPhysics } from "../koma/engine/physics";
import { Live2DWebGLRenderer } from "../koma/engine/live2dRenderer";
import { calibratedZip, inspectionIrisNotes, inspectionMotion, inspectionNotes, inspectionPose, portraitLimit, inspectionGrid, type Change, type RigSource } from "../koma/inspection";
import { faceCamera, inspectionPack, moveTexture } from "../koma/inspection-render";
import { downloadExport } from "../storage";
import { Modal } from "../views/Modal";
import "../styles/rig-inspection.css";

type Props = {
  source: RigSource;
  original: Uint8Array;
  onClose: () => void;
  onApply: (file: File) => Promise<void>;
};

function useStage(source: RigSource) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [renderer, setRenderer] = useState<Live2DWebGLRenderer>();
  const [failure, setFailure] = useState("");
  useEffect(() => {
    const el = canvas.current!;
    let active = true;
    let stage: Live2DWebGLRenderer | undefined;
    const lost = () => setFailure("WebGL 上下文已丢失，请关闭后重新预检。");
    el.addEventListener("webglcontextlost", lost);
    async function start() {
      // Let a cancelled mount exit before allocating a WebGL context.
      await Promise.resolve();
      if (!active) return;
      stage = new Live2DWebGLRenderer(el);
      if (source.files["source.png"]) await decodeKomaImage(source.files["source.png"], "source.png");
      for (const part of source.model.parts) {
        if (!active) return;
        const img = await decodeKomaImage(source.files[part.imageUrl], part.imageUrl);
        if (!active) return;
        stage.addPart(part, img);
      }
      setRenderer(stage);
    }
    start().catch(error => { if (active) setFailure("预检失败，请检查 PNG 和 WebGL 支持。" + String(error)); });
    return () => {
      active = false;
      el.removeEventListener("webglcontextlost", lost);
      stage?.dispose();
    };
  }, [source]);
  return { canvas, renderer, failure };
}

const directions = [["左移", "←", -1, 0], ["上移", "↑", 0, -1], ["下移", "↓", 0, 1], ["右移", "→", 1, 0]] as const;

function Texture({ bytes }: { bytes: Uint8Array }) {
  const image = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: "image/png" }));
    image.current!.src = url;
    return () => URL.revokeObjectURL(url);
  }, [bytes]);
  return <img ref={image} alt="所选图层原位预览" />;
}

export function RigInspection({ source, original, onClose, onApply }: Props) {
  const [perspective, setPerspective] = useState(!!source.model.hairPerspective);
  const model = useMemo(() => ({ ...source.model, hairPerspective: perspective }), [source, perspective]);
  const styleChanged = perspective !== !!source.model.hairPerspective;
  const { renderer, canvas, failure } = useStage(source);
  const [changes, setChanges] = useState(new Map<string, Change>());
  const [index, setIndex] = useState(0);
  const { poses, center, columns, limit } = inspectionGrid(model.turnProfile);
  const [pose, setPose] = useState(center);
  const [motion, setMotion] = useState(false);
  const [gaze, setGaze] = useState(0);
  const [gazeOnly, setGazeOnly] = useState(false);
  const [zoom, setZoom] = useState(false);
  const [dark, setDark] = useState(false);
  const [mesh, setMesh] = useState(false);
  const [solo, setSolo] = useState(false);
  const replacementInput = useRef<HTMLInputElement>(null);
  const [closed, setClosed] = useState(false);
  const [talking, setTalking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [discard, setDiscard] = useState(false);
  const [saved, setSaved] = useState(false);
  const part = model.parts[index];
  const [irisNotes, setIrisNotes] = useState<string[]>([]);
  useEffect(() => {
    let active = true;
    inspectionIrisNotes(model, source.files, changes).then(next => { if (active) setIrisNotes(next); }).catch(() => { if (active) setIrisNotes([]); });
    return () => { active = false; };
  }, [model, source, changes]);
  const file = part.imageUrl;
  const delta = changes.get(file);
  const x = delta?.x ?? 0, y = delta?.y ?? 0;
  const notes = [...inspectionNotes(model), ...irisNotes];
  const title = (model.name || "角色").replace(/[<>:"/\\|?*]/g, "_").slice(0, 48);

  useEffect(() => {
    if (!renderer || failure || solo) return;
    const el = canvas.current!;
    const physics = createInitialPhysicsState();
    // The current RAF timestamp can precede performance.now() in this effect.
    // Start the animation clock on its first frame so physics uses the same clock.
    let start: number | undefined;
    let previous: number | undefined;
    let frame = 0;
    const draw = (now: number) => {
      start ??= now;
      const params = motion ? inspectionMotion((now - start) / 1000, model.turnProfile)
        : inspectionPose(pose.x, pose.y, closed, talking, model.turnProfile);
      if (gazeOnly && !motion) {
        params.angleX = params.angleY = 0;
        params.eyeBallX = pose.x / limit;
        params.eyeBallY = pose.y / 12;
      } else if (!motion && cameraGaze(model.turnProfile)) {
        params.eyeBallX = gaze;
      }
      if (motion) stepPhysics(physics, params, (now - (previous ?? now)) / 1000, true);
      previous = now;
      renderer.resize(el.clientWidth, el.clientHeight, Math.min(devicePixelRatio, 2));
      const camera = zoom ? faceCamera(model, el.width, el.height) : { zoom: 1, panX: 0, panY: 0 };
      renderer.render(model, params, physics, camera, { showMesh: false, highlightedPartId: mesh ? part.id : null });
      if (motion) frame = requestAnimationFrame(draw);
    };
    const observer = new ResizeObserver(() => { if (!motion) draw(performance.now()); });
    observer.observe(el);
    if (motion) frame = requestAnimationFrame(draw);
    else draw(performance.now());
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, [canvas, renderer, failure, model, mesh, part, changes, pose, closed, talking, motion, zoom, busy, solo, gazeOnly, gaze, limit]);

  function close() {
    if (busy) return;
    if ((changes.size || styleChanged) && !saved) setDiscard(true);
    else onClose();
  }
  // Disabling the fieldset during a PNG encode can move focus onto the document.
  // Keep Escape and history shortcuts from reaching the underlying dossier.
  useEffect(() => {
    function guard(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.stopPropagation();
        close();
      } else if ((event.ctrlKey || event.metaKey) && /^[zy]$/i.test(event.key)) {
        event.stopPropagation();
      }
    }
    document.addEventListener("keydown", guard, true);
    return () => document.removeEventListener("keydown", guard, true);
  });
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setStatus("");
    try { await action(); }
    catch (error) { setStatus(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  async function move(dx: number, dy: number, replacement?: Uint8Array<ArrayBuffer>) {
    if (!renderer) return;
    const { image, change } = await moveTexture(source, file, dx, dy, replacement);
    for (const layer of model.parts) if (layer.imageUrl === file) renderer.addPart(layer, image);
    const next = new Map(changes);
    if (change) next.set(file, change);
    else next.delete(file);
    setChanges(next);
    setSaved(false);
  }
  function build() {
    return changes.size || styleChanged ? calibratedZip(source, changes, perspective) : original;
  }
  const toggle = (label: string, value: boolean, set: (v: boolean) => void) =>
    <button type="button" aria-pressed={value} onClick={() => set(!value)}>{label}</button>;

  return createPortal(<Modal title="立绘预检与校准" className="rig-check" onClose={close}>
    <div className="rig-layout">
      <div className="rig-stage">
        <div className={"rig-frame" + (dark ? " dark" : "")}>
          <canvas ref={canvas} hidden={solo} aria-label="拆件实时预览" />
          {solo && <Texture bytes={delta?.bytes ?? source.files[file]} />}
        </div>
        <div className="rig-caption">{model.name || "未命名"} · {model.width} × {model.height} · {model.parts.length} 层</div>
      </div>
      <fieldset disabled={busy || !renderer || !!failure || discard}>
        <div className="rig-actions">
          {toggle("连续试播", !solo && motion, v => { setSolo(false); setMotion(v); })}
          {toggle("脸部特写", !solo && zoom, v => { setSolo(false); setZoom(v); })}
          {toggle("深色底", dark, setDark)}
          {toggle(model.turnProfile ? "俯仰时加强头发透视" : "逐层头发透视", perspective, v => { setPerspective(v); setSaved(false); setSolo(false); })}
        </div>
        {model.turnProfile && <p>{model.turnProfile === "portrait-v1" ? "角色校准 · 注视镜头" : cameraGaze(model.turnProfile) ? "浅江常 · V2 注视镜头" : "浅江常 · 转头实验"} · 日常 X ±30 · 预检 X ±45 / Y ±12</p>}
        <div className="rig-angle">
          <div className="rig-grid" style={{ gridTemplateColumns: `repeat(${columns}, 28px)` }} aria-label={`${columns}×5 转头方向`}>
            {poses.map(p => <button type="button" key={p.x + "/" + p.y} aria-label={`X ${p.x} Y ${p.y}`}
              aria-pressed={!solo && !motion && pose === p} onClick={() => { setSolo(false); setMotion(false); setPose(p); }}>{p === center ? "正" : "·"}</button>)}
          </div>
          <div>
            <strong>{solo ? "单层原图" : motion ? "12 秒循环" : `X ${pose.x}  ·  Y ${pose.y}`}</strong>
            <p>{solo ? "查看未变形的纹理。点任一格回到合成画面。" : motion ? "四角转头、回正、眨眼与口型。点任一格定姿。" : gazeOnly ? "头部固定，点四角检查虹膜是否缺边。导出仍为转头对照。" : "点格子检查转头。上仰下俯，中心回正。"}</p>
            <div className="rig-actions">
              {toggle("仅转眼", gazeOnly && !motion && !solo, v => { setGazeOnly(v); setZoom(true); setMotion(false); setSolo(false); })}
              {toggle("闭眼", !solo && !motion && closed, v => { setSolo(false); setMotion(false); setClosed(v); })}
              {toggle("张嘴", !solo && !motion && talking, v => { setSolo(false); setMotion(false); setTalking(v); })}
            </div>
          </div>
        </div>
        {cameraGaze(model.turnProfile) && !motion && !solo && !gazeOnly && <div className="rig-actions">
          <label>独立视线
            <input type="range" min="-1" max="1" step=".01" value={gaze} onChange={e => setGaze(Number(e.target.value))} />
          </label>
          <button type="button" onClick={() => setGaze(0)}>看镜头</button>
          <p>仅供预览，导出默认看镜头。</p>
        </div>}
        <label>校准图层 · 每次移动 1 px
          <select value={index} onChange={e => setIndex(Number(e.target.value))}>
            {model.parts.map((p, i) => <option key={p.id} value={i}>{changes.has(p.imageUrl) ? "＊" : ""}{p.visible ? "" : "隐藏 · "}{String(p.name || p.id)} · {p.role}</option>)}
          </select>
        </label>
        <div className="rig-actions">
          {toggle("单层", solo, setSolo)}
          {toggle("网格", !solo && mesh, v => { setSolo(false); setMesh(v); })}
          {directions.map(([name, icon, dx, dy]) => <button type="button" aria-label={name} key={name}
            onClick={() => run(() => move(x + dx, y + dy, delta?.replacement))}>{icon}</button>)}
          <button type="button" onClick={() => replacementInput.current?.click()}>换 PNG</button>
          <input hidden ref={replacementInput} aria-label="替换所选图层" type="file" accept="image/png" onChange={e => {
            const png = e.target.files?.[0];
            e.target.value = "";
            if (png) void run(async () => {
              if (png.size > portraitLimit) throw new Error("图层不能超过 12 MB。");
              await move(0, 0, new Uint8Array(await png.arrayBuffer()));
            });
          }} />
          <button type="button" title="恢复本层原图和位置" disabled={!delta} onClick={() => run(() => move(0, 0))}>复位</button>
        </div>
        <p>偏移 ({x}, {y}) · {file} {delta?.replacement && " · 已替换"}{model.parts.filter(p => p.imageUrl === file).length > 1 && " · 同图层联动"}</p>
        {notes.map(note => <p key={note}>{note}</p>)}
        <p>检查下颌接缝、虹膜边缘和发根。平移会裁掉越界部分，原封面与锚点保留。</p>
        <div className="rig-actions">
          <button type="button" onClick={() => run(async () => {
            const pack = await inspectionPack(renderer!, canvas.current!, model, changes, source.files);
            if (await downloadExport(pack, title + "-预检.zip", "zip")) setStatus(`已导出 ${columns}×5 对照图和图层清单。`);
          })}>导出 {columns}×5 对照包</button>
          <button type="button" onClick={() => run(async () => {
            if (await downloadExport(build(), title + "-KomaRig.zip", "zip")) {
              setSaved(true);
              setStatus("已导出单角色 ZIP。");
            }
          })}>另存角色包</button>
          <button type="button" className="rig-use" onClick={() => run(async () => {
            await onApply(new File([new Uint8Array(build())], "portrait.komarig"));
            onClose();
          })}>用作立绘</button>
        </div>
      </fieldset>
    </div>
    {discard && <div className="rig-actions">放弃尚未另存的调整？
      <button type="button" onClick={() => setDiscard(false)}>继续校准</button>
      <button type="button" onClick={onClose}>放弃调整</button>
    </div>}
    <div role="status">{failure || (!renderer ? "正在载入拆件…" : busy ? "处理中…" : status)}</div>
  </Modal>, document.body);
}
