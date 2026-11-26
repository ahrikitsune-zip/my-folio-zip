// The pen's shared state: which drawing you're writing in, the tool, color and size, and the ruler.
// One floating pen toolbar (PenHost) serves every drawing block and the write-on-the-page layer.
import { useSyncExternalStore } from "react";
import { ERASER_SIZES, HL_COLORS, HL_SIZES, PEN_COLORS, PEN_SIZES } from "./geom";

export type Tool = "pen" | "hl" | "eraser" | "lasso";
export interface Tools { tool: Tool; pen: string; hl: string; size: [number, number, number]; finger: boolean }
export interface Ruler { on: boolean; cx: number; cy: number; a: number }
/** What the toolbar can ask the drawing you're in to do. */
export interface SurfaceApi { undo(): void; redo(): void; canUndo(): boolean; canRedo(): boolean; deleteSelection(): boolean; clearSelection(): boolean; el(): HTMLElement | null }

interface State { active: string | null; tools: Tools; ruler: Ruler; rev: number }
const KEY = "folio.pen";
const load = (): Tools => {
  const d: Tools = { tool: "pen", pen: PEN_COLORS[0], hl: HL_COLORS[0], size: [1, 1, 1], finger: false };
  try { return { ...d, ...JSON.parse(localStorage.getItem(KEY) || "{}"), tool: "pen" }; } catch { return d; }
};
let st: State = { active: null, tools: load(), ruler: { on: false, cx: 0, cy: 0, a: 0 }, rev: 0 };
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const set = (p: Partial<State>) => { st = { ...st, ...p, rev: st.rev + 1 }; emit(); };

export function usePen() {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => st);
}
export const penState = () => st;

let api: SurfaceApi | null = null;
/** Start writing in a drawing (by its id). */
export function startPen(id: string) { if (st.active !== id) { api = null; set({ active: id }); } }
export function stopPen() { api?.clearSelection(); api = null; if (st.active) set({ active: null, ruler: { ...st.ruler, on: false } }); }
export function bindSurface(id: string, a: SurfaceApi | null) { if (st.active === id) { api = a; set({}); } }
export const surface = () => api;
/** Tell the toolbar that undo/redo or the selection changed. */
export const touched = () => set({});

export function setTools(p: Partial<Tools>) {
  const tools = { ...st.tools, ...p };
  try { localStorage.setItem(KEY, JSON.stringify(tools)); } catch { /* private window */ }
  api?.clearSelection();
  set({ tools });
}
const SIZES = { pen: PEN_SIZES, hl: HL_SIZES, eraser: ERASER_SIZES, lasso: PEN_SIZES } as const;
const slot = (t: Tool) => (t === "pen" || t === "lasso" ? 0 : t === "hl" ? 1 : 2);
export const sizeIndex = (t = st.tools) => t.size[slot(t.tool)];
export const widthOf = (t = st.tools) => SIZES[t.tool][sizeIndex(t)];
export function setSize(i: number) { const size = [...st.tools.size] as Tools["size"]; size[slot(st.tools.tool)] = i; setTools({ size }); }
export const colorOf = (t = st.tools) => (t.tool === "hl" ? t.hl : t.pen);

/* ---------------- ruler ---------------- */
export const RULER_H = 64;
export const rulerLen = () => Math.min(innerWidth - 24, 760);
export function setRuler(p: Partial<Ruler>) { set({ ruler: { ...st.ruler, ...p } }); }
export function toggleRuler() {
  const on = !st.ruler.on;
  const r = st.ruler.cx ? st.ruler : { ...st.ruler, cx: innerWidth / 2, cy: innerHeight / 2, a: 0 };
  set({ ruler: { ...r, on } });
}
/** If a stroke starts along an edge of the ruler, the edge it should follow (in screen pixels). */
export function rulerEdge(x: number, y: number): { ox: number; oy: number; ux: number; uy: number } | null {
  const r = st.ruler;
  if (!r.on) return null;
  const a = (r.a * Math.PI) / 180, ux = Math.cos(a), uy = Math.sin(a), nx = -uy, ny = ux;
  const dx = x - r.cx, dy = y - r.cy;
  const along = dx * ux + dy * uy, across = dx * nx + dy * ny, half = RULER_H / 2;
  if (Math.abs(along) > rulerLen() / 2 + 12) return null;
  if (Math.abs(across) < half - 8 || Math.abs(across) > half + 30) return null;
  const s = Math.sign(across) * (half + 1.5);
  return { ox: r.cx + nx * s, oy: r.cy + ny * s, ux, uy };
}
export function onEdge(e: { ox: number; oy: number; ux: number; uy: number }, x: number, y: number): [number, number] {
  const t = (x - e.ox) * e.ux + (y - e.oy) * e.uy;
  return [e.ox + e.ux * t, e.oy + e.uy * t];
}
