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
import type { RectNorm, RigPart } from '../types/rig';

export interface LoadedPartGPU {
  partId: string;
  role: RigPart['role'];
  imageUrl: string;
  texture: WebGLTexture;
  imgWidth: number;
  imgHeight: number;
  bounds: RectNorm;
  cols: number;
  rows: number;
  uvs: Float32Array;
  basePos: Float32Array;
  deformedPos: Float32Array;
  vertexAlphas: Float32Array;
  triIndices: Uint16Array;
  lineIndices: Uint16Array;
  posBuffer: WebGLBuffer;
  uvBuffer: WebGLBuffer;
  alphaBuffer: WebGLBuffer;
  triIndexBuffer: WebGLBuffer;
  lineIndexBuffer: WebGLBuffer;
}

/**
 * Compute tight alpha bounding box and non-empty cell occupancy so the ArtMesh
 * hugs painted Live2D parts tightly (making deformation & wireframe display crisp).
 */
export function analyzePartTexture(
  img: HTMLImageElement,
  cols: number,
  rows: number
): { bounds: RectNorm; activeCells: Uint8Array } {
  const sampleW = 192;
  const sampleH = Math.min(1024, Math.max(64, Math.round((img.height / Math.max(1, img.width)) * sampleW)));
  const c = document.createElement('canvas');
  c.width = sampleW;
  c.height = sampleH;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return {
      bounds: { x: 0, y: 0, w: 1, h: 1 },
      activeCells: new Uint8Array(cols * rows).fill(1),
    };
  }
  ctx.clearRect(0, 0, sampleW, sampleH);
  ctx.drawImage(img, 0, 0, sampleW, sampleH);
  const data = ctx.getImageData(0, 0, sampleW, sampleH).data;

  let minX = sampleW;
  let minY = sampleH;
  let maxX = 0;
  let maxY = 0;
  let found = false;

  for (let y = 0; y < sampleH; y++) {
    for (let x = 0; x < sampleW; x++) {
      const a = data[(y * sampleW + x) * 4 + 3];
      if (a > 12) {
        found = true;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (!found) {
    return {
      bounds: { x: 0, y: 0, w: 1, h: 1 },
      activeCells: new Uint8Array(cols * rows),
    };
  }

  const padX = Math.max(2, Math.round(sampleW * 0.015));
  const padY = Math.max(2, Math.round(sampleH * 0.015));
  minX = Math.max(0, minX - padX);
  minY = Math.max(0, minY - padY);
  maxX = Math.min(sampleW - 1, maxX + padX);
  maxY = Math.min(sampleH - 1, maxY + padY);

  const bounds: RectNorm = {
    x: minX / sampleW,
    y: minY / sampleH,
    w: Math.max(0.02, (maxX - minX + 1) / sampleW),
    h: Math.max(0.02, (maxY - minY + 1) / sampleH),
  };

  const rawCells = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    const sy0 = Math.floor((bounds.y + (r / rows) * bounds.h) * sampleH);
    const sy1 = Math.min(sampleH, Math.ceil((bounds.y + ((r + 1) / rows) * bounds.h) * sampleH));
    for (let col = 0; col < cols; col++) {
      const sx0 = Math.floor((bounds.x + (col / cols) * bounds.w) * sampleW);
      const sx1 = Math.min(sampleW, Math.ceil((bounds.x + ((col + 1) / cols) * bounds.w) * sampleW));
      let hasPixel = false;
      for (let py = sy0; py < sy1 && !hasPixel; py++) {
        for (let px = sx0; px < sx1; px++) {
          if (data[(py * sampleW + px) * 4 + 3] > 8) {
            hasPixel = true;
            break;
          }
        }
      }
      if (hasPixel) rawCells[r * cols + col] = 1;
    }
  }

  const activeCells = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      let on = 0;
      for (let dr = -1; dr <= 1 && !on; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const nr = r + dr;
          const nc = col + dc;
          if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && rawCells[nr * cols + nc]) {
            on = 1;
            break;
          }
        }
      }
      activeCells[r * cols + col] = on;
    }
  }

  return { bounds, activeCells };
}

export function createPartGPU(gl: WebGLRenderingContext, part: RigPart, img: HTMLImageElement): LoadedPartGPU {
  const cols = Math.max(4, Math.min(28, part.meshCols || 14));
  const rows = Math.max(4, Math.min(28, part.meshRows || 14));
  const { bounds, activeCells } = analyzePartTexture(img, cols, rows);

  const numVerts = (cols + 1) * (rows + 1);
  const basePos = new Float32Array(numVerts * 2);
  const deformedPos = new Float32Array(numVerts * 2);
  const uvs = new Float32Array(numVerts * 2);
  const vertexAlphas = new Float32Array(numVerts);
  vertexAlphas.fill(1.0);

  let vi = 0;
  for (let r = 0; r <= rows; r++) {
    const v = bounds.y + (r / rows) * bounds.h;
    for (let c = 0; c <= cols; c++) {
      const u = bounds.x + (c / cols) * bounds.w;
      basePos[vi * 2] = u;
      basePos[vi * 2 + 1] = v;
      deformedPos[vi * 2] = u;
      deformedPos[vi * 2 + 1] = v;
      uvs[vi * 2] = u;
      uvs[vi * 2 + 1] = v;
      vi++;
    }
  }

  const triList: number[] = [];
  const lineList: number[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!activeCells[r * cols + c]) continue;
      const tl = r * (cols + 1) + c;
      const tr = tl + 1;
      const bl = (r + 1) * (cols + 1) + c;
      const br = bl + 1;
      triList.push(tl, tr, bl, tr, br, bl);
      lineList.push(tl, tr, tr, br, br, bl, bl, tl, tl, br);
    }
  }

  const texture = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);

  const posBuffer = gl.createBuffer()!;
  const uvBuffer = gl.createBuffer()!;
  const alphaBuffer = gl.createBuffer()!;
  const triIndexBuffer = gl.createBuffer()!;
  const lineIndexBuffer = gl.createBuffer()!;

  gl.bindBuffer(gl.ARRAY_BUFFER, uvBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, uvs, gl.STATIC_DRAW);

  const triIndices = new Uint16Array(triList);
  const lineIndices = new Uint16Array(lineList);

  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, triIndexBuffer);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, triIndices, gl.STATIC_DRAW);

  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, lineIndexBuffer);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, lineIndices, gl.STATIC_DRAW);

  return {
    partId: part.id,
    role: part.role,
    imageUrl: part.imageUrl,
    texture,
    imgWidth: img.naturalWidth || 864,
    imgHeight: img.naturalHeight || 1152,
    bounds,
    cols,
    rows,
    uvs,
    basePos,
    deformedPos,
    vertexAlphas,
    triIndices,
    lineIndices,
    posBuffer,
    uvBuffer,
    alphaBuffer,
    triIndexBuffer,
    lineIndexBuffer,
  };
}

export function disposePartGPU(gl: WebGLRenderingContext, gpu: LoadedPartGPU): void {
  gl.deleteTexture(gpu.texture);
  gl.deleteBuffer(gpu.posBuffer);
  gl.deleteBuffer(gpu.uvBuffer);
  gl.deleteBuffer(gpu.alphaBuffer);
  gl.deleteBuffer(gpu.triIndexBuffer);
  gl.deleteBuffer(gpu.lineIndexBuffer);
}
