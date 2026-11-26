// Write anywhere on a page (or a canvas) with the pen. The handwriting is saved with the page and syncs.
// On flowing pages it scales with the page width; on canvas pages one unit is one pixel, like the tiles.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { pageInk, setPageInk, useApp } from "../../lib/store";
import { usePrefs } from "../../lib/prefs";
import { InkSurface } from "./InkSurface";
import { maxY, type Box, type Stroke } from "./geom";
import { startPen, stopPen, usePen } from "./session";

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
export const layerId = (pageId: string) => `layer-${pageId}`;

export function InkLayer({ pageId, fixedScale, onMakeTile }: { pageId: string; fixedScale?: number; onMakeTile?: (picked: Stroke[], box: Box) => void }) {
  const app = useApp();
  const prefs = usePrefs();
  const pen = usePen();
  const id = layerId(pageId);
  const active = pen.active === id;
  const remote = pageInk(pageId, app) as Stroke[];
  const [ink, setInk] = useState<Stroke[]>(remote);
  const timer = useRef<number>();
  const saved = useRef<Stroke[]>(remote);
  const ref = useRef<HTMLDivElement>(null);
  const latest = useRef(ink);
  latest.current = ink;

  // Another page, or changes from another device (unless you're writing right now).
  useEffect(() => { clearTimeout(timer.current); timer.current = undefined; setInk(remote); saved.current = remote; }, [pageId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!active && !timer.current && !same(remote, saved.current)) { setInk(remote); saved.current = remote; } }, [remote, active]);

  const change = (next: Stroke[]) => {
    setInk(next);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { timer.current = undefined; saved.current = next; void setPageInk(pageId, next); }, 400);
  };
  useEffect(() => () => { if (timer.current) { clearTimeout(timer.current); void setPageInk(pageId, latest.current); } }, [pageId]); // eslint-disable-line react-hooks/exhaustive-deps

  // The page grows to fit the handwriting (and, while you write, leaves room below to keep going).
  useLayoutEffect(() => {
    const host = ref.current?.parentElement;
    if (!host) return;
    const fit = () => {
      const k = fixedScale ?? host.clientWidth / 1000;
      host.style.minHeight = ink.length && !prefs.hideInk ? `max(100%, ${Math.ceil(maxY(ink) * k + 60)}px)` : "";
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(host);
    return () => { ro.disconnect(); host.style.minHeight = ""; };
  }, [ink, fixedScale, prefs.hideInk]);
  useEffect(() => {
    const host = ref.current?.parentElement;
    host?.classList.toggle("writing", active);
    return () => host?.classList.remove("writing");
  }, [active]);

  if (prefs.hideInk && !active) return <div ref={ref} hidden />;
  return (
    <div ref={ref} className={`ink-layer${active ? " on" : ""}`}>
      <InkSurface id={id} strokes={ink} onChange={change} passive fixedScale={fixedScale} onMakeTile={onMakeTile} />
    </div>
  );
}

const PenIcon = ({ size = 22 }: { size?: number }) => <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3" /></svg>;

/** The pen button in the toolbar (computers) — the round corner button is for touch screens. */
export function PenToolButton({ pageId, className = "tb-btn pen-tb" }: { pageId: string; className?: string }) {
  const pen = usePen();
  const on = pen.active === layerId(pageId);
  return (
    <button type="button" className={`${className}${on ? " on" : ""}`} aria-pressed={on} aria-label="Write on the page" title="Write on the page with the pen"
      onMouseDown={(e) => e.preventDefault()} onClick={() => (on ? stopPen() : startPen(layerId(pageId)))}><PenIcon size={18} /></button>
  );
}

/** The round pen button in the corner of a page (touch screens): write on the page. */
export function PenButton({ pageId }: { pageId: string }) {
  const pen = usePen();
  const on = pen.active === layerId(pageId);
  if (on) return null;
  return (
    <button type="button" className="pen-fab" aria-label="Write on the page" title="Write on the page with the pen"
      onClick={() => { if (on) stopPen(); else startPen(layerId(pageId)); }}>
      <PenIcon />
    </button>
  );
}
