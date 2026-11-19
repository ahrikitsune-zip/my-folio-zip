// Small shared overlays: right-click menus, a name prompt, a confirm, and toasts.
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { SECTION_COLORS } from "../lib/model";

export interface MenuItem { label: string; onSelect: () => void; danger?: boolean; hint?: string; separatorBefore?: boolean }
type Overlay =
  | { kind: "menu"; x: number; y: number; items: MenuItem[] }
  | { kind: "prompt"; title: string; value: string; confirm: string; colors?: string[]; color?: string; resolve: (v: { text: string; color?: string } | null) => void }
  | { kind: "confirm"; title: string; body: string; confirm: string; resolve: (ok: boolean) => void };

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
export function ask(title: string, value = "", confirm = "Save", colors?: string[], color?: string) {
  return new Promise<{ text: string; color?: string } | null>((resolve) => { overlay = { kind: "prompt", title, value, confirm, colors, color, resolve }; emit(); });
}
export function confirmBox(title: string, body: string, confirm = "Delete") {
  return new Promise<boolean>((resolve) => { overlay = { kind: "confirm", title, body, confirm, resolve }; emit(); });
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

function Modal({ children, onClose, label }: { children: ReactNode; onClose: () => void; label: string }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="scrim" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={label}>{children}</div>
    </div>
  );
}

function Prompt({ ov }: { ov: Extract<Overlay, { kind: "prompt" }> }) {
  const [text, setText] = useState(ov.value);
  const [color, setColor] = useState(ov.color);
  const done = (v: { text: string; color?: string } | null) => { close(); ov.resolve(v); };
  return (
    <Modal label={ov.title} onClose={() => done(null)}>
      <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) done({ text: text.trim(), color }); }}>
        <h3>{ov.title}</h3>
        <input autoFocus value={text} onChange={(e) => setText(e.target.value)} onFocus={(e) => e.target.select()} aria-label="Name" />
        {ov.colors && (
          <div className="swatches" role="radiogroup" aria-label="Color">
            {ov.colors.map((c) => (
              <button type="button" key={c} role="radio" aria-checked={color === c} aria-label={`Color ${c}`} className={color === c ? "on" : ""} style={{ background: swatchColor(c) }} onClick={() => setColor(c)} />
            ))}
          </div>
        )}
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

// Section colors are stored as an index into SECTION_COLORS; notebook colors as hex.
export const swatchColor = (c: string) => (/^\d+$/.test(c) ? SECTION_COLORS[+c]?.bar ?? "#999" : c);
