import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Eye, Layers, Moon, Redo2, ScanFace, Undo2 } from "lucide-react";
import { zipSync } from "fflate";
import { cameraGaze } from "../koma/defaults";
import { decodeKomaImage } from "../koma/archive";
import { calibratedZip, inspectionIrisNotes, inspectionMotion, inspectionNotes, inspectionPose, portraitLimit, inspectionGrid, type Change, type RigSource } from "../koma/inspection";
import { inspectionPack, moveTexture } from "../koma/inspection-render";
import { withExpression, type Expression, type Gaze } from "../koma/rehearsal";
import { editHistory, originalEdit, recallEdit, recordEdit, sameEdit, sameEyes, type Tuning } from "../koma/rig-edits";
import { downloadExport } from "../storage";
import { Modal } from "../views/Modal";
import { EyeTools, PoseTools, Transport } from "./rig-inspection/Controls";
import { LayerPreview, LayerTools } from "./rig-inspection/LayerTools";
import { useRehearsal, useStage, type View } from "./rig-inspection/stage";
import "../styles/rig-inspection.css";

type Props = {
  source: RigSource;
  original: Uint8Array;
  onClose: () => void;
  onApply: (file: File) => Promise<void>;
};

const tools = [["pose", "定姿与表情", ScanFace], ["eyes", "眼部校准", Eye], ["layers", "图层返修", Layers]] as const;
const views = [["full", "全图"], ["face", "脸部特写"], ["eyes", "眼部特写"]] as const;
const neutral = { open: 1, mouth: 0 };

