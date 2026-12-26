import { useRef } from "react";
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from "lucide-react";
import { cameraGaze } from "../../koma/defaults";
import { eyeSettingLimit } from "../../koma/engine/eyeLid";
import { inspectionGrid, type EyeSettings } from "../../koma/inspection";
import { dailyYaw, eyeChecks, rehearsalFrames, type Expression, type Gaze } from "../../koma/rehearsal";
import { sameEyes } from "../../koma/rig-edits";
import type { AvatarModel, RigParams } from "../../koma/types/rig";
import type { Track, useRehearsal } from "./stage";

type Playback = ReturnType<typeof useRehearsal>;

export function Transport({ player, reveal }: { player: Playback; reveal: () => void }) {
  const { mode, track, selectTrack, speed, setSpeed, scrub, counter, stop, seek, step, play } = player;
  return <div className="rig-transport">
    <div className="rig-row">
      <button type="button" className="rig-play" onClick={() => { reveal(); play(); }}>
        {mode === "playing" ? <Pause /> : <Play />}{mode === "playing" ? "暂停" : mode === "paused" ? "继续试播" : "连续试播"}
      </button>
      <select aria-label="试播内容" value={track} onChange={e => { reveal(); selectTrack(e.target.value as Track); }}>
        <option value="turn">转头与表情</option><option value="eyes">眼部巡检</option>
      </select>
      <select aria-label="试播速度" value={speed} onChange={e => setSpeed(Number(e.target.value))}>
        <option value="0.25">0.25×</option><option value="0.5">0.5×</option><option value="1">1×</option>
      </select>
      <button type="button" onClick={() => { reveal(); stop(); }} title="停止试播并恢复手动姿态" aria-label="回到定姿"><RotateCcw /></button>
    </div>
    <div className="rig-scrub">
      <button type="button" aria-label="上一帧" onClick={() => { reveal(); step(-1); }}><ChevronLeft /></button>
      <input type="range" aria-label="试播时间轴" min={0} max={rehearsalFrames} step={1} defaultValue={0} ref={scrub}
        onChange={e => { reveal(); seek(e.target.valueAsNumber); }} />
      <button type="button" aria-label="下一帧" onClick={() => { reveal(); step(1); }}><ChevronRight /></button>
      <span className="rig-time"><span ref={counter}>0.00 s</span> / 12 s</span>
    </div>
  </div>;
}

type RangeProps = {
  label: string;
  value: number;
  min?: number;
  max?: number;
  output?: string;
  onChange: (n: number, gesture?: number) => void;
  gesture?: () => number;
};

function Range({ label, value, min = 0, max = 100, output, onChange, gesture }: RangeProps) {
  const drag = useRef<number | undefined>(undefined);
  const end = () => { drag.current = undefined; };
  const text = output ?? Number(value.toFixed(2)) + "%";
  return <label className="rig-range">
    <span>{label}</span>
    <input type="range" min={min} max={max} step={1} value={value} aria-label={label} aria-valuetext={text}
      onPointerDown={() => { drag.current = gesture?.(); }}
      onPointerUp={end} onPointerCancel={end} onBlur={end} onKeyDown={end}
      onChange={e => onChange(e.target.valueAsNumber, drag.current)} />
    <span>{text}</span>
  </label>;
}

type PoseProps = {
  model: AvatarModel;
  manual: RigParams;
  expression: Expression;
  active: boolean;
  onExpression: (patch: Partial<Expression>) => void;
  onHead: (pose: Gaze) => void;
};

