import { useState, useSyncExternalStore } from "react";
import { docStyleOptions, saveDocStyle, useDocStyle, type DocStyle } from "../doc-style";
import {
  holoIntensityOptions,
  saveDocumentOptical,
  useDocumentOptical,
  type HoloIntensity,
  type OpticalFinish,
} from "../document-optical";
import { reducedMotion, subscribeReducedMotion } from "../motion";

/**
 * One document-appearance control set: optical finish, holographic intensity,
 * idle float, and optional knockout skins. Shared by the wallet and settings.
 */
export function OpticalControls({ variant = "wallet" }: { variant?: "wallet" | "settings" }) {
  const optical = useDocumentOptical();
  const style = useDocStyle();
  const [error, setError] = useState(false);
  const reduced = useSyncExternalStore(subscribeReducedMotion, reducedMotion, () => false);
  function saveOptical(patch: { finish?: OpticalFinish; intensity?: HoloIntensity; float?: boolean }) {
    setError(!saveDocumentOptical(patch));
  }
  function saveStyle(value: DocStyle) {
    setError(!saveDocStyle(value));
  }
  const controls = (
    <div className="optical-controls">
      <div className="optical-segment" role="group" aria-label="光学材质">
        <button type="button" aria-pressed={optical.finish === "upgraded"} onClick={() => saveOptical({ finish: "upgraded" })}>
          升级版光学材质
        </button>
        <button type="button" aria-pressed={optical.finish === "original"} onClick={() => saveOptical({ finish: "original" })}>
          原版平淡对比
        </button>
      </div>
      <div className="optical-segment" role="group" aria-label="全息强度">
        {holoIntensityOptions.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={optical.intensity === option.value}
            onClick={() => saveOptical({ intensity: option.value })}
          >
            {option.label}
          </button>
        ))}
      </div>
      <button
        type="button"
        className="optical-float"
        aria-pressed={optical.float}
        disabled={reduced}
        onClick={() => saveOptical({ float: !optical.float })}
      >
        {optical.float ? "轻柔悬浮中" : "轻柔悬浮"}
      </button>
      <label className="optical-skin">
        <span>视频皮肤</span>
        <select value={style} onChange={(event) => saveStyle(event.target.value as DocStyle)}>
          {docStyleOptions.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
      </label>
      {error && <p role="status">本次已生效，但未能保存到本机。</p>}
    </div>
  );
  if (variant === "settings") {
    return (
      <section className="document-appearance" aria-label="证件外观">
        <h3>证件外观</h3>
        {controls}
        <p className="app-theme-note">
          材质和视频皮肤是同一组本机显示设置，不改证件资料。默认是升级版光学材质和中等全息强度：全息箔、光栅、覆膜扫光和金属倒角按证件类型区分磨砂聚碳酸酯、酒红皮革、奶油纸、藏青布纹、冷覆膜和暖灰挂绳牌。原版平淡对比回到较平的外观。掌声、霓虹和舞台是可选的镂空视频皮肤；升级时视频收在姓名字带，原版保持整卡镂空。经典纸质不播放视频。护照与警官证仍按小册子打开。减少动态效果时不倾斜、不悬浮，视频静止。
        </p>
      </section>
    );
  }
  return controls;
}
