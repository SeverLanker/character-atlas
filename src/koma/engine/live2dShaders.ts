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
import { asaeLashShader } from './asaeTurn';

export const VERT_SRC = `
  attribute vec2 a_pos;
  attribute vec2 a_uv;
  attribute float a_alpha;

  uniform vec2 u_resolution;
  uniform vec2 u_modelSize;
  uniform vec2 u_pan;
  uniform float u_zoom;

  varying vec2 v_uv;
  varying float v_alpha;

  void main() {
    // Convert normalized character coordinates [0..1] into centered pixel space
    float scale = min(u_resolution.x / u_modelSize.x, u_resolution.y / u_modelSize.y) * 0.92 * u_zoom;
    vec2 centered = (a_pos - vec2(0.5, 0.5)) * u_modelSize * scale;
    vec2 px = centered + u_resolution * 0.5 + u_pan * u_resolution;

    // Convert pixel space to WebGL clip space (-1..1, y-up)
    vec2 clip = (px / u_resolution) * 2.0 - 1.0;
    gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
    v_uv = a_uv;
    v_alpha = a_alpha;
  }
`;

export const FRAG_SRC = `
  precision mediump float;
  uniform sampler2D u_tex;
  uniform sampler2D u_maskTex;
  uniform int u_useMask;
  uniform vec2 u_maskOffset;
  uniform float u_opacity;
  uniform float u_lashTrim;
  uniform vec3 u_lid; // top, bottom and vertical iris sample correction
  uniform vec4 u_iris; // anchored texture resampling, disabled at z=0
  ${asaeLashShader}
  uniform int u_mode; // 0 = textured part, 1 = wireframe overlay, 2 = cheek blush glow
  uniform vec4 u_color;

  varying vec2 v_uv;
  varying float v_alpha;

  void main() {
    if (u_mode == 1) {
      gl_FragColor = vec4(u_color.rgb, u_color.a * v_alpha);
      return;
    }
    if (u_mode == 2) {
      float d = length(v_uv * 2.0 - 1.0);
      float glow = smoothstep(1.0, 0.0, d);
      glow = glow * glow;
      gl_FragColor = vec4(u_color.rgb, u_color.a * glow * u_opacity);
      return;
    }
    vec2 source = v_uv;
    if (u_useMask == 1 && u_iris.z > 0.0) {
      source = u_iris.xy + (v_uv - u_iris.xy) * u_iris.zw;
    }
    if (u_useMask == 1 && u_lid.z > 0.0) {
      source.y += u_lid.z * (1.0 - smoothstep(u_lid.x, u_lid.y, v_uv.y + u_maskOffset.y));
    }
    vec4 texColor = texture2D(u_tex, source);
    float finalAlpha = texColor.a * u_opacity * v_alpha;
    if (u_lashTrim != 0.0) finalAlpha *= lashCoverage(v_uv, u_lashTrim);
    if (u_useMask == 1) {
      vec2 maskUv = v_uv + u_maskOffset;
      float maskAlpha = texture2D(u_maskTex, maskUv).a;
      finalAlpha *= smoothstep(0.05, 0.28, maskAlpha);
    }
    if (finalAlpha < 0.004) discard;
    gl_FragColor = vec4(texColor.rgb, finalAlpha);
  }
`;

export function compileShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('Unable to create WebGL shader');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Shader compile error: ${info}`);
  }
  return shader;
}
