// Small shared overlays: right-click menus, a name prompt, a confirm, and toasts.
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ColorPicker } from "./ColorPicker";

export interface MenuItem { label: string; onSelect: () => void; danger?: boolean; hint?: string; separatorBefore?: boolean }
type Overlay =
  | { kind: "menu"; x: number; y: number; items: MenuItem[] }
  | { kind: "prompt"; title: string; value: string; confirm: string; color?: string; resolve: (v: { text: string; color?: string } | null) => void }
  | { kind: "confirm"; title: string; body: string; confirm: string; resolve: (ok: boolean) => void }
  | { kind: "custom"; label: string; render: (close: () => void) => ReactNode };

let overlay: Overlay | null = null;
let toast: { text: string; action?: { label: string; run: () => void }; id: number } | null = null;
const ls = new Set<() => void>();
const emit = () => ls.forEach((l) => l());
const useOv = () => useSyncExternalStore((l) => { ls.add(l); return () => ls.delete(l); }, () => overlay);
const useToast = () => useSyncExternalStore((l) => { ls.add(l); return () => ls.delete(l); }, () => toast);

export function openMenu(e: { clientX: number; clientY: number; preventDefault?: () => void }, items: MenuItem[]) {
  e.preventDefault?.();
  overlay = { kind: "menu", x: e.clientX, y: e.clientY, items };
  emit();
}
export function openMenuAt(el: HTMLElement, items: MenuItem[]) {
  const r = el.getBoundingClientRect();
  openMenu({ clientX: r.left, clientY: r.bottom + 4 }, items);
}
/** A name prompt; pass a color to also show the color picker (the result then carries the picked hex). */
export function ask(title: string, value = "", confirm = "Save", color?: string) {
  return new Promise<{ text: string; color?: string } | null>((resolve) => { overlay = { kind: "prompt", title, value, confirm, color, resolve }; emit(); });
}
export function confirmBox(title: string, body: string, confirm = "Delete") {
  return new Promise<boolean>((resolve) => { overlay = { kind: "confirm", title, body, confirm, resolve }; emit(); });
}
/** Any dialog content, shown in the standard modal. */
export function openDialog(label: string, render: (close: () => void) => ReactNode) {
  overlay = { kind: "custom", label, render }; emit();
}
let toastTimer: number | undefined;
export function showToast(text: string, action?: { label: string; run: () => void }) {
  toast = { text, action, id: Date.now() };
  emit();
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { toast = null; emit(); }, 5000);
}
const close = () => { overlay = null; emit(); };

export function Overlays() {
  const ov = useOv();
  const t = useToast();
  return (
    <>
      {ov?.kind === "menu" && <Menu ov={ov} />}
      {ov?.kind === "prompt" && <Prompt ov={ov} />}
      {ov?.kind === "confirm" && <Confirm ov={ov} />}
      {ov?.kind === "custom" && <Modal label={ov.label} onClose={close} wide>{ov.render(close)}</Modal>}
      {t && (
        <div className="toast" role="status">
          <span>{t.text}</span>
          {t.action && <button onClick={() => { t.action!.run(); toast = null; emit(); }}>{t.action.label}</button>}
        </div>
      )}
    </>
  );
}

function Menu({ ov }: { ov: Extract<Overlay, { kind: "menu" }> }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x: ov.x, y: ov.y });
  useEffect(() => {
    const el = ref.current!;
    const r = el.getBoundingClientRect();
    setPos({ x: Math.max(8, Math.min(ov.x, innerWidth - r.width - 8)), y: Math.max(8, Math.min(ov.y, innerHeight - r.height - 8)) });
    (el.querySelector("button") as HTMLButtonElement | null)?.focus();
    const away = (e: Event) => { if (!el.contains(e.target as Node)) close(); };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const bs = [...el.querySelectorAll("button")];
        const i = bs.indexOf(document.activeElement as HTMLButtonElement);
        bs[(i + (e.key === "ArrowDown" ? 1 : bs.length - 1)) % bs.length]?.focus();
      }
    };
    setTimeout(() => { addEventListener("pointerdown", away); addEventListener("keydown", key); });
    return () => { removeEventListener("pointerdown", away); removeEventListener("keydown", key); };
  }, [ov]);
  return (
    <div ref={ref} className="menu" role="menu" style={{ left: pos.x, top: pos.y }}>
      {ov.items.map((it, i) => (
        <div key={i}>
          {it.separatorBefore && <hr />}
          <button role="menuitem" className={it.danger ? "danger" : ""} onClick={() => { close(); it.onSelect(); }}>
            <span>{it.label}</span>{it.hint && <kbd>{it.hint}</kbd>}
          </button>
        </div>
      ))}
    </div>
  );
}

function Modal({ children, onClose, label, wide }: { children: ReactNode; onClose: () => void; label: string; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="scrim" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`modal${wide ? " picker" : ""}`} role="dialog" aria-modal="true" aria-label={label}>{children}</div>
    </div>
  );
}

function Prompt({ ov }: { ov: Extract<Overlay, { kind: "prompt" }> }) {
  const [text, setText] = useState(ov.value);
  const [color, setColor] = useState(ov.color);
  const done = (v: { text: string; color?: string } | null) => { close(); ov.resolve(v); };
  return (
    <Modal label={ov.title} onClose={() => done(null)} wide={ov.color !== undefined}>
      <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) done({ text: text.trim(), color }); }}>
        <h3>{ov.title}</h3>
        <input autoFocus value={text} onChange={(e) => setText(e.target.value)} onFocus={(e) => e.target.select()} aria-label="Name" />
        {ov.color !== undefined && <ColorPicker value={ov.color} onChange={setColor} />}
        <div className="row end">
          <button type="button" className="btn" onClick={() => done(null)}>Cancel</button>
          <button type="submit" className="btn primary" disabled={!text.trim()}>{ov.confirm}</button>
        </div>
      </form>
    </Modal>
  );
}

function Confirm({ ov }: { ov: Extract<Overlay, { kind: "confirm" }> }) {
  const done = (ok: boolean) => { close(); ov.resolve(ok); };
  return (
    <Modal label={ov.title} onClose={() => done(false)}>
      <h3>{ov.title}</h3>
      <p>{ov.body}</p>
      <div className="row end">
        <button className="btn" onClick={() => done(false)}>Cancel</button>
        <button className="btn danger" autoFocus onClick={() => done(true)}>{ov.confirm}</button>
      </div>
    </Modal>
  );
}