export function RigInspection({ source, original, onClose, onApply }: Props) {
  const initial = useMemo(() => originalEdit(source.model), [source]);
  const [history, setHistory] = useState(() => editHistory(initial));
  const [saved, setSaved] = useState(initial);
  const { present } = history;
  const { tuning, changes } = present;
  const model = useMemo(() => ({ ...source.model, ...tuning }), [source, tuning]);
  const changed = !sameEdit(initial, present);
  const dirty = changed && !sameEdit(saved, present);
  const [compare, setCompare] = useState(false);
  const comparing = compare && !sameEyes(tuning, initial.tuning);
  const preview = useMemo(() => comparing ? {
    ...model, upperLidFollow: source.model.upperLidFollow, irisDownTravel: source.model.irisDownTravel,
  } : model, [model, source, comparing]);
  const stage = useStage(source, changes);
  const { renderer, canvas, failure } = stage;
  const [index, setIndex] = useState(0);
  const { center, columns } = inspectionGrid(model.turnProfile);
  const [pose, setPose] = useState<Gaze>(center);
  const [expression, setExpression] = useState<Expression>(neutral);
  const [gazeOnly, setGazeOnly] = useState(false);
  const [tool, setTool] = useState<typeof tools[number][0]>("pose");
  const [view, setView] = useState<View>("full");
  const [dark, setDark] = useState(false);
  const [mesh, setMesh] = useState(false);
  const [solo, setSolo] = useState(false);
  const [alternate, setAlternate] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const gesture = useRef(0);
  const [status, setStatus] = useState("");
  const [discard, setDiscard] = useState(false);
  const part = model.parts[index];
  const file = part.imageUrl;
  const delta = changes.get(file);
  const [irisNotes, setIrisNotes] = useState<string[]>([]);
  useEffect(() => {
    let active = true;
    // Only layer changes can change the margin. Slider drags keep the same source PNGs.
    inspectionIrisNotes(source.model, source.files, changes)
      .then(next => { if (active) setIrisNotes(next); })
      .catch(() => { if (active) setIrisNotes([]); });
    return () => { active = false; };
  }, [source, changes]);
  const notes = [...inspectionNotes(model), ...irisNotes];
  const title = (model.name || "角色").replace(/[<>:"/\\|?*]/g, "_").slice(0, 48);
  const manual = useMemo(() => withExpression(inspectionPose(gazeOnly ? 0 : pose.x, gazeOnly ? 0 : pose.y,
    false, false, model.turnProfile), expression), [gazeOnly, pose, model.turnProfile, expression]);
  const player = useRehearsal({
    stage, model: preview, manual, sampleTurn: inspectionMotion, view,
    highlight: mesh ? part.id : null, suspended: solo || busy || discard, alternate,
  });
  const disabled = busy || !renderer || !!failure || discard;

  function close() {
    if (lock.current) return;
    if (discard) setDiscard(false);
    else if (dirty) setDiscard(true);
    else onClose();
  }
  useEffect(() => {
    function guard(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.stopPropagation();
        close();
      } else if ((event.ctrlKey || event.metaKey) && /^[zy]$/i.test(event.key)) {
        event.stopPropagation();
        if (event.target instanceof HTMLInputElement && event.target.type === "search") return;
        event.preventDefault();
        if (!disabled) recall(event.shiftKey || event.key.toLowerCase() === "y");
      }
    }
    document.addEventListener("keydown", guard, true);
    return () => document.removeEventListener("keydown", guard, true);
  });
  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setStatus("");
    try { await action(); }
    catch (error) { setStatus(error instanceof Error ? error.message : String(error)); }
    finally { lock.current = false; setBusy(false); }
  }
  function tune(patch: Partial<Tuning>, group?: number) {
    setCompare(false);
    setStatus("");
    setHistory(h => recordEdit(h, { ...h.present, tuning: { ...h.present.tuning, ...patch } }, group));
  }
  function upload(path: string, image: HTMLImageElement) {
    for (const layer of model.parts) if (layer.imageUrl === path) renderer!.addPart(layer, image);
  }
  async function move(dx: number, dy: number, replacement?: Uint8Array<ArrayBuffer>) {
    const { image, change } = await moveTexture(source, file, dx, dy, replacement);
    upload(file, image);
    const next = new Map<string, Change>(changes);
    if (change) next.set(file, change);
    else next.delete(file);
    setHistory(recordEdit(history, { tuning, changes: next }));
  }
  function recall(redo: boolean) {
    const next = recallEdit(history, redo);
    if (next === history) return;
    setStatus("");
    setCompare(false);
    // One texture transaction can affect several parts sharing the same PNG.
    const layer = model.parts.find(p => next.present.changes.get(p.imageUrl) !== changes.get(p.imageUrl));
    if (!layer) return setHistory(next);
    void run(async () => {
      const path = layer.imageUrl;
      const bytes = next.present.changes.get(path)?.bytes ?? source.files[path];
      upload(path, await decodeKomaImage(bytes, path));
      setIndex(model.parts.indexOf(layer));
      setHistory(next);
    });
  }
  function build() {
    return changed ? calibratedZip(source, changes, tuning.hairPerspective, tuning) : original;
  }
  function reveal() { setSolo(false); }
  function showManual(reset = false) {
    reveal();
    player.stop(reset);
  }
  function capturePose() {
    const p = player.capture();
    setPose({ x: p.angleX, y: p.angleY });
    setGazeOnly(false);
    setExpression({ gaze: { x: p.eyeBallX, y: p.eyeBallY }, open: p.eyeLOpen, mouth: p.mouthOpenY });
    setStatus("已转为定姿，可微调视线和表情。重新选转头角度或回正可清除定格的惯性。");
  }
  function chooseTool(next: typeof tool) {
    setTool(next);
    setCompare(false);
    if (next !== "layers") {
      reveal();
      setMesh(false);
    }
    if (next === "eyes") setView("eyes");
    if (next === "pose" && view === "eyes") setView("face");
  }
  const poseProps = {
    model, manual, expression, active: !solo && player.mode === "pose",
    onExpression(patch: Partial<Expression>) {
      showManual();
      setExpression(value => ({ ...value, ...patch }));
    },
    onHead(next: Gaze) {
      showManual(true);
      setGazeOnly(false);
      setPose(next);
    },
  };
  const mode = model.turnProfile === "portrait-v1" ? "角色校准 · 注视镜头" :
    cameraGaze(model.turnProfile) ? "浅江常 · V2 注视镜头" : model.turnProfile ? "浅江常 · 转头实验" : "标准绑定";
  const message = failure || (!renderer ? "正在载入拆件…" : busy ? "处理中…" : status);

  const detail = <span className="rig-message" role="status">{message}{failure && <button type="button" onClick={stage.retry}>重新载入</button>}</span>;
  return createPortal(<Modal title="立绘预检与校准" className="rig-check" onClose={close} headerDetail={detail}>
    <div className="rig-layout">
      <fieldset className="rig-stage" disabled={disabled}>
        <div className="rig-heading">
          <div className="rig-row">
            {views.map(([id, name]) => <button type="button" key={id} aria-pressed={!solo && id === view}
              onClick={() => { reveal(); setView(view === id ? "full" : id); }}>{name}</button>)}
          </div>
          <button type="button" aria-pressed={dark} onClick={() => setDark(!dark)}><Moon />深色底</button>
        </div>
        <div className={"rig-frame" + (dark ? " dark" : "") + (solo ? " solo" : "")}>
          <canvas key={stage.attempt} ref={canvas} hidden={solo} aria-label="拆件实时预览" />
          {solo && <LayerPreview original={source.files[file]} delta={delta} file={file} />}
          {(comparing || solo || player.mode === "paused") && <span className="rig-badge">
            {solo ? "单层预览" : comparing ? "原包眼部参数" : "已暂停"}
          </span>}
          {player.mode === "paused" && !solo && <button type="button" className="rig-capture"
            title="保留这一帧的姿态、表情和惯性，继续手动调整" onClick={capturePose}>转为定姿</button>}
          {player.variantName && !solo && <button type="button" className="rig-variant"
            aria-pressed={alternate} title="仅供预览，循环帧随时间轴播放"
            onClick={() => setAlternate(!alternate)}>{alternate ? "恢复常态" : player.variantName}</button>}
        </div>
        <div className="rig-caption">
          <strong title={model.name}>{model.name || "未命名"}</strong>
          {player.mode === "pose" || solo
            ? <span key="size">{model.width} × {model.height} · {model.parts.length} 层</span>
            : <span key="frame" ref={player.readout} />}
        </div>
        <Transport player={player} reveal={reveal} />
      </fieldset>
      <fieldset className="rig-tools" disabled={disabled}>
        <div className="rig-tabs" role="group" aria-label="校准工具">
          {tools.map(([key, name, Icon]) => <button key={key} type="button" aria-pressed={tool === key}
            onClick={() => chooseTool(key)}><Icon />{name}</button>)}
        </div>
        <div className="rig-scroll" key={tool}>
          {tool === "pose" && <PoseTools {...poseProps} gazeOnly={gazeOnly}
            onGazeOnly={enabled => {
              showManual(true);
              setGazeOnly(enabled);
              if (enabled) setView("face");
            }}
            reset={() => {
              showManual(true);
              setPose(center);
              setExpression(neutral);
              setGazeOnly(false);
            }} />}
          {tool === "eyes" && <EyeTools {...poseProps} original={initial.tuning} tune={tune}
            gesture={() => ++gesture.current} compare={comparing} onCompare={() => setCompare(!comparing)} />}
          {tool === "layers" && <LayerTools parts={model.parts} index={index} select={setIndex}
            changes={changes} solo={solo} onSolo={() => {
              if (!solo && player.mode === "playing") player.play();
              setSolo(!solo);
            }}
            mesh={mesh} onMesh={() => { reveal(); setMesh(solo || !mesh); }}
            move={(dx, dy, replacement) => run(() => move(dx, dy, replacement))}
            replace={png => run(async () => {
              if (png.size > portraitLimit) throw new Error("图层不能超过 12 MB。");
              await move(0, 0, new Uint8Array(await png.arrayBuffer()));
            })}
            download={() => run(async () => {
              const bytes = delta?.bytes ?? source.files[file];
              const zip = zipSync({ [file]: bytes }, { level: 0 });
              if (await downloadExport(zip, title + "-" + file.slice(6, -4) + ".zip", "zip")) setStatus("已导出 " + file);
            })} />}
          <div className="rig-section rig-binding">
            <strong>{mode}</strong>
            <button type="button" aria-pressed={tuning.hairPerspective}
              onClick={() => { reveal(); tune({ hairPerspective: !tuning.hairPerspective }); }}>
              {model.turnProfile ? "俯仰时加强头发透视" : "逐层头发透视"}
            </button>
          </div>
          {notes.length > 0 && <div className="rig-notes">
            {notes.map(note => <p key={note}>{note}</p>)}
          </div>}
        </div>
      </fieldset>
    </div>
    {discard ? <div className="rig-discard">
      <strong>放弃尚未另存的调整？</strong>
      <div className="rig-row">
        <button type="button" autoFocus onClick={() => setDiscard(false)}>继续校准</button>
        <button type="button" onClick={onClose}>放弃调整</button>
      </div>
    </div> : <div className="rig-footer">
      <fieldset className="rig-row" disabled={disabled}>
        <button type="button" title="撤销本次校准的调整 (Ctrl+Z)" disabled={!history.past.length}
          onClick={() => recall(false)}><Undo2 />撤销</button>
        <button type="button" title="重做调整 (Ctrl+Y)" disabled={!history.future.length}
          onClick={() => recall(true)}><Redo2 />重做</button>
        <span className="rig-state" data-dirty={dirty}>{dirty ? "调整未另存" : changed ? "已另存" : "原始绑定"}</span>
      </fieldset>
      <fieldset className="rig-actions" disabled={disabled}>
        <button type="button" onClick={() => run(async () => {
            const pack = await inspectionPack(renderer!, canvas.current!, model, changes, source.files);
            if (await downloadExport(pack, title + "-预检.zip", "zip")) setStatus(`已导出 ${columns}×5 转头、24 格眼部特写和图层清单。`);
          })}>导出 {columns}×5 对照包</button>
        <button type="button" onClick={() => run(async () => {
          if (await downloadExport(build(), title + "-KomaRig.zip", "zip")) {
            setSaved(present);
            setStatus("已导出单角色 ZIP。");
          }
        })}>另存角色包</button>
        <button type="button" className="rig-use" onClick={() => run(async () => {
          await onApply(new File([new Uint8Array(build())], "portrait.komarig"));
          onClose();
        })}>用作立绘</button>
      </fieldset>
    </div>}
  </Modal>, document.body);
}
