const signature = [137, 80, 78, 71, 13, 10, 26, 10];

function paeth(a: number, b: number, c: number) {
  const p = a + b - c;
  const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

async function inflateZlib(bytes: Uint8Array) {
  const stream = new Blob([new Uint8Array(bytes)]).stream().pipeThrough(new DecompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// Decode 8-bit RGBA PNG layers used by KomaRig packs. Other colour types stay unsupported.
export async function decodePngRgba(bytes: Uint8Array) {
  if (bytes.length < 33 || !signature.every((value, index) => bytes[index] === value)) {
    throw new Error("PNG");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 8, width = 0, height = 0, seenHeader = false;
  const idat: Uint8Array[] = [];
  while (offset + 12 <= bytes.length) {
    const length = view.getUint32(offset);
    const type = String.fromCharCode(bytes[offset + 4], bytes[offset + 5], bytes[offset + 6], bytes[offset + 7]);
    const start = offset + 8, end = start + length;
    if (end + 4 > bytes.length) throw new Error("PNG");
    if (type === "IHDR") {
      width = view.getUint32(start);
      height = view.getUint32(start + 4);
      if (bytes[start + 8] !== 8 || bytes[start + 9] !== 6 || bytes[start + 12] !== 0) throw new Error("PNG");
      seenHeader = true;
    } else if (type === "IDAT") idat.push(bytes.subarray(start, end));
    else if (type === "IEND") break;
    offset = end + 4;
  }
  if (!seenHeader || !width || !height || !idat.length) throw new Error("PNG");
  const packed = new Uint8Array(idat.reduce((sum, chunk) => sum + chunk.length, 0));
  let cursor = 0;
  for (const chunk of idat) {
    packed.set(chunk, cursor);
    cursor += chunk.length;
  }
  const raw = await inflateZlib(packed);
  const stride = width * 4;
  if (raw.length < (stride + 1) * height) throw new Error("PNG");
  const data = new Uint8ClampedArray(stride * height);
  let src = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[src++];
    const row = y * stride, prev = row - stride;
    for (let x = 0; x < stride; x++) {
      const value = raw[src++];
      const left = x >= 4 ? data[row + x - 4] : 0;
      const up = y > 0 ? data[prev + x] : 0;
      const upLeft = y > 0 && x >= 4 ? data[prev + x - 4] : 0;
      const recon = filter === 0 ? value
        : filter === 1 ? value + left
        : filter === 2 ? value + up
        : filter === 3 ? value + ((left + up) >> 1)
        : filter === 4 ? value + paeth(left, up, upLeft)
        : NaN;
      if (!Number.isFinite(recon)) throw new Error("PNG");
      data[row + x] = recon & 255;
    }
  }
  return { width, height, data };
}
