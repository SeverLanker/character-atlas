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
import { revealOpacity } from './turnKeyforms';
import type { AvatarModel, PhysicsState, RigParams, RigPart } from '../types/rig';
import { compileShader, FRAG_SRC, VERT_SRC } from './live2dShaders';
import { createPartGPU, disposePartGPU, type LoadedPartGPU } from './live2dMesh';
import { buildHeadWarpCage } from './live2dWarp';
import { portraitCalibrationOf, resolveEyeMaskTextures, resolveLive2dTurn } from './live2dTurn';
import { computePartDeformation } from './live2dDeform';
import { drawCheekBlush } from './live2dBlush';
import { eyeLid } from './eyeLid';
import type { Live2dWideTurn } from './live2dTurn';

export interface CameraTransform {
  panX: number; // Normalized canvas width offset
  panY: number; // Normalized canvas height offset
  zoom: number; // 0.5 .. 3.0
}

export class Live2DWebGLRenderer {
  private canvas: HTMLCanvasElement;
  private gl: WebGLRenderingContext;
  private program: WebGLProgram;
  private locPos: number;
  private locUv: number;
  private locAlpha: number;
  private uResolution: WebGLUniformLocation | null;
  private uModelSize: WebGLUniformLocation | null;
  private uPan: WebGLUniformLocation | null;
  private uZoom: WebGLUniformLocation | null;
  private uOpacity: WebGLUniformLocation | null;
  private uMode: WebGLUniformLocation | null;
  private uColor: WebGLUniformLocation | null;
  private uTex: WebGLUniformLocation | null;
  private uMaskTex: WebGLUniformLocation | null;
  private uUseMask: WebGLUniformLocation | null;
  private uLid: WebGLUniformLocation | null;
  private uIris: WebGLUniformLocation | null;
  private uLashTrim: WebGLUniformLocation | null;
  private uMaskOffset: WebGLUniformLocation | null;

  private partCache = new Map<string, LoadedPartGPU>();

