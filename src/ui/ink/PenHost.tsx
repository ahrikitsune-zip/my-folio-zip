// The pen toolbar (floating at the bottom while you write) and the ruler, for every drawing in the app.
import { useEffect, useRef } from "react";
import { HL_COLORS, PEN_COLORS } from "./geom";
import { RULER_H, colorOf, rulerLen, setRuler, setSize, setTools, sizeIndex, stopPen, surface, toggleRuler, usePen, type Tool } from "./session";

const I = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
const TOOLS: { id: Tool; label: string; d: string }[] = [
  { id: "pen", label: "Pen", d: "M4 20l1-4L16 5l3 3L8 19zM14 7l3 3" },
  { id: "hl", label: "Highlighter", d: "M9 15l-3 5h5l2-2M9 15l7-11 4 3-7 11zM9 15l4 3" },
  { id: "eraser", label: "Eraser (or hold the S Pen button)", d: "M8 20h12M5 15l9-9 6 6-7 7H8z" },
  { id: "lasso", label: "Lasso: circle ink to move, recolor or delete it", d: "M12 4c5 0 9 2.5 9 6s-4 6-9 6-9-2.5-9-6 4-6 9-6zM6 15c-1 2 0 4 2 5" }
];

export function PenHost() {
  const pen = usePen();
  const on = !!pen.active;

  // Keys while writing: undo / redo, Delete removes the selection, Esc clears it or puts the pen away.
  useEffect(() => {
    if (!on) return;
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest?.("input, textarea, [contenteditable=true], .modal")) return;
      const s = surface();
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); e.stopPropagation(); if (e.shiftKey) s?.redo(); else s?.undo(); }
      else if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); e.stopPropagation(); s?.redo(); }
      else if (e.key === "Delete" || e.key === "Backspace") { if (s?.deleteSelection()) e.preventDefault(); }
      else if (e.key === "Escape") { if (!s?.clearSelection()) stopPen(); }
    };
    // Clicking outside the drawing (and its toolbar) puts the pen away.
    const down = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest?.(".pen-bar, .ink-ruler, .menu, .modal, .scrim, .pen-fab")) return;
      const el = surface()?.el();
      if (el && el.contains(t)) return;
      stopPen();
    };
    addEventListener("keydown", key, true);
    addEventListener("pointerdown", down, true);
    return () => { removeEventListener("keydown", key, true); removeEventListener("pointerdown", down, true); };
  }, [on]);

  if (!on) return null;
  const t = pen.tools;
  const s = surface();
  const colors = t.tool === "hl" ? HL_COLORS : PEN_COLORS;
  const cur = colorOf(t);
  const showColors = t.tool === "pen" || t.tool === "hl";
  return (
    <>
      <div className="pen-bar" role="toolbar" aria-label="Pen">
        {TOOLS.map((x) => (
          <button key={x.id} type="button" className={`pb-btn${t.tool === x.id ? " on" : ""}`} aria-pressed={t.tool === x.id} aria-label={x.label} title={x.label}
            onClick={() => setTools({ tool: x.id })}><I d={x.d} /></button>
        ))}
        <span className="pb-sep" />
        <button type="button" className={`pb-btn${pen.ruler.on ? " on" : ""}`} aria-pressed={pen.ruler.on} aria-label="Ruler" title="Ruler: draw along its edge for a straight line. Drag to move it; turn it with two fingers or the mouse wheel"
          onClick={toggleRuler}><I d="M3 17L17 3l4 4L7 21zM7 13l2 2M10 10l2 2M13 7l2 2" /></button>
        {showColors && <span className="pb-sep" />}
        {showColors && colors.map((c) => (
          <button key={c} type="button" className={`pb-color${cur === c ? " on" : ""}`} style={{ background: c }} aria-label={`Color ${c}`} aria-pressed={cur === c}
            onClick={() => setTools(t.tool === "hl" ? { hl: c } : { pen: c })} />
        ))}
        {t.tool !== "lasso" && <span className="pb-sep" />}
        {t.tool !== "lasso" && [0, 1, 2].map((i) => (
          <button key={i} type="button" className={`pb-size${sizeIndex(t) === i ? " on" : ""}`} aria-label={["Thin", "Medium", "Thick"][i]} title={["Thin", "Medium", "Thick"][i]}
            aria-pressed={sizeIndex(t) === i} onClick={() => setSize(i)}><span style={{ width: 4 + i * 4, height: 4 + i * 4 }} /></button>
        ))}
        <span className="pb-sep" />
        <button type="button" className={`pb-btn${t.finger ? " on" : ""}`} aria-pressed={t.finger} aria-label="Draw with a finger" title={t.finger ? "Fingers draw (turn off to scroll with a finger)" : "Fingers scroll (turn on to draw with a finger)"}
          onClick={() => setTools({ finger: !t.finger })}><I d="M9 11V5a1.5 1.5 0 013 0v5M12 10V4a1.5 1.5 0 013 0v6M15 10V6a1.5 1.5 0 013 0v7c0 4-2.5 7-6 7-2.5 0-4-1.5-5.5-4L4 12a1.5 1.5 0 012.5-1.5L9 13" /></button>
        <button type="button" className="pb-btn" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!s?.canUndo()} onClick={() => s?.undo()}><I d="M9 14L4 9l5-5M4 9h11a5 5 0 010 10h-3" /></button>
        <button type="button" className="pb-btn" aria-label="Redo" title="Redo (Ctrl+Y)" disabled={!s?.canRedo()} onClick={() => s?.redo()}><I d="M15 14l5-5-5-5M20 9H9a5 5 0 000 10h3" /></button>
        <button type="button" className="btn sm primary pb-done" onClick={stopPen}>Done</button>
      </div>
      {pen.ruler.on && <RulerView />}
    </>
  );
}

