import type { PartId } from "../anatomy";

// Absolute time keeps respiration phase identical across layer changes.
// Pins and their leader endpoints use the same transform as the actual hit path.
export function pose(id: PartId, seconds: number, bpm: number) {
  const breath = (1 - Math.cos(seconds * Math.PI / 2)) / 2;
  const beat = seconds * bpm / 60 % 1;
  const pulse = bpm ? Math.exp(-(((beat - .12) / .066) ** 2)) + .36 * Math.exp(-(((beat - .31) / .074) ** 2)) : 0;
  let sx = 1, sy = 1, dy = 0;
  if (["ext_thorax","ext_upper_back","skel_ribcage","visc_lungs"].includes(id)) {
    sx += (id === "visc_lungs" ? .064 : .026) * breath;
    sy += (id === "visc_lungs" ? .05 : .016) * breath;
    dy = -2.2 * breath;
  } else if (id === "visc_heart") {
    sx -= .12 * pulse;
    sy += .06 * pulse;
    dy = -2.2 * breath - 1.4 * pulse;
  } else if (id === "visc_core") {
    sx = sy = 1 + breath * .1;
  }
  const cx = id === "visc_heart" ? 10 : 0;
  const cy = id === "visc_core" ? 269 : 220;
  return { sx, sy, x: (1 - sx) * cx, y: (1 - sy) * cy + dy };
}

export function animatePlate(svg: SVGSVGElement, bpm: number, paused: boolean) {
  const parts = Array.from(svg.querySelectorAll<SVGGElement>("[data-motion]"), node => ({
    node, id: node.dataset.motion as PartId, line: node.parentElement?.querySelector("line"),
  }));
  let frame = 0, last = -100;
  function tick(ms: number) {
    if (!paused) frame = requestAnimationFrame(tick);
    if (ms - last < 32) return;
    last = ms;
    for (const { node, id, line } of parts) {
      const { sx, sy, x, y } = paused ? { sx: 1, sy: 1, x: 0, y: 0 } : pose(id, ms / 1000, bpm);
      if (node.hasAttribute("data-pin")) {
        const px = Number(node.dataset.px), py = Number(node.dataset.py);
        line?.setAttribute("x1", String(px * sx + x));
        line?.setAttribute("y1", String(py * sy + y));
        node.setAttribute("transform", `translate(${px * (sx - 1) + x} ${py * (sy - 1) + y})`);
      } else {
        node.setAttribute("transform", `matrix(${sx} 0 0 ${sy} ${x} ${y})`);
      }
    }
  }
  tick(performance.now());
  return () => cancelAnimationFrame(frame);
}
