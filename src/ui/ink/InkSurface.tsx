// A surface you write on: drawing blocks, the write-on-the-page layer and the canvas layer all use it.
// The pen (or mouse) draws; a finger scrolls the page (or draws, if you turn that on); a palm resting
// on the screen while the pen is down is ignored. The S Pen's side button erases while you hold it.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { openMenuAt } from "../overlays";
import { HL_COLORS, PEN_COLORS, bbox, hits, lassoed, linePath, moveStroke, pt, reactAttrs, strokeAttrs, type Box, type Stroke } from "./geom";
import { bindSurface, colorOf, onEdge, penState, rulerEdge, startPen, touched, usePen, widthOf } from "./session";

interface Props {
  id: string;
  strokes: Stroke[];
  onChange: (next: Stroke[]) => void;
  /** How many units wide the surface is (drawings scale with the page). */
  logicalWidth?: number;
  /** A fixed scale instead (canvas pages: 1 unit = 1 pixel). */
  fixedScale?: number;
  /** The layer over a page lets clicks through until you turn the pen on. */
  passive?: boolean;
  onMakeTile?: (picked: Stroke[], box: Box) => void;
}

const COLOR_NAMES = ["Ink", "Blue", "Red", "Green", "Purple", "Orange", "Yellow highlight", "Green highlight", "Pink highlight", "Blue highlight", "Orange highlight"];

function paint(el: SVGPathElement, s: Stroke) {
  const a = strokeAttrs(s);
  el.setAttribute("d", a.d);
  el.setAttribute("fill", a.fill);
  el.setAttribute("stroke", a.stroke ?? "none");
  el.setAttribute("stroke-width", a["stroke-width"] ?? "0");
  el.setAttribute("stroke-linecap", "round");
  el.setAttribute("stroke-linejoin", "round");
  el.setAttribute("opacity", a.opacity ?? "1");
}