/** A straightedge you can move and turn, like the Windows Ink ruler. Lines drawn along its edges come out straight. */
function RulerView() {
  const { ruler } = usePen();
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const len = rulerLen();
  const snapA = (a: number) => { a = ((a % 360) + 360) % 360; for (const s of [0, 45, 90, 135, 180, 225, 270, 315, 360]) if (Math.abs(a - s) < 2.5) return s % 360; return a; };

  const down = (e: React.PointerEvent) => {
    if (e.pointerType === "pen") return; // the pen draws along it, it doesn't move it
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const move = (e: React.PointerEvent) => {
    const m = pts.current;
    const prev = m.get(e.pointerId);
    if (!prev) return;
    const r = ruler;
    if (m.size === 1) {
      setRuler({ cx: r.cx + e.clientX - prev.x, cy: r.cy + e.clientY - prev.y });
    } else {
      const other = [...m.entries()].find(([k]) => k !== e.pointerId)![1];
      const a0 = Math.atan2(prev.y - other.y, prev.x - other.x), a1 = Math.atan2(e.clientY - other.y, e.clientX - other.x);
      const mid0 = { x: (prev.x + other.x) / 2, y: (prev.y + other.y) / 2 }, mid1 = { x: (e.clientX + other.x) / 2, y: (e.clientY + other.y) / 2 };
      setRuler({ a: snapA(r.a + ((a1 - a0) * 180) / Math.PI), cx: r.cx + mid1.x - mid0.x, cy: r.cy + mid1.y - mid0.y });
    }
    m.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const up = (e: React.PointerEvent) => { pts.current.delete(e.pointerId); };
  const ticks = [];
  for (let x = 0; x <= len; x += 10) {
    const k = x % 100 === 0 ? 14 : x % 50 === 0 ? 10 : 6;
    ticks.push(<line key={`t${x}`} x1={x} x2={x} y1={0} y2={k} />, <line key={`b${x}`} x1={x} x2={x} y1={RULER_H} y2={RULER_H - k} />);
    if (x % 100 === 0 && x > 0 && x < len) ticks.push(<text key={`n${x}`} x={x} y={28}>{x / 100}</text>);
  }
  return (
    <div className="ink-ruler" style={{ width: len, height: RULER_H, transform: `translate(${ruler.cx - len / 2}px, ${ruler.cy - RULER_H / 2}px) rotate(${ruler.a}deg)` }}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      onWheel={(e) => setRuler({ a: snapA(ruler.a + (e.deltaY > 0 ? 1 : -1) * (e.shiftKey ? 15 : 1)) })}
      role="slider" aria-label="Ruler angle" aria-valuenow={Math.round(ruler.a)} aria-valuemin={0} aria-valuemax={359}
      tabIndex={0} onKeyDown={(e) => {
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); setRuler({ a: snapA(ruler.a + (e.key === "ArrowRight" ? 1 : -1) * (e.shiftKey ? 15 : 1)) }); }
      }}>
      <svg width={len} height={RULER_H} aria-hidden="true">{ticks}</svg>
      <span className="ink-ruler-angle" style={{ transform: `rotate(${-ruler.a}deg)` }}>{Math.round((360 - ruler.a) % 180)}°</span>
    </div>
  );
}
