/*! KomaRig (8d8ce80)
MIT License

Copyright (c) 2026 haskaomni

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
import { portraitTurn } from './portraitTurn';
import { asaeV2 } from './asaeV2';
import { asaeTurn } from './asaeTurn';
import type { AvatarModel, PortraitCalibration, RigParams } from '../types/rig';
import type { LoadedPartGPU } from './live2dMesh';

export type Live2dCalibratedTurn = ReturnType<typeof portraitTurn> | ReturnType<typeof asaeV2>;
export type Live2dWideTurn = Live2dCalibratedTurn | ReturnType<typeof asaeTurn>;

/** portrait-v1 uses the generic calibration; other profiles keep the dedicated Asae paths. */
export function portraitCalibrationOf(model: AvatarModel): PortraitCalibration | undefined {
  return model.turnProfile === 'portrait-v1' ? model.portraitCalibration : undefined;
}

export function resolveEyeMaskTextures(
  model: AvatarModel,
  partCache: Map<string, LoadedPartGPU>,
  portrait: PortraitCalibration | undefined,
): { eyeLTex: WebGLTexture | null; eyeRTex: WebGLTexture | null } {
  let eyeLTex: WebGLTexture | null = null;
  let eyeRTex: WebGLTexture | null = null;
  if (portrait) {
    eyeLTex = partCache.get(portrait.leftMask)?.texture ?? null;
    eyeRTex = partCache.get(portrait.rightMask)?.texture ?? null;
  } else if (model.turnProfile === 'asae-45-v2') {
    // The sclera, lashes and hidden clip share a role. Select the aperture
    // explicitly, even after layers are reordered or a texture is replaced.
    eyeLTex = partCache.get('l_clip')?.texture ?? null;
    eyeRTex = partCache.get('r_clip')?.texture ?? null;
  } else {
    for (const gpu of partCache.values()) {
      if (gpu.role === 'eye_l') eyeLTex = gpu.texture;
      else if (gpu.role === 'eye_r') eyeRTex = gpu.texture;
    }
  }
  return { eyeLTex, eyeRTex };
}

export function resolveLive2dTurn(
  model: AvatarModel,
  params: RigParams,
  portrait: PortraitCalibration | undefined,
): { calibrated: Live2dCalibratedTurn | undefined; wide: Live2dWideTurn | undefined } {
  const calibrated = portrait ? portraitTurn(model, portrait, params.angleX, params.angleY)
    : model.turnProfile === 'asae-45-v2' ? asaeV2(params.angleX, params.angleY) : undefined;
  const wide = calibrated ?? (model.turnProfile === 'asae-45-v1' ? asaeTurn(params.angleX, params.angleY) : undefined);
  return { calibrated, wide };
}