export function PoseTools({ model, manual, expression, active, onExpression, onHead, gazeOnly, onGazeOnly, reset }:
  PoseProps & { gazeOnly: boolean; onGazeOnly: (enabled: boolean) => void; reset: () => void }) {
  const { poses, columns, center, limit } = inspectionGrid(model.turnProfile);
  const { gaze, open, mouth } = expression;
  const { angleX, angleY, eyeBallX, eyeBallY } = manual;
  const x = gazeOnly ? eyeBallX * limit : angleX;
  const y = gazeOnly ? eyeBallY * 12 : angleY;
  return <>
    <div className="rig-heading">
      <h3>{gazeOnly ? "视线方向" : "转头方向"}</h3>
      <div className="rig-row">
        <button type="button" aria-pressed={gazeOnly} onClick={() => onGazeOnly(!gazeOnly)}>仅转眼</button>
        <button type="button" onClick={reset}>回正</button>
      </div>
    </div>
    <div className="rig-angle">
      <div className="rig-grid" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
        role="group" aria-label={`${columns}×5 ${gazeOnly ? "视线" : "转头"}方向`}>
        {poses.map(p => <button type="button" key={p.x + "/" + p.y} aria-label={`X ${p.x} Y ${p.y}`}
          title={`X ${p.x} · Y ${p.y}`} aria-pressed={active && x === p.x && y === p.y}
          onClick={() => gazeOnly ? onExpression({ gaze: { x: p.x / limit, y: p.y / 12 } }) : onHead(p)}>
          {p === center ? "正" : <span />}
        </button>)}
      </div>
      <div>
        <strong>{gazeOnly ? "固定正脸" : `X ${+angleX.toFixed(1)} · Y ${+angleY.toFixed(1)}`}</strong>
        <p>{gazeOnly ? "点格子转眼。关闭后恢复原转头角度。" : model.turnProfile
          ? "日常 ±30，预检 ±45。上仰下俯，中心回正。" : "左右 ±18，上仰下俯，中心回正。"}</p>
        <p>{!active && "点选定姿会暂停试播。"}</p>
      </div>
    </div>
    <div className="rig-section">
      <div className="rig-heading">
        <h3>独立视线</h3>
        <div className="rig-row">
          <button type="button" aria-pressed={!!gaze && !eyeBallX && !eyeBallY} onClick={() => onExpression({ gaze: { x: 0, y: 0 } })}>看镜头</button>
          <button type="button" aria-pressed={!gaze} onClick={() => onExpression({ gaze: undefined })}>自动</button>
        </div>
      </div>
      <Range label="水平视线" min={-100} value={Math.round(100 * eyeBallX)}
        onChange={n => onExpression({ gaze: { x: n / 100, y: eyeBallY } })} />
      <Range label="垂直视线" min={-100} value={Math.round(100 * eyeBallY)}
        onChange={n => onExpression({ gaze: { x: eyeBallX, y: n / 100 } })} />
      <p>负值向左或向下。{cameraGaze(model.turnProfile) ? "自动时注视镜头。" : "自动时视线随头部移动。"}</p>
    </div>
    <div className="rig-section">
      <div className="rig-heading">
        <h3>表情</h3>
        <div className="rig-row">
          <button type="button" aria-pressed={open === .5} onClick={() => onExpression({ open: open === .5 ? 1 : .5 })}>半闭</button>
          <button type="button" aria-pressed={open === 0} onClick={() => onExpression({ open: open === 0 ? 1 : 0 })}>闭眼</button>
          <button type="button" aria-pressed={mouth === 1} onClick={() => onExpression({ mouth: mouth === 1 ? 0 : 1 })}>张嘴</button>
        </div>
      </div>
      <Range label="睁眼幅度" value={100 * open} onChange={n => onExpression({ open: n / 100 })} />
      <Range label="口型幅度" value={100 * mouth} onChange={n => onExpression({ mouth: n / 100 })} />
      <p>姿态、视线和表情仅供预览。</p>
    </div>
  </>;
}

export function EyeTools({ model, manual, active, onExpression, onHead, original, tune, gesture, compare, onCompare }:
  PoseProps & {
    original: EyeSettings;
    tune: (patch: EyeSettings, gesture?: number) => void;
    gesture: () => number;
    compare: boolean;
    onCompare: () => void;
  }) {
  const yaw = dailyYaw(model.turnProfile);
  const { upperLidFollow: lid, irisDownTravel: travel } = model;
  const changed = !sameEyes(original, model);
  const independent = model.parts.some(p => p.visible && p.opacity > .005 && (p.role === "eye_l_pupil" || p.role === "eye_r_pupil"));
  return <>
    <div className="rig-heading">
      <h3>眼部定姿</h3>
      <div className="rig-row">
        {[-yaw, 0, yaw].map((x, i) =>
          <button key={x} type="button" aria-pressed={active && manual.angleX === x && manual.angleY === 0}
            onClick={() => onHead({ x, y: 0 })}>{["左转", "正面", "右转"][i]}</button>)}
      </div>
    </div>
    <div className="rig-eye-checks">
      {eyeChecks.map(({ name, x, y, open }) =>
        <button type="button" key={name}
          aria-pressed={active && manual.eyeBallX === x && manual.eyeBallY === y && manual.eyeLOpen === open}
          onClick={() => onExpression({ gaze: { x, y }, open, mouth: 0 })}>{name}</button>)}
    </div>
    <p>先点下视，再切换左右转头。用「眼部巡检」慢放检查眼缘。</p>
    <div className="rig-section">
      <div className="rig-heading">
        <h3>下视校准</h3>
        <div className="rig-row">
          <button type="button" disabled={!changed} aria-pressed={compare} onClick={onCompare}>{compare ? "查看调整" : "对比原值"}</button>
          <button type="button" disabled={!changed} onClick={() => tune({
            upperLidFollow: original.upperLidFollow, irisDownTravel: original.irisDownTravel,
          })}>恢复原值</button>
        </div>
      </div>
      <Range label="上睑跟随" min={-1} max={eyeSettingLimit.upperLidFollow * 100} gesture={gesture}
        value={lid === undefined ? -1 : lid * 100} output={lid === undefined ? "旧版" : undefined}
        onChange={(v, group) => tune({ upperLidFollow: v < 0 ? undefined : v / 100 }, group)} />
      <p>最左沿用旧版双向收窄。0% 关闭下视联动，眨眼仍然有效。</p>
      <Range label="虹膜下移" max={eyeSettingLimit.irisDownTravel * 100} gesture={gesture}
        value={(travel ?? .13) * 100} onChange={(v, group) => tune({ irisDownTravel: v / 100 }, group)} />
      <p>{independent ? "按各眼锚点高度计，默认下移 13%。出现白缝时先检查虹膜上沿和蒙版。" : "本包没有可见的独立虹膜，调整下移量不会单独移动眼球。"}</p>
      <button type="button" disabled={travel === undefined} onClick={() => tune({ irisDownTravel: undefined })}>使用默认下移</button>
    </div>
    <p className="rig-tip">两项参数随角色包保存。对照包另含 24 格眼部特写，方便核对同一角度的变化。</p>
  </>;
}
