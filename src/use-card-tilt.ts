/**
 * Spring tilt shared by the wallet stage and the focus scene.
 * Pointer moves only retarget the spring; a rAF loop integrates it.
 * Gentle float (when enabled) keeps retargeting while the pointer is away.
 * Reduced motion never starts the loop. CSS variables match focus-flip-scene:
 * --card-rx / --card-ry / --light-x / --light-y, plus unitless -num copies
 * and --tilt-mag for the optical layers.
 */
import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from "react";
import { springSettled, springStep, tiltFromPointer } from "./document-motion";
import { FLOAT_PHASE_STEP, floatTarget, type DocumentOptical } from "./document-optical";
import { reducedMotion } from "./motion";

interface TiltState {
  rx: number;
  ry: number;
  lx: number;
  ly: number;
  vrx: number;
  vry: number;
  vlx: number;
  vly: number;
  trx: number;
  try: number;
  tlx: number;
  tly: number;
  hovering: boolean;
  phase: number;
  raf: number;
}

function paint(node: HTMLElement | null, state: TiltState) {
  if (!node) return;
  const mag = Math.min(1, Math.hypot(state.rx, state.ry) / 12);
  node.style.setProperty("--card-rx", `${state.rx.toFixed(2)}deg`);
  node.style.setProperty("--card-ry", `${state.ry.toFixed(2)}deg`);
  node.style.setProperty("--card-rx-num", state.rx.toFixed(2));
  node.style.setProperty("--card-ry-num", state.ry.toFixed(2));
  node.style.setProperty("--light-x", `${state.lx.toFixed(1)}%`);
  node.style.setProperty("--light-y", `${state.ly.toFixed(1)}%`);
  node.style.setProperty("--light-x-num", state.lx.toFixed(1));
  node.style.setProperty("--tilt-mag", mag.toFixed(3));
}

export function useCardTilt(optical: DocumentOptical) {
  const walletRef = useRef<HTMLDivElement>(null);
  const focusRef = useRef<HTMLDivElement>(null);
  const opticalRef = useRef(optical);
  opticalRef.current = optical;
  const stateRef = useRef<TiltState>({
    rx: 0, ry: 0, lx: 50, ly: 38,
    vrx: 0, vry: 0, vlx: 0, vly: 0,
    trx: 0, try: 0, tlx: 50, tly: 38,
    hovering: false,
    phase: 0,
    raf: 0,
  });
  const tickRef = useRef<() => void>(() => {});

  useEffect(() => {
    let alive = true;
    const state = stateRef.current;
    function tick() {
      if (!alive || reducedMotion()) {
        state.raf = 0;
        return;
      }
      const opt = opticalRef.current;
      const floatOn = opt.float && opt.finish === "upgraded" && !state.hovering;
      if (floatOn) {
        state.phase += FLOAT_PHASE_STEP;
        const orbit = floatTarget(state.phase);
        state.trx = orbit.rx;
        state.try = orbit.ry;
        state.tlx = orbit.lightX;
        state.tly = orbit.lightY;
      }
      const nx = springStep(state.rx, state.trx, state.vrx);
      const ny = springStep(state.ry, state.try, state.vry);
      const nlx = springStep(state.lx, state.tlx, state.vlx);
      const nly = springStep(state.ly, state.tly, state.vly);
      state.rx = nx.value; state.vrx = nx.velocity;
      state.ry = ny.value; state.vry = ny.velocity;
      state.lx = nlx.value; state.vlx = nlx.velocity;
      state.ly = nly.value; state.vly = nly.velocity;
      paint(walletRef.current, state);
      paint(focusRef.current, state);
      const settled =
        springSettled(state.rx, state.trx, state.vrx) &&
        springSettled(state.ry, state.try, state.vry) &&
        springSettled(state.lx, state.tlx, state.vlx) &&
        springSettled(state.ly, state.tly, state.vly);
      state.raf = settled && !floatOn ? 0 : requestAnimationFrame(tick);
    }
    tickRef.current = tick;
    if (optical.float && optical.finish === "upgraded" && !reducedMotion()) {
      state.raf = requestAnimationFrame(tick);
    }
    return () => {
      alive = false;
      if (state.raf) cancelAnimationFrame(state.raf);
      state.raf = 0;
    };
  }, [optical.finish, optical.float]);

  function ensure() {
    const state = stateRef.current;
    if (!state.raf && !reducedMotion()) state.raf = requestAnimationFrame(() => tickRef.current());
  }

  function pointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "mouse" || reducedMotion()) return;
    const node = event.currentTarget;
    const rect = node.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const upgraded = opticalRef.current.finish === "upgraded";
    const inFocus = node === focusRef.current;
    const tilt = tiltFromPointer(
      (event.clientX - rect.left) / rect.width,
      (event.clientY - rect.top) / rect.height,
      inFocus && upgraded ? 10 : upgraded ? 8 : 3.5,
      inFocus && upgraded ? 15 : upgraded ? 12 : 4.5,
    );
    const state = stateRef.current;
    state.hovering = true;
    state.trx = tilt.rx;
    state.try = tilt.ry;
    state.tlx = tilt.lightX;
    state.tly = tilt.lightY;
    ensure();
  }

  function pointerLeave() {
    const state = stateRef.current;
    state.hovering = false;
    const opt = opticalRef.current;
    if (!(opt.float && opt.finish === "upgraded")) {
      state.trx = 0;
      state.try = 0;
      state.tlx = 50;
      state.tly = 38;
    }
    ensure();
  }

  return { walletRef, focusRef, pointerMove, pointerLeave };
}
