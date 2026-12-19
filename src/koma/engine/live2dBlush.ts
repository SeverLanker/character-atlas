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
import type { AvatarLandmarks, PhysicsState, RigParams } from '../types/rig';
import { evalHeadWarpCage, rotateIsotropic, type HeadWarpCage } from './live2dWarp';
import type { Live2dWideTurn } from './live2dTurn';

/**
 * Renders soft rosy anime cheek blush patches right over the deformed cheek landmarks.
 */
export function drawCheekBlush(
  gl: WebGLRenderingContext,
  gpu: {
    locPos: number;
    locUv: number;
    locAlpha: number;
    uUseMask: WebGLUniformLocation | null;
    uMode: WebGLUniformLocation | null;
    uOpacity: WebGLUniformLocation | null;
    uColor: WebGLUniformLocation | null;
    blushPosBuf: WebGLBuffer;
    blushUvBuf: WebGLBuffer;
    blushAlphaBuf: WebGLBuffer;
    blushIdxBuf: WebGLBuffer;
  },
  lm: AvatarLandmarks,
  p: RigParams,
  phys: PhysicsState,
  headCage: HeadWarpCage,
  aspect: number,
  wide?: Live2dWideTurn,
): void {
  const azRad = ((p.angleZ * Math.PI) / 180.0) * 0.78;
  const bodyZRad = ((p.bodyAngleZ * Math.PI) / 180.0) * 0.52;
  const cosH = Math.cos(azRad);
  const sinH = Math.sin(azRad);
  const cosB = Math.cos(bodyZRad);
  const sinB = Math.sin(bodyZRad);

  const cheeks = [lm.leftCheek, lm.rightCheek];
  const rx = Math.max(0.015, Math.min(0.052, lm.faceRadius.rx * 0.29));
  const ry = Math.max(0.008, Math.min(0.028, lm.faceRadius.ry * 0.17));

  gl.uniform1i(gpu.uUseMask, 0);
  gl.uniform1i(gpu.uMode, 2);
  gl.uniform1f(gpu.uOpacity, Math.min(1, p.cheekBlush * 0.52));
  gl.uniform4f(gpu.uColor, 1.0, 0.44, 0.56, 1.0);

  gl.bindBuffer(gl.ARRAY_BUFFER, gpu.blushUvBuf);
  gl.vertexAttribPointer(gpu.locUv, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, gpu.blushAlphaBuf);
  gl.vertexAttribPointer(gpu.locAlpha, 1, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gpu.blushIdxBuf);

  const cageDelta: [number, number] = [0, 0];

  for (const c of cheeks) {
    const cheekX = wide ? wide.x('face', c.x, c.y) : c.x;
    const cheekY = wide ? wide.y('face', c.x, c.y) : c.y;
    evalHeadWarpCage(headCage, cheekX, cheekY, cageDelta);
    let cx = cheekX + cageDelta[0];
    let cy = cheekY + cageDelta[1];

    const [rxH, ryH] = rotateIsotropic(cx, cy, lm.headPivot.x, lm.headPivot.y, cosH, sinH, aspect);
    cx = rxH;
    cy = ryH - p.breath * 0.0075;

    const [bx, by] = rotateIsotropic(cx, cy, 0.5, 0.98, cosB, sinB, aspect);
    cx = bx + (p.bodyAngleX / 10.0) * 0.036 * (1 - cy);
    cy = by + phys.bounce.offsetY * 0.042;

    const quad = new Float32Array([
      cx - rx, cy - ry,
      cx + rx, cy - ry,
      cx - rx, cy + ry,
      cx + rx, cy + ry,
    ]);
    gl.bindBuffer(gl.ARRAY_BUFFER, gpu.blushPosBuf);
    gl.bufferData(gl.ARRAY_BUFFER, quad, gl.DYNAMIC_DRAW);
    gl.vertexAttribPointer(gpu.locPos, 2, gl.FLOAT, false, 0, 0);
    gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
  }
}
