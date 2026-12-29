import { ReadingTarget, useReadingTarget, focusHit, readingPane } from './reading-target';
import type { SearchHit } from '../search';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { pageMeta, type Page } from '../model';
type Position = { page: Page; heading: number };
function readPosition(key: string): Position | null {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? 'null');
    return value && pageMeta.some(p => p.id === value.page) && Number.isInteger(value.heading) && value.heading >= 0 ? value : null;
  } catch { return null; }
}
const fontKey = 'atlas-reading-size';
function readSize() {
  try {
    const size = localStorage.getItem(fontKey);
    if (size === 'large' || size === 'larger') return size;
  } catch { /* 本机偏好不可用时保留默认字号。 */ }
  return 'normal';
}
export function ReadingView({ storageKey, page, onPage, children, revision, hit }: { hit?: SearchHit | null; storageKey: string; page: Page; onPage: (page: Page) => void; children: ReactNode; revision?: string }) {
  const key = 'atlas-reading:' + storageKey;
  const root = useRef<HTMLDivElement>(null);
  const directory = useRef<HTMLElement>(null);
  const [size, setSize] = useState<string>(readSize);
  const pending = useRef<number | null>(null);
  const [saved, setSaved] = useState(() => readPosition(key));
  const [headings, setHeadings] = useState<string[]>([]);
  const [active, setActive] = useState(-1);
  function jump(index: number) {
    const heading = root.current?.querySelectorAll<HTMLElement>('h2, .prose-block > h3')[index];
    if (!heading) return;
    heading.tabIndex = -1;
    heading.scrollIntoView?.({ block: 'start', behavior: 'instant' });
    heading.focus({ preventScroll: true });
    remember(index);
  }
  function remember(heading: number) {
    const position = { page, heading };
    setActive(heading); setSaved(position);
    try { localStorage.setItem(key, JSON.stringify(position)); } catch { /* 阅读仍可继续。 */ }
  }
  useEffect(() => {
    const nodes = [...root.current!.querySelectorAll<HTMLElement>('h2, .prose-block > h3')];
    setHeadings(nodes.map(h => h.textContent ?? ''));
    setActive(-1);
    if (pending.current !== null) { jump(pending.current); pending.current = null; }
    const stage = root.current!.closest<HTMLElement>('.is-dossier');
    let timer: ReturnType<typeof setTimeout>;
    const onScroll = (event: Event) => {
      const pane = readingPane(root.current!);
      if (pane && event.target !== pane) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        let index = -1;
        const top = pane?.getBoundingClientRect().top ?? 0;
        const threshold = top + Math.min(150, (pane?.clientHeight ?? window.innerHeight) / 2);
        nodes.forEach((node, i) => { if (node.getBoundingClientRect().top <= threshold) index = i; });
        if (index >= 0 && root.current!.getBoundingClientRect().bottom > top) remember(index);
      }, 180);
    };
    const scroller = stage ?? window;
    scroller.addEventListener('scroll', onScroll, true);
    return () => { clearTimeout(timer); scroller.removeEventListener('scroll', onScroll, true); };
  // Content is remounted by page. Keep the position isolated to this version and identity.
  }, [page, key, revision]);
  useEffect(() => {
    if (hit && root.current) return focusHit(root.current, hit);
  }, [hit]);
  return <>
    <nav ref={directory} tabIndex={-1} className="reading-controls" aria-label="页内目录">
      <span>本页</span>{headings.map((title, i) => <button key={i} className={'button small ' + (active === i ? 'active' : '')} onClick={() => jump(i)}>{title}</button>)}
      <label>字号<select value={size} onChange={e => {
        setSize(e.target.value);
        try { localStorage.setItem(fontKey, e.target.value); } catch { /* 当前阅读仍可调节。 */ }
      }}>
        <option value="normal">标准</option><option value="large">大</option><option value="larger">特大</option>
      </select></label>
      {saved && <button className="button small resume-reading" onClick={() => { if (saved.page === page) jump(saved.heading); else { pending.current = saved.heading; onPage(saved.page); } }}>继续上次阅读 · {pageMeta.find(p => p.id === saved.page)?.name}</button>}
    </nav>
    <ReadingTarget.Provider value={hit?.ref}>
      <div ref={root} className="book-spread" data-reading-size={size} key={page}>{children}</div>
    </ReadingTarget.Provider>
    <button className="text-button reading-top" onClick={() => {
      directory.current?.scrollIntoView?.({ block: 'start', behavior: 'instant' });
      directory.current?.focus({ preventScroll: true });
    }}>↑ 返回本页目录</button>
  </>;
}

export function ReadingText({ text, className, target }: { text: string; className?: string; target?: string }) {
  const match = useReadingTarget();
  const [expanded, setExpanded] = useState(!!target && target === match);
  const anchor = target?.includes(':') ? undefined : target;
  if (text.length <= 360) return <p data-target={anchor} className={className}>{text}</p>;
  return <div data-target={anchor} className={className}><p className={expanded ? '' : 'reading-text-collapsed'}>{text}</p><button className="text-button reading-expand" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? '收起长文' : `展开全文 · ${text.length} 字`}</button></div>;
}
