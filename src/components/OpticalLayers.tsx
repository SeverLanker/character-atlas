import type { PortraitMask } from "../document-optical";

/** Four pure-CSS optical layers. Portrait masks pull foil and grating off the face. */
export function OpticalLayers({ mask }: { mask: PortraitMask }) {
  return (
    <>
      <span className={`fx-holo fx-mask-${mask}`} aria-hidden="true" />
      <span className={`fx-grating fx-mask-${mask}`} aria-hidden="true" />
      <span className="fx-sheen" aria-hidden="true" />
      <span className="fx-bevel" aria-hidden="true" />
    </>
  );
}
