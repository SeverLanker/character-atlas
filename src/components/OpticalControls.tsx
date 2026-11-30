import { useState } from "react";
import {
  holoIntensityOptions,
  saveDocumentOptical,
  useDocumentOptical,
  type HoloIntensity,
  type OpticalFinish,
} from "../document-optical";
import { reducedMotion } from "../motion";

/** Finish, holographic intensity, and idle float. Shared by the wallet and settings. */
export function OpticalControls({ variant = "wallet" }: { variant?: "wallet" | "settings" }) {
  const optical = useDocumentOptical();
  const [error, setError] = useState(false);
  const reduced = reducedMotion();
  function save(patch: { finish?: OpticalFinish; intensity?: HoloIntensity; float?: boolean }) {
    setError(!saveDocumentOptical(patch));
  }
  const controls = (
    <div className="optical-controls">
      <div className="optical-segment" role="group" aria-label="光学材质">
        <button type="button" aria-pressed={optical.finish === "upgraded"} onClick={() => save({ finish: "upgraded" })}>
          升级版光学材质
        </button>
        <button type="button" aria-pressed={optical.finish === "original"} onClick={() => save({ finish: "original" })}>
          原版平淡对比
        </button>
      </div>
      <div className="optical-segment" role="group" aria-label="全息强度">
        {holoIntensityOptions.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={optical.intensity === option.value}
            onClick={() => save({ intensity: option.value })}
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
        onClick={() => save({ float: !optical.float })}
      >
        {optical.float ? "轻柔悬浮中" : "轻柔悬浮"}
      </button>
      {error && <p role="status">本次已生效，但未能保存到本机。</p>}
    </div>
  );
  if (variant === "settings") {
    return (
      <section className="optical-preference" aria-label="证件光学材质">
        <h3>证件光学材质</h3>
        {controls}
        <p className="app-theme-note">
          升级版为证件加上全息箔、光栅、覆膜扫光和金属倒角，并按类型区分磨砂聚碳酸酯、酒红皮革、奶油纸、藏青布纹、冷覆膜和暖灰挂绳牌。中等为默认强度。原版平淡对比回到较平的外观。镂空视频仍可用：升级时视频收在姓名字带，原版保持整卡镂空。护照与警官证仍按小册子打开。此设置只存在本机，不改证件资料。减少动态效果时不倾斜、不悬浮。
        </p>
      </section>
    );
  }
  return controls;
}
