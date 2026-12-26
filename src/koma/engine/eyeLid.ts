import type { AvatarLandmarks } from '../types/rig';
import { eyeAperture, smoothstep } from './live2dMath';

export const eyeSettingLimit = { upperLidFollow: .35, irisDownTravel: .5 } as const;

export function validEyeSetting(key: keyof typeof eyeSettingLimit, value: unknown): value is number {
  return typeof value === "number" && value >= 0 && value <= eyeSettingLimit[key];
}

export function downGaze(y: number) {
  return Math.min(1, Math.max(0, -y));
}

// Animated poses settle over 60 ms (one time constant). Static renders use the target directly.
export function followGaze(previous: number | undefined, y: number, dt: number) {
  const target = downGaze(y);
  return previous === undefined || dt <= 0 ? target : target + (previous - target) * Math.exp(-dt / .06);
}

export function eyeLid(eye: AvatarLandmarks['leftEye'], open: number, gazeY: number,
  follow: number | undefined, down = downGaze(gazeY)) {
  const pivot = eye.y + eye.h * .14;
  // A configured upper lid replaces the legacy two-sided squeeze. The blink still owns closure.
  const aperture = eyeAperture(open, follow === undefined ? gazeY : 0);
  const drop = (follow ?? 0) * eye.h * down * Math.max(0, Math.min(1, open));
  return { pivot, aperture, drop, top: pivot - eye.h * .38, bottom: pivot + eye.h * .38 };
}

export type EyeLid = ReturnType<typeof eyeLid>;

export function eyeY(y: number, lid: EyeLid) {
  const blink = lid.pivot + (y - lid.pivot) * lid.aperture;
  // Translate the upper lash as a strip, tapering through the white to a fixed lower rim.
  return lid.drop ? blink + lid.drop * (1 - smoothstep(lid.top, lid.bottom, y)) : blink;
}