  private blushPosBuf: WebGLBuffer;
  private blushUvBuf: WebGLBuffer;
  private blushAlphaBuf: WebGLBuffer;
  private blushIdxBuf: WebGLBuffer;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl', {
      alpha: true,
      premultipliedAlpha: false,
      antialias: true,
      preserveDrawingBuffer: false,
    });
    if (!gl) {
      throw new Error('WebGL is not supported in this browser.');
    }
    this.gl = gl;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    const program = gl.createProgram()!;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(`Program link error: ${gl.getProgramInfoLog(program)}`);
    }
    this.program = program;
    gl.useProgram(program);

    this.locPos = gl.getAttribLocation(program, 'a_pos');
    this.locUv = gl.getAttribLocation(program, 'a_uv');
    this.locAlpha = gl.getAttribLocation(program, 'a_alpha');

    this.uResolution = gl.getUniformLocation(program, 'u_resolution');
    this.uModelSize = gl.getUniformLocation(program, 'u_modelSize');
    this.uPan = gl.getUniformLocation(program, 'u_pan');
    this.uZoom = gl.getUniformLocation(program, 'u_zoom');
    this.uOpacity = gl.getUniformLocation(program, 'u_opacity');
    this.uMode = gl.getUniformLocation(program, 'u_mode');
    this.uColor = gl.getUniformLocation(program, 'u_color');
    this.uTex = gl.getUniformLocation(program, 'u_tex');
    this.uMaskTex = gl.getUniformLocation(program, 'u_maskTex');
    this.uUseMask = gl.getUniformLocation(program, 'u_useMask');
    this.uLid = gl.getUniformLocation(program, 'u_lid');
    this.uIris = gl.getUniformLocation(program, 'u_iris');
    this.uLashTrim = gl.getUniformLocation(program, 'u_lashTrim');
    this.uMaskOffset = gl.getUniformLocation(program, 'u_maskOffset');

    this.blushPosBuf = gl.createBuffer()!;
    this.blushUvBuf = gl.createBuffer()!;
    this.blushAlphaBuf = gl.createBuffer()!;
    this.blushIdxBuf = gl.createBuffer()!;

    gl.bindBuffer(gl.ARRAY_BUFFER, this.blushUvBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.blushAlphaBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.blushIdxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 1, 3, 2]), gl.STATIC_DRAW);

    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  public addPart(part: RigPart, image: HTMLImageElement): void {
    const previous = this.partCache.get(part.id);
    this.partCache.set(part.id, createPartGPU(this.gl, part, image));
    if (previous) disposePartGPU(this.gl, previous);
  }

  public resize(width: number, height: number, dpr: number): void {
    const targetW = Math.max(1, Math.round(width * dpr));
    const targetH = Math.max(1, Math.round(height * dpr));
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }
    this.gl.viewport(0, 0, targetW, targetH);
  }

  public render(
    model: AvatarModel,
    params: RigParams,
    physics: PhysicsState,
    camera: CameraTransform,
    options: { showMesh: boolean; highlightedPartId: string | null }
  ): void {
    const gl = this.gl;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.program);

    const w = this.canvas.width;
    const h = this.canvas.height;
    const mw = model.width || 864;
    const mh = model.height || 1152;
    const aspect = mw / Math.max(1, mh);

    gl.uniform2f(this.uResolution, w, h);
    gl.uniform2f(this.uModelSize, mw, mh);
    gl.uniform2f(this.uPan, camera.panX, camera.panY);
    gl.uniform1f(this.uZoom, camera.zoom);
    gl.uniform1i(this.uTex, 0);
    gl.uniform1i(this.uMaskTex, 1);

    gl.enableVertexAttribArray(this.locPos);
    gl.enableVertexAttribArray(this.locUv);
    gl.enableVertexAttribArray(this.locAlpha);

    // Lookup sclera textures for Live2D Clipping Mask (eye_l_pupil -> eye_l, eye_r_pupil -> eye_r)
    const portrait = portraitCalibrationOf(model);
    const { eyeLTex, eyeRTex } = resolveEyeMaskTextures(model, this.partCache, portrait);

    // Build unified Atelier 3x3 Live2D Parent Warp Cage (restrained, zero-distortion head curve)
    const { calibrated, wide } = resolveLive2dTurn(model, params, portrait);
    const ax = wide ? 0 : params.angleX / 30.0;
    const ay = params.angleY / 30.0;
    const headCage = buildHeadWarpCage(model.landmarks, ax, ay, 0.62);

    const leftLid = eyeLid(model.landmarks.leftEye, params.eyeLOpen, params.eyeBallY, model.upperLidFollow, physics.lidDown);
    const rightLid = eyeLid(model.landmarks.rightEye, params.eyeROpen, params.eyeBallY, model.upperLidFollow, physics.lidDown);
    let blushDrawn = false;

    for (const part of model.parts) {
      const shouldDrawBlush =
        model.createdWith === 'local-smart' ? params.cheekBlush > 0.25 : params.cheekBlush > 0.02;
      if (!blushDrawn && part.zIndex > 45 && shouldDrawBlush) {
        this.drawBlush(model.landmarks, params, physics, headCage, aspect, wide);
        blushDrawn = true;
      }

      const reveal = part.visible ? 1 : revealOpacity(portrait?.keyforms, part.id, params.angleX);
      if (reveal * part.opacity <= 0.005) continue;

      const key = part.id;
      const gpu = this.partCache.get(key);
      if (!gpu || gpu.triIndices.length === 0) continue;

      const lid = part.role === 'eye_l' || part.role === 'eye_l_pupil' ? leftLid
        : part.role === 'eye_r' || part.role === 'eye_r_pupil' ? rightLid : undefined;
      const { opacity: partOpacity, maskOffset } = computePartDeformation(
        gpu,
        part,
        model.landmarks,
        params,
        physics,
        headCage,
        aspect,
        model.hairPerspective === true,
        lid,
        wide,
        model.irisDownTravel
      );
      if (partOpacity * reveal <= 0.004) continue;

      gl.bindBuffer(gl.ARRAY_BUFFER, gpu.posBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, gpu.deformedPos, gl.DYNAMIC_DRAW);
      gl.vertexAttribPointer(this.locPos, 2, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, gpu.uvBuffer);
      gl.vertexAttribPointer(this.locUv, 2, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, gpu.alphaBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, gpu.vertexAlphas, gl.DYNAMIC_DRAW);
      gl.vertexAttribPointer(this.locAlpha, 1, gl.FLOAT, false, 0, 0);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, gpu.texture);

      // Clip pupils cleanly inside sclera alpha mask (Live2D ID Clipping Mask)
      const useMask =
        (part.role === 'eye_l_pupil' && eyeLTex !== null) ||
        (part.role === 'eye_r_pupil' && eyeRTex !== null);

      if (useMask && lid) {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, part.role === 'eye_l_pupil' ? eyeLTex : eyeRTex);
        gl.uniform1i(this.uUseMask, 1);
        gl.uniform2f(this.uMaskOffset, maskOffset[0], maskOffset[1]);
        const left = part.role === 'eye_l_pupil';
        const socket = left ? calibrated?.left : calibrated?.right;
        // Undo the lid warp only in the iris sample, leaving the mask attached to the white.
        gl.uniform3f(this.uLid, lid.top, lid.bottom, lid.drop * (socket?.irisHeight ?? 1));
        if (socket) {
          // Keep the eye white as the aperture and sample the full iris behind
          // it. Both remain on the original UVs when the front pose is open.
          const sx = socket.irisWidth, sy = socket.irisHeight * lid.aperture;
          const centre = left ? model.landmarks.leftEye : model.landmarks.rightEye;
          gl.uniform4f(this.uIris, centre.x, lid.pivot, sx === 1 && sy === 1 ? 0 : sx, sy);
        } else {
          gl.uniform4f(this.uIris, 0, 0, 0, 0);
        }
      } else {
        gl.uniform1i(this.uUseMask, 0);
        gl.uniform2f(this.uMaskOffset, 0, 0);
      }

      gl.uniform1i(this.uMode, 0);
      gl.uniform1f(this.uLashTrim, wide?.lashTrim(part.id) ?? 0);
      gl.uniform1f(this.uOpacity, partOpacity * reveal);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gpu.triIndexBuffer);
      gl.drawElements(gl.TRIANGLES, gpu.triIndices.length, gl.UNSIGNED_SHORT, 0);

      const isHighlighted = options.highlightedPartId === part.id;
      if (options.showMesh || isHighlighted) {
        gl.uniform1i(this.uUseMask, 0);
        gl.uniform1i(this.uMode, 1);
        gl.uniform1f(this.uOpacity, 1.0);
        if (isHighlighted) {
          gl.uniform4f(this.uColor, 0.91, 0.36, 0.16, 0.85);
        } else if (part.depth < -0.25) {
          gl.uniform4f(this.uColor, 0.05, 0.58, 0.53, 0.36);
        } else if (part.role === 'body') {
          gl.uniform4f(this.uColor, 0.85, 0.39, 0.18, 0.34);
        } else {
          gl.uniform4f(this.uColor, 0.15, 0.31, 0.86, 0.42);
        }
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gpu.lineIndexBuffer);
        gl.drawElements(gl.LINES, gpu.lineIndices.length, gl.UNSIGNED_SHORT, 0);
      }
    }

    const shouldDrawBlushEnd =
      model.createdWith === 'local-smart' ? params.cheekBlush > 0.25 : params.cheekBlush > 0.02;
    if (!blushDrawn && shouldDrawBlushEnd) {
      this.drawBlush(model.landmarks, params, physics, headCage, aspect, wide);
    }
  }

  private drawBlush(
    lm: AvatarModel['landmarks'],
    params: RigParams,
    physics: PhysicsState,
    headCage: ReturnType<typeof buildHeadWarpCage>,
    aspect: number,
    wide?: Live2dWideTurn,
  ): void {
    drawCheekBlush(this.gl, {
      locPos: this.locPos,
      locUv: this.locUv,
      locAlpha: this.locAlpha,
      uUseMask: this.uUseMask,
      uMode: this.uMode,
      uOpacity: this.uOpacity,
      uColor: this.uColor,
      blushPosBuf: this.blushPosBuf,
      blushUvBuf: this.blushUvBuf,
      blushAlphaBuf: this.blushAlphaBuf,
      blushIdxBuf: this.blushIdxBuf,
    }, lm, params, physics, headCage, aspect, wide);
  }

  public dispose(): void {
    for (const gpu of this.partCache.values()) {
      disposePartGPU(this.gl, gpu);
    }
    this.partCache.clear();
    this.gl.deleteBuffer(this.blushPosBuf);
    this.gl.deleteBuffer(this.blushUvBuf);
    this.gl.deleteBuffer(this.blushAlphaBuf);
    this.gl.deleteBuffer(this.blushIdxBuf);
    this.gl.deleteProgram(this.program);
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
