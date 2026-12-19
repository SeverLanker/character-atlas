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
import { hairWarp } from './hairWarp';
import type { AvatarLandmarks, PhysicsState, RigParams, RigPart } from '../types/rig';
import { eyeAperture, smoothstep } from './live2dMath';
import type { LoadedPartGPU } from './live2dMesh';
import { evalHeadWarpCage, rotateIsotropic, type HeadWarpCage } from './live2dWarp';
import type { Live2dWideTurn } from './live2dTurn';

/**
 * Core Live2D ArtMesh vertex deformer (Atelier Gaze-First + Unified 3x3 Warp Cage).
 */
export function computePartDeformation(
  gpu: LoadedPartGPU,
  part: RigPart,
  lm: AvatarLandmarks,
  p: RigParams,
  phys: PhysicsState,
  headCage: HeadWarpCage,
  aspect: number,
  perspective: boolean,
  wide?: Live2dWideTurn
): { opacity: number; maskOffset: [number, number] } {
  const base = gpu.basePos;
  const out = gpu.deformedPos;
  const vAlpha = gpu.vertexAlphas;
  const count = base.length / 2;

  const ax = wide ? 0 : p.angleX / 30.0;
  const ay = p.angleY / 30.0;
  const azRad = ((p.angleZ * Math.PI) / 180.0) * 0.78;
  const bodyX = p.bodyAngleX / 10.0;
  const bodyZRad = ((p.bodyAngleZ * Math.PI) / 180.0) * 0.52;

  const headBlend = part.followHead;
  const sinH = Math.sin(azRad * headBlend);
  const cosH = Math.cos(azRad * headBlend);
  const sinB = Math.sin(bodyZRad);
  const cosB = Math.cos(bodyZRad);

  let hairAngle = 0;
  let isSkirt = false;
  if (part.role === 'twin_tail_l') hairAngle = phys.hairL.angle;
  else if (part.role === 'twin_tail_r') hairAngle = phys.hairR.angle;
  else if (part.role === 'front_hair') hairAngle = phys.bangs.angle;
  else if (part.role === 'back_hair') hairAngle = phys.backHair.angle;
  else if (part.role === 'accessory') hairAngle = phys.accessory.angle;
  else if (part.role === 'skirt_front') {
    hairAngle = phys.skirtFront.angle;
    isSkirt = true;
  } else if (part.role === 'skirt_back') {
    hairAngle = phys.skirtBack.angle;
    isSkirt = true;
  }

  let layerOpacity = part.opacity;
  const closed = part.role === 'mouth';
  let lips;
  if (closed || part.role === 'mouth_open') {
    const opacity = closed ? 1.0 - smoothstep(0.05, 0.15, p.mouthOpenY) : smoothstep(0.1, 0.24, p.mouthOpenY);
    lips = wide && 'mouth' in wide ? wide.mouth(part.id, p.mouthOpenY, opacity) : undefined;
    if (!lips) layerOpacity *= opacity;
  } else if (part.role === 'eye_l_pupil') {
    layerOpacity *= smoothstep(0.12, 0.3, p.eyeLOpen);
  } else if (part.role === 'eye_r_pupil') {
    layerOpacity *= smoothstep(0.12, 0.3, p.eyeROpen);
  } else if (part.role === 'eye_l') {
    layerOpacity *= smoothstep(0.03, 0.22, p.eyeLOpen);
  } else if (part.role === 'eye_r') {
    layerOpacity *= smoothstep(0.03, 0.22, p.eyeROpen);
  }

  if (layerOpacity <= 0.004) return { opacity: 0, maskOffset: [0, 0] };

  const bounceY = phys.bounce.offsetY * 0.042;
  const bounceSquash = 1.0 + phys.bounce.offsetY * 0.032;
  const headScale = Math.max(0.28, Math.min(1.25, lm.faceRadius.rx / 0.15));
  const neckRadiusX = Math.max(0.035, lm.faceRadius.rx * 1.15);
  const neckRadiusY = Math.max(0.04, lm.faceRadius.ry * 0.95);

  const leftAperture = eyeAperture(p.eyeLOpen, p.eyeBallY);
  const rightAperture = eyeAperture(p.eyeROpen, p.eyeBallY);

  // Lively gaze tracking protected inside sclera by WebGL Clipping Mask
  let maskOffset: [number, number] = [0, 0];
  if (part.role === 'eye_l_pupil') {
    maskOffset = [p.eyeBallX * lm.leftEye.w * 0.17, -p.eyeBallY * lm.leftEye.h * 0.13];
  } else if (part.role === 'eye_r_pupil') {
    maskOffset = [p.eyeBallX * lm.rightEye.w * 0.17, -p.eyeBallY * lm.rightEye.h * 0.13];
  }

  // The pupil and its mask must use exactly the same translation.
  if (wide && (part.role === 'eye_l_pupil' || part.role === 'eye_r_pupil')) {
    maskOffset[0] += wide.irisOffset(part.id);
    maskOffset[1] *= wide.verticalTravel;
  }

  const warp = perspective ? hairWarp(part, lm, ax, ay) : undefined;
  const cageDelta: [number, number] = [0, 0];
  const Rx = Math.max(0.04, lm.faceRadius.rx);
  const Ry = Math.max(0.045, lm.faceRadius.ry);
  const cornerDamp = 1.0 - 0.18 * Math.abs(ax * ay);

  const isFaceFeature =
    part.role === 'eye_l' ||
    part.role === 'eye_r' ||
    part.role === 'eye_l_pupil' ||
    part.role === 'eye_r_pupil' ||
    part.role === 'eye_closed' ||
    part.role === 'eyebrows' ||
    part.role === 'mouth' ||
    part.role === 'mouth_open';

  for (let i = 0; i < count; i++) {
    const ux = base[i * 2];
    const uy = base[i * 2 + 1];
    let x = ux;
    let y = uy;
    let alphaMul = lips?.alpha(uy) ?? 1.0;

    // 1) Local part expression deformations (in head-local space before warp cage)
    if (part.role === 'eye_l') {
      const ey = lm.leftEye.y + lm.leftEye.h * 0.14;
      const openScale = leftAperture;
      y = ey + (y - ey) * openScale;
    } else if (part.role === 'eye_r') {
      const ey = lm.rightEye.y + lm.rightEye.h * 0.14;
      const openScale = rightAperture;
      y = ey + (y - ey) * openScale;
    } else if (part.role === 'eye_l_pupil') {
      const ey = lm.leftEye.y + lm.leftEye.h * 0.14;
      const openScale = leftAperture;
      x += maskOffset[0];
      y = ey + (y + maskOffset[1] - ey) * openScale;
    } else if (part.role === 'eye_r_pupil') {
      const ey = lm.rightEye.y + lm.rightEye.h * 0.14;
      const openScale = rightAperture;
      x += maskOffset[0];
      y = ey + (y + maskOffset[1] - ey) * openScale;
    } else if (part.role === 'eye_closed') {
      const isLeft = ux < lm.headCenter.x;
      const openVal = isLeft ? p.eyeLOpen : p.eyeROpen;
      alphaMul = 1.0 - smoothstep(0.06, 0.34, openVal);
      y += (1.0 - openVal) * 0.003 * headScale;
    } else if (part.role === 'eyebrows') {
      const isLeft = ux < lm.headCenter.x;
      const browCenter = isLeft ? lm.leftBrow : lm.rightBrow;
      const localX = ux - browCenter.x;
      y -= p.browY * 0.014 * headScale;
      const tiltSlope = p.browY * 0.18 * (isLeft ? -1 : 1);
      y += localX * tiltSlope;
    } else if (part.role === 'mouth_open') {
      const my = lm.mouth.y;
      const openT = smoothstep(0.1, 1.0, p.mouthOpenY);
      const scaleY = 0.48 + 0.68 * openT;
      const scaleX = 0.92 + 0.14 * openT;
      x = lm.mouth.x + (x - lm.mouth.x) * scaleX;
      y = my + (y - my) * scaleY;
    } else if (part.role === 'mouth') {
      y += p.mouthOpenY * 0.002 * headScale * (lips?.closedMotion ?? 1);
    }

    // 2) Hair, Skirt & Accessory spring-damper pendulum bend (with cloth hem wind flutter)
    if (part.physicsWeight > 0.01 && (Math.abs(hairAngle) > 0.0001 || (isSkirt && p.wind > 0.04))) {
      const dyRoot = Math.max(0, y - part.pivot.y);
      const span = Math.max(0.22, (isSkirt ? 0.94 : 0.85) - part.pivot.y);
      const tLen = Math.min(1.28, dyRoot / span);
      const bend = tLen * tLen;

      if (isSkirt) {
        const sideDist = x - part.pivot.x;
        const phaseOff = part.role === 'skirt_back' ? 1.4 : 0.0;
        const hemWaveX =
          Math.sin(phys.windPhase * 2.1 + x * 11.0 + y * 5.0 + phaseOff) *
          (0.0045 + 0.009 * p.wind) *
          bend;
        const hemWaveY =
          Math.cos(phys.windPhase * 2.4 + x * 9.5 + phaseOff) *
          (0.0022 + 0.0045 * p.wind) *
          bend;
        const flare = (Math.abs(hairAngle) * 0.045 + Math.max(0, -phys.bounce.velY) * 0.025) * bend;
        x += (hairAngle * 0.072 * bend + hemWaveX + sideDist * flare) * part.physicsWeight;
        y += (-Math.abs(hairAngle) * 0.014 * bend + hemWaveY) * part.physicsWeight;
      } else {
        const swayScale = 0.45 + 0.55 * headScale;
        const windRipple =
          p.wind > 0.05
            ? Math.sin(phys.windPhase * 1.9 + y * 9.0 + (part.role === 'twin_tail_r' ? 1.1 : 0)) *
              0.0045 *
              p.wind *
              bend *
              swayScale
            : 0;
        x += (hairAngle * 0.095 * bend * swayScale + windRipple) * part.physicsWeight;
        y -= Math.abs(hairAngle) * 0.016 * bend * swayScale * part.physicsWeight;
      }
    }

    // 3) Unified Live2D 3x3 Parent Warp Cage + Calibrated Micro-Parallax + Isotropic Head Roll
    if (wide) {
      const projectedX = wide.x(part.id, x, y);
      y = wide.y(part.id, x, y);
      x = projectedX;
    }
    if (headBlend > 0.001) {
      evalHeadWarpCage(headCage, x, y, cageDelta);
      x += cageDelta[0] * headBlend;
      y += cageDelta[1] * headBlend;

      const microScale = 0.55;
      if (part.role === 'front_hair' || part.role === 'accessory') {
        x += ax * 0.055 * Rx * cornerDamp * microScale * headBlend;
        y += -ay * 0.032 * Ry * cornerDamp * microScale * headBlend;
      } else if (part.role === 'back_hair') {
        const upperWeight = smoothstep(lm.headPivot.y + 0.35, lm.headCenter.y - 0.02, uy);
        x -= ax * 0.17 * Rx * cornerDamp * microScale * (0.35 + 0.65 * upperWeight);
        y += ay * 0.09 * Ry * cornerDamp * microScale * upperWeight;
      } else if (isFaceFeature) {
        x += ax * 0.028 * Rx * cornerDamp * microScale * headBlend;
        y += -ay * 0.018 * Ry * cornerDamp * microScale * headBlend;
      }

      if (warp) {
        const weight = warp.amount(uy) * cornerDamp * headBlend;
        x += (warp.dx + (ux - warp.pivot) * warp.scaleX) * weight;
        y += warp.dy * weight;
      }
      const [rx, ry] = rotateIsotropic(x, y, lm.headPivot.x, lm.headPivot.y, cosH, sinH, aspect);
      x = rx;
      y = ry;
    }

    // 4) Body Breathing, Bust Physics, Soft Neck-Spline Follow
    const torsoWeight = smoothstep(lm.headPivot.y - 0.04, lm.headPivot.y + 0.12, uy);
    if (part.role === 'body') {
      const ndx = (ux - lm.headPivot.x) / neckRadiusX;
      const ndy = (uy - (lm.headPivot.y - neckRadiusY * 0.15)) / neckRadiusY;
      const nDist2 = ndx * ndx + ndy * ndy;
      if (nDist2 < 2.6 && uy < lm.headPivot.y + neckRadiusY * 0.65) {
        const neckInf =
          Math.exp(-nDist2 * 1.35) *
          smoothstep(lm.headPivot.y + neckRadiusY * 0.6, lm.headPivot.y - neckRadiusY * 0.35, uy);
        x += ax * 0.009 * headScale * neckInf * 0.65;
        y -= ay * 0.007 * headScale * neckInf * 0.65;
      }

      const bx = (ux - lm.bustCenter.x) / Math.max(0.06, lm.bustCenter.w * 0.65);
      const by = (uy - lm.bustCenter.y) / Math.max(0.06, lm.bustCenter.h * 0.65);
      const bDist2 = bx * bx + by * by;
      if (bDist2 < 2.8) {
        const bInf = Math.exp(-bDist2 * 1.45);
        x += phys.bust.offsetX * 0.08 * bInf;
        y += phys.bust.offsetY * 0.095 * bInf;
      }
      x += (ux - 0.5) * p.breath * 0.015 * torsoWeight;
      y -= p.breath * 0.0085 * torsoWeight;
    } else {
      y -= p.breath * 0.0075;
    }

    // 5) Global Body Sway (isotropic rotation around lower spine)
    {
      const spineX = 0.5;
      const spineY = 0.98;
      const liftFactor = Math.max(0, 1.0 - uy);
      const leanX = bodyX * 0.036 * liftFactor;
      const [bx, by] = rotateIsotropic(x, y, spineX, spineY, cosB, sinB, aspect);
      x = bx + leanX;
      y = by;
    }

    // 6) Click Bounce ("ぴょん") global hop & elastic stretch
    y = 0.98 + (y - 0.98) * bounceSquash + bounceY;

    out[i * 2] = x;
    out[i * 2 + 1] = y;
    vAlpha[i] = alphaMul;
  }

  return { opacity: layerOpacity, maskOffset };
}
