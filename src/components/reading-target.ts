import { createContext, useContext } from "react";
import type { SearchHit } from "../search";

export const ReadingTarget = createContext<string | undefined>(undefined);
export function useReadingTarget() { return useContext(ReadingTarget); }

// Highlight only text within the matching record. Never interpolate library data
// into selectors or replace DOM nodes owned by React.
function findText(element: HTMLElement, query: string) {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const pattern = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "iu");
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.parentElement?.closest(".sr-only, .reading-expand")) continue;
    const match = pattern.exec(node.textContent ?? "");
    if (!match) continue;
    const range = document.createRange();
    range.setStart(node, match.index);
    range.setEnd(node, match.index + match[0].length);
    return range;
  }
}

export function readingPane(element: HTMLElement) {
  const pane = element.closest<HTMLElement>(".folio-scroll");
  return pane && getComputedStyle(pane).overflowY === "visible"
    ? pane.closest<HTMLElement>(".is-dossier") : pane;
}

export function focusHit(root: HTMLElement, hit: SearchHit) {
  const entry = hit.ref && [...root.querySelectorAll<HTMLElement>("[data-target]")]
    .find(el => el.dataset.target === hit.ref);
  const target = entry || root.closest(".dossier-folio-stage")?.querySelector<HTMLElement>(".search-landing");
  if (!target) return;
  const details = target.querySelector("details");
  if (details) details.open = true;
  target.classList.add("reading-hit");
  target.tabIndex = -1;
  target.focus({ preventScroll: true });
  target.scrollIntoView?.({ block: "center", behavior: "instant" });
  const range = findText(target, hit.query);
  if (range && typeof Highlight !== "undefined" && CSS.highlights) {
    CSS.highlights.set("atlas-match", new Highlight(range));
  }
  // The middle of a multi-page paragraph can be far from the matching word.
  const rect = range?.getBoundingClientRect?.();
  if (rect?.height) {
    const pane = readingPane(target);
    const scroller = pane && pane.scrollHeight > pane.clientHeight ? pane : null;
    const top = scroller?.getBoundingClientRect().top ?? 0;
    const height = scroller?.clientHeight ?? window.innerHeight;
    (scroller ?? window).scrollBy({ top: rect.top - top - height * 0.4, behavior: "instant" });
  }
  return () => {
    target.classList.remove("reading-hit");
    target.removeAttribute("tabindex");
    if (typeof CSS !== "undefined") CSS.highlights?.delete("atlas-match");
  };
}
