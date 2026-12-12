// Parts can cross a nominal third of the sheet. Find the actual empty gutters
// before taking any alpha bounds, so a protruding sleeve stays on the torso.
export interface Box { x: number; y: number; w: number; h: number }

export function checkSheetHeader(bytes: Uint8Array) {
  if (bytes.length < 33 || ![137,80,78,71,13,10,26,10].every((v, i) => bytes[i] === v)) {
    throw new Error("请使用 Flow 下载的原始透明 PNG。");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16), height = view.getUint32(20);
  if (width < 768 || height < 768 || width > 3072 || height > 3072 || Math.abs(width / height - 1) > .02) {
    throw new Error("请选择 1:1 的九宫格拆件 PNG，建议 2K，边长 768～3072 像素。");
  }
}

export function locateParts(data: Uint8ClampedArray, width: number, height: number) {
  const sheet = { x: 0, y: 0, w: width, h: height };
  const alpha = (x: number, y: number) => data[(y * width + x) * 4 + 3];
  let clear = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] < 12) clear++;
  if (clear < width * height * .2) throw new Error("缺少透明底，请下载原始透明 PNG，不能使用截图或格纹背景。");

  function split(box: Box, horizontal: boolean, count: number, label: string) {
    const { x, y, w, h } = box;
    const length = horizontal ? w : h;
    const profile = new Uint32Array(length);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      if (alpha(x + i, y + j) > 24) profile[horizontal ? i : j]++;
    }
    const cuts = [0];
    for (let i = 1; i < count; i++) {
      const ideal = Math.round(length * i / count);
      const limit = Math.floor(length * .33 / count);
      let best = -1;
      for (let d = 0; d <= limit && best < 0; d++) {
        for (const p of [ideal - d, ideal + d]) {
          if (profile[p - 1] + profile[p] + profile[p + 1] === 0) { best = p; break; }
        }
      }
      if (best < 0) throw new Error(label + "没有透明间隔，请分开相邻部件后重试。");
      cuts.push(best);
    }
    cuts.push(length);
    return cuts.slice(1).map((end, i) => horizontal
      ? { x: x + cuts[i], y, w: end - cuts[i], h }
      : { x, y: y + cuts[i], w, h: end - cuts[i] });
  }

  function crop(box: Box, label: string) {
    let left = width, top = height, right = -1, bottom = -1, area = 0;
    for (let y = box.y; y < box.y + box.h; y++) for (let x = box.x; x < box.x + box.w; x++) {
      if (alpha(x, y) < 45) continue;
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y); area++;
    }
    if (area < width * height * .00012 || right - left < width * .014 || bottom - top < height * .004) {
      throw new Error("未找到完整的" + label + "，请核对九宫格顺序与透明度。");
    }
    const x = Math.max(box.x, left - 2), y = Math.max(box.y, top - 2);
    return { x, y, w: Math.min(box.x + box.w, right + 3) - x, h: Math.min(box.y + box.h, bottom + 3) - y };
  }

  const [top, middle, bottom] = split(sheet, false, 3, "九宫格行间");
  const [rear, face, bangs] = split(top, true, 3, "后发、脸底和刘海");
  const [left, body, right] = split(middle, true, 3, "侧发和衣服");
  const [eyes, lids, mouths] = split(bottom, true, 3, "眼睛、闭眼线和嘴");
  const [eyeL, eyeR] = split(eyes, true, 2, "睁眼对");
  const [lidL, lidR] = split(lids, true, 2, "闭眼对");
  const [lip, talk] = split(mouths, false, 2, "上下口型");
  const parts = {
    rear: crop(rear, "后发"), face: crop(face, "脸底"), bangs: crop(bangs, "刘海"),
    left: crop(left, "画左侧发"), body: crop(body, "上身"), right: crop(right, "画右侧发"),
    eyeL: crop(eyeL, "画左眼"), eyeR: crop(eyeR, "画右眼"),
    lidL: crop(lidL, "画左闭眼线"), lidR: crop(lidR, "画右闭眼线"),
    lip: crop(lip, "闭口"), talk: crop(talk, "张嘴"),
  };
  if (parts.face.h < parts.face.w * .75 || parts.face.h > parts.face.w * 1.85 ||
      [parts.eyeL, parts.eyeR, parts.lidL, parts.lidR].some(p => p.w < p.h)) {
    throw new Error("脸底或眼睛比例异常，请核对九宫格顺序。");
  }
  return parts;
}

export type FlowParts = ReturnType<typeof locateParts>;
