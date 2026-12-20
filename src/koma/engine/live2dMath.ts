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

export const IRIS_TRAVEL_X = 0.17;
export const IRIS_TRAVEL_Y = 0.13;
export const IRIS_TRAVEL_Y_DOWN = 0.12;
const DOWN_GAZE_UPPER_FOLLOW = 0.22;

function blinkAperture(open: number) {
  return 0.08 + 0.92 * Math.max(0, open);
}

// Shared by the mesh and the V2 iris sampler. Looking down lowers the upper lid.
export function eyeAperture(open: number, gazeY: number) {
  const follow = Math.max(0, -gazeY) * DOWN_GAZE_UPPER_FOLLOW;
  return blinkAperture(open * (1 - follow));
}

// Upper lid follows downward gaze; the lower lid stays with the blink aperture.
export function eyeLidY(y: number, pivot: number, open: number, gazeY: number) {
  const scale = y < pivot ? eyeAperture(open, gazeY) : blinkAperture(open);
  return pivot + (y - pivot) * scale;
}

export function irisGazeOffset(eye: { w: number; h: number }, ballX: number, ballY: number): [number, number] {
  const travelY = ballY < 0 ? IRIS_TRAVEL_Y_DOWN : IRIS_TRAVEL_Y;
  return [ballX * eye.w * IRIS_TRAVEL_X, ballY === 0 ? 0 : -ballY * eye.h * travelY];
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}