export function InkSurface({ id, strokes, onChange, logicalWidth = 1000, fixedScale, passive, onMakeTile }: Props) {
  const pen = usePen();
  const active = pen.active === id;
  const wrap = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const live = useRef<SVGPathElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const scale = fixedScale ?? (size.w ? size.w / logicalWidth : 1);

  const cur = useRef(strokes);
  cur.current = strokes;
  const undoS = useRef<Stroke[][]>([]), redoS = useRef<Stroke[][]>([]);
  const record = (before: Stroke[]) => { undoS.current.push(before); if (undoS.current.length > 100) undoS.current.shift(); redoS.current = []; touched(); };
  const commit = (next: Stroke[]) => { record(cur.current); cur.current = next; onChange(next); };

  const [sel, setSel] = useState<number[]>([]);
  const selRef = useRef(sel);
  selRef.current = sel;
  const [drag, setDrag] = useState<{ dx: number; dy: number } | null>(null);
  const [cursor, setCursor] = useState<{ x: number; y: number; r: number } | null>(null);
  const penDown = useRef(false), lastPen = useRef(0);

  useEffect(() => {
    if (!active) { setSel([]); return; }
    bindSurface(id, {
      undo: () => { const p = undoS.current.pop(); if (!p) return; redoS.current.push(cur.current); cur.current = p; setSel([]); onChange(p); touched(); },
      redo: () => { const n = redoS.current.pop(); if (!n) return; undoS.current.push(cur.current); cur.current = n; setSel([]); onChange(n); touched(); },
      canUndo: () => undoS.current.length > 0,
      canRedo: () => redoS.current.length > 0,
      deleteSelection: () => { if (!selRef.current.length) return false; const s = new Set(selRef.current); commit(cur.current.filter((_, i) => !s.has(i))); setSel([]); return true; },
      clearSelection: () => { if (!selRef.current.length) return false; setSel([]); return true; },
      el: () => wrap.current
    });
  }, [active, id]); // eslint-disable-line react-hooks/exhaustive-deps

  const toL = (cx: number, cy: number): [number, number, number] => {
    const r = svg.current!.getBoundingClientRect();
    const k = fixedScale ?? (r.width / logicalWidth || 1);
    return [(cx - r.left) / k, (cy - r.top) / k, k];
  };
  const follow = (pid: number, move: (ev: PointerEvent) => void, up: (ev: PointerEvent) => void) => {
    const m = (ev: PointerEvent) => { if (ev.pointerId === pid) move(ev); };
    const u = (ev: PointerEvent) => {
      if (ev.pointerId !== pid) return;
      removeEventListener("pointermove", m); removeEventListener("pointerup", u); removeEventListener("pointercancel", u);
      up(ev);
    };
    addEventListener("pointermove", m); addEventListener("pointerup", u); addEventListener("pointercancel", u);
  };

  /** A finger scrolls the page (we do it ourselves, so the pen never scrolls by accident); a tap opens the drawing. */
  const scrollWith = (e: React.PointerEvent) => {
    const sc = wrap.current?.closest(".page-scroll") as HTMLElement | null;
    let lx = e.clientX, ly = e.clientY, dist = 0;
    follow(e.pointerId, (ev) => {
      const dx = ev.clientX - lx, dy = ev.clientY - ly;
      lx = ev.clientX; ly = ev.clientY; dist += Math.hypot(dx, dy);
      sc?.scrollBy(-dx, -dy);
    }, () => { if (dist < 8 && penState().active !== id && !passive) startPen(id); });
  };

  const onDown = (e: React.PointerEvent) => {
    const kind = e.pointerType;
    if (kind === "pen") lastPen.current = Date.now();
    if (kind === "touch") {
      if (penDown.current || Date.now() - lastPen.current < 600) { e.preventDefault(); return; } // a palm
      if (!active || !penState().tools.finger) { scrollWith(e); return; }
    }
    if (kind === "mouse" && e.button !== 0) return;
    if (!active) {
      if (passive) return;
      startPen(id);
      if (kind !== "pen") { e.preventDefault(); return; } // a click opens the drawing; the pen writes straight away
    }
    e.preventDefault();
    e.stopPropagation();
    const t = penState().tools;
    const tool = kind === "pen" && (e.buttons & 32 || e.buttons & 2) ? "eraser" : t.tool;
    if (kind === "pen") penDown.current = true;
    const done = () => { penDown.current = false; if (kind === "pen") lastPen.current = Date.now(); };
    const [x0, y0, k0] = toL(e.clientX, e.clientY);

    if (tool === "pen" || tool === "hl") {
      if (selRef.current.length) setSel([]);
      const edge = rulerEdge(e.clientX, e.clientY);
      const s: Stroke = { t: tool, c: colorOf(t), w: Math.round((widthOf({ ...t, tool }) / k0) * 100) / 100, p: [] };
      const add = (ev: PointerEvent) => {
        let cx = ev.clientX, cy = ev.clientY;
        if (edge) [cx, cy] = onEdge(edge, cx, cy);
        const [x, y] = toL(cx, cy);
        const n = s.p.length;
        if (n && Math.hypot(x - s.p[n - 3], y - s.p[n - 2]) < 0.6 / k0) return;
        s.p.push(...pt(x, y, ev.pointerType === "pen" ? ev.pressure || 0.5 : 0.5));
      };
      add(e.nativeEvent);
      const draw = () => { if (live.current) paint(live.current, { ...s, p: [...s.p] }); };
      draw();
      follow(e.pointerId, (ev) => { (ev.getCoalescedEvents?.() ?? [ev]).forEach(add); draw(); }, () => {
        done();
        live.current?.setAttribute("d", "");
        if (s.p.length) commit([...cur.current, s]);
      });
      return;
    }

    if (tool === "eraser") {
      if (selRef.current.length) setSel([]);
      const before = cur.current;
      const r = widthOf({ ...t, tool: "eraser" }) / k0;
      const rub = (ev: PointerEvent) => {
        const [x, y] = toL(ev.clientX, ev.clientY);
        setCursor({ x, y, r });
        const next = cur.current.filter((s) => !hits(s, x, y, r));
        if (next.length !== cur.current.length) { cur.current = next; onChange(next); }
      };
      rub(e.nativeEvent);
      follow(e.pointerId, rub, () => { done(); setCursor(null); if (cur.current !== before) record(before); });
      return;
    }

    // Lasso: drag inside the selection to move it; otherwise draw a loop around strokes to pick them.
    const box = selBox();
    if (box && x0 >= box.x - 6 && x0 <= box.x + box.w + 6 && y0 >= box.y - 6 && y0 <= box.y + box.h + 6) {
      let dx = 0, dy = 0;
      follow(e.pointerId, (ev) => { const [x, y] = toL(ev.clientX, ev.clientY); dx = x - x0; dy = y - y0; setDrag({ dx, dy }); }, () => {
        done(); setDrag(null);
        if (Math.abs(dx) + Math.abs(dy) < 0.5) return;
        const s = new Set(selRef.current);
        commit(cur.current.map((st, i) => (s.has(i) ? moveStroke(st, dx, dy) : st)));
      });
      return;
    }
    setSel([]);
    const poly: number[] = [x0, y0];
    const draw = () => { if (live.current) { live.current.setAttribute("d", linePath(poly, 2) + "Z"); live.current.setAttribute("class", "ink-live ink-lasso"); } };
    follow(e.pointerId, (ev) => { const [x, y] = toL(ev.clientX, ev.clientY); poly.push(x, y); draw(); }, () => {
      done();
      if (live.current) { live.current.setAttribute("d", ""); live.current.setAttribute("class", "ink-live"); }
      setSel(lassoed(cur.current, poly));
    });
  };

  const selBox = () => (selRef.current.length ? bbox(selRef.current.map((i) => cur.current[i]).filter(Boolean)) : null);
  const selSet = new Set(sel);
  const box = active && sel.length ? bbox(sel.map((i) => strokes[i]).filter(Boolean)) : null;
  const off = drag ?? { dx: 0, dy: 0 };
  const picked = () => sel.map((i) => cur.current[i]).filter(Boolean);
  const recolor = (c: string) => { const s = new Set(sel); commit(cur.current.map((st, i) => (s.has(i) ? { ...st, c } : st))); };
  const vw = size.w / scale || 1, vh = size.h / scale || 1;

  return (
    <div ref={wrap} className={`ink-surface${active ? " on" : ""}${passive && !active ? " passive" : ""}${active ? ` tool-${pen.tools.tool}` : ""}`}
      onPointerDown={onDown} onContextMenu={(e) => { if (active) e.preventDefault(); }}>
      <svg ref={svg} className="ink-svg" viewBox={`0 0 ${vw} ${vh}`} width="100%" height="100%" aria-hidden="true">
        {strokes.map((s, i) => {
          const a = reactAttrs(strokeAttrs(s));
          const on = selSet.has(i);
          return <path key={i} {...a} className={`${a.className ?? ""}${on ? " ink-picked" : ""}`} transform={on && drag ? `translate(${off.dx} ${off.dy})` : undefined} />;
        })}
        <path ref={live} className="ink-live" />
        {box && <rect className="ink-selbox" x={box.x + off.dx - 4 / scale} y={box.y + off.dy - 4 / scale} width={box.w + 8 / scale} height={box.h + 8 / scale} rx={4 / scale} style={{ strokeWidth: 1.5 / scale }} />}
        {cursor && <circle className="ink-eraser" cx={cursor.x} cy={cursor.y} r={cursor.r} style={{ strokeWidth: 1.5 / scale }} />}
      </svg>
      {box && !drag && (
        <div className="ink-selbar" role="toolbar" aria-label="Selected ink" style={{ left: Math.max(0, box.x * scale), top: Math.max(0, box.y * scale - 46) }}
          onPointerDown={(e) => e.stopPropagation()}>
          <button type="button" className="btn sm" onClick={() => { const n = cur.current.length; commit([...cur.current, ...picked().map((s) => moveStroke(s, 16 / scale, 16 / scale))]); setSel(picked().map((_, i) => n + i)); }}>Duplicate</button>
          <button type="button" className="btn sm" onClick={(e) => openMenuAt(e.currentTarget, [...PEN_COLORS, ...HL_COLORS].map((c, i) => ({ label: COLOR_NAMES[i], swatch: c, onSelect: () => recolor(c) })))}>Color</button>
          {onMakeTile && <button type="button" className="btn sm" onClick={() => { const p = picked(), b = bbox(p)!; const s = new Set(sel); setSel([]); commit(cur.current.filter((_, i) => !s.has(i))); onMakeTile(p, b); }}>Make a tile</button>}
          <button type="button" className="btn sm danger" onClick={() => { const s = new Set(sel); setSel([]); commit(cur.current.filter((_, i) => !s.has(i))); }}>Delete</button>
        </div>
      )}
    </div>
  );
}
