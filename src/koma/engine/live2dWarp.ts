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
import type { AvatarLandmarks } from '../types/rig';

/**
 * Live2D 3x3 Quadratic Bezier Parent Warp Cage for the Head.
 * Keeps head_base, facial features, bangs, and accessories locked in one unified
 * deformation coordinate system so eyes/brows never detach from cheeks or bangs.
 */
export interface HeadWarpCage {
  x0: number;
  y0: number;
  w: number;
  h: number;
  dx: Float32Array;
  dy: Float32Array;
}

export function buildHeadWarpCage(
  lm: AvatarLandmarks,
  ax: number,
  ay: number,
  intensity: number
): HeadWarpCage {
  const Rx = Math.max(0.04, lm.faceRadius.rx);
  const Ry = Math.max(0.045, lm.faceRadius.ry);

  const cageRx = Rx * 1.68;
  const cageRyTop = Ry * 1.55;
  const cageRyBot = Ry * 1.25;

  const x0 = lm.headCenter.x - cageRx;
  const y0 = lm.headCenter.y - cageRyTop;
  const w = cageRx * 2;
  const h = cageRyTop + cageRyBot;

  // Live2D Synthesize-Corners damping: prevent X+Y diagonal extremes from stacking linearly
  const cornerDamp = 1.0 - 0.18 * Math.abs(ax * ay);
  const ex = ax * cornerDamp * intensity;
  const ey = ay * cornerDamp * intensity;

  const dx = new Float32Array(9);
  const dy = new Float32Array(9);

  const rowYawScale = [0.84, 1.0, 0.72];
  const rowPitchShift = [0.135, 0.21, 0.12];
  const rowPitchWidth = [-0.045, 0.0, 0.042];

  for (let row = 0; row < 3; row++) {
    const yawW = rowYawScale[row];
    for (let col = 0; col < 3; col++) {
      const idx = row * 3 + col;

      let colShiftX = 0;
      if (col === 1) {
        colShiftX = ex * 0.28 * Rx;
      } else {
        const isFar = (ex >= 0 && col === 2) || (ex < 0 && col === 0);
        colShiftX = isFar ? -ex * 0.045 * Rx : ex * 0.095 * Rx;
      }

      const colNorm = col - 1;
      const pitchTaperX = colNorm * ey * rowPitchWidth[row] * Rx;
      let shiftY = -ey * rowPitchShift[row] * Ry;

      if (col !== 1) {
        shiftY += ey * 0.025 * Ry;
      }

      if (row === 2 && col !== 1) {
        const isFar = (ex >= 0 && col === 2) || (ex < 0 && col === 0);
        shiftY += (isFar ? -0.025 : 0.015) * Math.abs(ex) * Ry;
      }

      dx[idx] = colShiftX * yawW + pitchTaperX;
      dy[idx] = shiftY;
    }
  }

  return { x0, y0, w, h, dx, dy };
}

export function evalHeadWarpCage(
  cage: HeadWarpCage,
  x: number,
  y: number,
  outVec: [number, number]
): void {
  const uRaw = (x - cage.x0) / cage.w;
  const vRaw = (y - cage.y0) / cage.h;

  const u = Math.max(0, Math.min(1, uRaw));
  const v = Math.max(0, Math.min(1, vRaw));

  const du = uRaw < 0 ? -uRaw : uRaw > 1 ? uRaw - 1 : 0;
  const dv = vRaw < 0 ? -vRaw : vRaw > 1 ? vRaw - 1 : 0;
  const falloff = du === 0 && dv === 0 ? 1.0 : Math.exp(-(du * du * 0.55 + dv * dv * 0.42));

  const bu0 = (1 - u) * (1 - u);
  const bu1 = 2 * u * (1 - u);
  const bu2 = u * u;

  const bv0 = (1 - v) * (1 - v);
  const bv1 = 2 * v * (1 - v);
  const bv2 = v * v;

  const bu = [bu0, bu1, bu2];
  const bv = [bv0, bv1, bv2];

  let offX = 0;
  let offY = 0;
  for (let row = 0; row < 3; row++) {
    const wv = bv[row];
    const baseIdx = row * 3;
    for (let col = 0; col < 3; col++) {
      const weight = wv * bu[col];
      offX += weight * cage.dx[baseIdx + col];
      offY += weight * cage.dy[baseIdx + col];
    }
  }

  outVec[0] = offX * falloff;
  outVec[1] = offY * falloff;
}

/**
 * Aspect-correct 2D rotation around a pivot so non-square portraits (3:4, 9:16) never shear.
 */
export function rotateIsotropic(
  x: number,
  y: number,
  px: number,
  py: number,
  cosA: number,
  sinA: number,
  aspect: number
): [number, number] {
  const rx = (x - px) * aspect;
  const ry = y - py;
  const nx = rx * cosA - ry * sinA;
  const ny = rx * sinA + ry * cosA;
  return [px + nx / aspect, py + ny];
}
