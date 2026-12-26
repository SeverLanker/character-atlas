import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
export interface Confirm {
  title: string;
  message: string;
  action: () => void | Promise<void>;
  label?: string;
  danger?: boolean;
}
export function Modal({
  title,
  children,
  onClose,
  className = "",
  bare = false,
  headerDetail,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  className?: string;
  bare?: boolean;
  headerDetail?: ReactNode;
}) {
  const content = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const root = content.current;
    const focusRoot = () => Array.from(root?.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]') ?? [])
      .filter(node => !node.closest('[inert], [hidden], [aria-hidden="true"]')).at(-1) ?? root;
    const focusable = () =>
      Array.from(
        focusRoot()?.querySelectorAll<HTMLElement>(
          'button,input,select,textarea,a[href],[tabindex]',
        ) ?? [],
      ).filter(node => node.tabIndex >= 0 && !node.matches(':disabled') && !node.closest('[inert], [hidden], [aria-hidden="true"]'));
    if (!root?.contains(document.activeElement)) {
      if (bare) root?.focus();
      else focusable()[0]?.focus();
    }
    function key(e: KeyboardEvent) {
      if (e.key === "Tab") {
        const nodes = focusable();
        const activeRoot = focusRoot();
        const first = nodes[0],
          last = nodes.at(-1);
        if (!nodes.length) {
          e.preventDefault(); activeRoot?.focus();
        } else if (e.shiftKey && (document.activeElement === first || !nodes.includes(document.activeElement as HTMLElement))) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && (document.activeElement === last || !nodes.includes(document.activeElement as HTMLElement))) {
          e.preventDefault();
          first?.focus();
        }
      }
    }
    // A control can disappear or become disabled during an async operation.
    // In that case focus falls back to body, outside the dialog's own listener.
    function recoverTab(event: KeyboardEvent) {
      if (event.key !== "Tab" || !root || root.contains(event.target as Node)) return;
      const dialogs = document.querySelectorAll<HTMLElement>('.modal[role="dialog"][aria-modal="true"]');
      if (dialogs[dialogs.length - 1] === root) key(event);
    }
    root?.addEventListener("keydown", key);
    document.addEventListener("keydown", recoverTab, true);
    return () => {
      root?.removeEventListener("keydown", key);
      document.removeEventListener("keydown", recoverTab, true);
      previous?.focus();
    };
  }, [bare]);
  return (
    <div
      className={"modal-backdrop" + (bare ? " identity-overlay" : "")}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={content}
        className={"modal " + className}
        role="dialog"
        aria-modal="true"
        onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }}
        aria-label={title}
        tabIndex={-1}
      >
        {bare ? <button className="identity-dismiss" aria-label="关闭窗口" onClick={onClose}><X size={18} /></button> : <header>
          <div>
            <small>CHARACTER ATLAS</small>
            <h2>{title}</h2>
          </div>
          {headerDetail}
          <button
            className="icon-button"
            aria-label="关闭窗口"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </header>}
        {children}
      </div>
    </div>
  );
}
