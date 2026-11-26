// Handwriting: strokes, their shapes (pressure makes the line thicker or thinner) and hit testing.
// Points are stored as flat [x, y, pressure, x, y, pressure, …] in the surface's own units,
// so a drawing keeps its proportions on a phone, a tablet and a computer.

export interface Stroke {
  /** pen: solid, follows pressure · hl: see-through highlighter */
  t: "pen" | "hl";
  c: string;
  w: number;
  p: number[];
}
export interface Box { x: number; y: number; w: number; h: number }

export const PEN_COLORS = ["#1F2A44", "#2F6FDE", "#D9443A", "#2E9E5B", "#7B4FD6", "#E8892C"];
export const HL_COLORS = ["#FFE14D", "#9BE37A", "#FF8FC7", "#7CC8FF", "#FFB35C"];
export const PEN_SIZES = [1.6, 3, 6];
export const HL_SIZES = [10, 18, 28];
export const ERASER_SIZES = [8, 16, 32];

const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;
export const pt = (x: number, y: number, pr: number) => [r1(x), r1(y), r2(pr)];

/** The filled outline of a pen stroke: wider where you pressed harder, with round ends. */
function penPath(p: number[], w: number): string {
  const n = p.length / 3;
  const rad = (i: number) => (w / 2) * (0.35 + 0.95 * (p[i * 3 + 2] || 0.5));
  if (n === 1 || (n === 2 && Math.hypot(p[3] - p[0], p[4] - p[1]) < 0.5)) {
    const r = r1(Math.max(0.6, rad(0))), x = p[0], y = p[1];
    return `M${r1(x - r)} ${y}a${r} ${r} 0 1 0 ${r1(2 * r)} 0a${r} ${r} 0 1 0 ${r1(-2 * r)} 0Z`;
  }
  const L: [number, number][] = [], R: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    let tx = p[b * 3] - p[a * 3], ty = p[b * 3 + 1] - p[a * 3 + 1];
    const len = Math.hypot(tx, ty) || 1;
    tx /= len; ty /= len;
    const r = rad(i), x = p[i * 3], y = p[i * 3 + 1];
    L.push([x - ty * r, y + tx * r]);
    R.push([x + ty * r, y - tx * r]);
  }
  const side = (pts: [number, number][]) => {
    let d = "";
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
      d += `Q${r1(pts[i][0])} ${r1(pts[i][1])} ${r1(mx)} ${r1(my)}`;
    }
    const last = pts[pts.length - 1];
    return d + `L${r1(last[0])} ${r1(last[1])}`;
  };
  const re = r1(Math.max(0.5, rad(n - 1))), rs = r1(Math.max(0.5, rad(0)));
  const Rr = [...R].reverse();
  return `M${r1(L[0][0])} ${r1(L[0][1])}${side(L)}A${re} ${re} 0 0 1 ${r1(Rr[0][0])} ${r1(Rr[0][1])}${side(Rr)}A${rs} ${rs} 0 0 1 ${r1(L[0][0])} ${r1(L[0][1])}Z`;
}

/** A smooth centre line (for the highlighter, the lasso and the eraser trail). */
export function linePath(p: number[], step = 3): string {
  const n = p.length / step;
  if (!n) return "";
  let d = `M${r1(p[0])} ${r1(p[1])}`;
  if (n === 1) return d + `l0.1 0`;
  for (let i = 1; i < n - 1; i++) {
    const x = p[i * step], y = p[i * step + 1], mx = (x + p[(i + 1) * step]) / 2, my = (y + p[(i + 1) * step + 1]) / 2;
    d += `Q${r1(x)} ${r1(y)} ${r1(mx)} ${r1(my)}`;
  }
  return d + `L${r1(p[(n - 1) * step])} ${r1(p[(n - 1) * step + 1])}`;
}

const cache = new WeakMap<Stroke, string>();
export function strokeD(s: Stroke): string {
  let d = cache.get(s);
  if (!d) { d = s.t === "hl" ? linePath(s.p) : penPath(s.p, s.w); cache.set(s, d); }
  return d;
}
/** SVG attributes for a stroke: the same for the live view and for the saved page. */
export function strokeAttrs(s: Stroke): Record<string, string> {
  return s.t === "hl"
    ? { d: strokeD(s), fill: "none", stroke: s.c, "stroke-width": String(s.w), "stroke-linecap": "round", "stroke-linejoin": "round", opacity: "0.45", class: "ink-hl" }
    : { d: strokeD(s), fill: s.c };
}
/** Attribute names React wants. */
export const reactAttrs = (a: Record<string, string>) => {
  const o: Record<string, string> = {};
  for (const [k, v] of Object.entries(a)) o[k === "class" ? "className" : k.replace(/-(\w)/g, (_, c: string) => c.toUpperCase())] = v;
  return o;
};

export function bbox(strokes: Stroke[]): Box | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of strokes) {
    const pad = s.w / 2;
    for (let i = 0; i < s.p.length; i += 3) {
      x0 = Math.min(x0, s.p[i] - pad); y0 = Math.min(y0, s.p[i + 1] - pad);
      x1 = Math.max(x1, s.p[i] + pad); y1 = Math.max(y1, s.p[i + 1] + pad);
    }
  }
  return x0 === Infinity ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
export const maxY = (strokes: Stroke[]) => { const b = bbox(strokes); return b ? b.y + b.h : 0; };

/** Does a stroke pass within `r` of (x, y)? Checks each segment, so fast lines with few points still count. */
export function hits(s: Stroke, x: number, y: number, r: number): boolean {
  const rr = r + s.w / 2, p = s.p;
  if (p.length === 3) return Math.hypot(p[0] - x, p[1] - y) <= rr;
  for (let i = 3; i < p.length; i += 3) {
    const ax = p[i - 3], ay = p[i - 2], bx = p[i], by = p[i + 1];
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0;
    if (Math.hypot(ax + t * dx - x, ay + t * dy - y) <= rr) return true;
  }
  return false;
}

function inside(poly: number[], x: number, y: number) {
  let ok = false;
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const xi = poly[i], yi = poly[i + 1], xj = poly[j], yj = poly[j + 1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) ok = !ok;
  }
  return ok;
}
/** Strokes caught by a lasso (most of their points inside the loop you drew). */
export function lassoed(strokes: Stroke[], poly: number[]): number[] {
  if (poly.length < 6) return [];
  const out: number[] = [];
  strokes.forEach((s, k) => {
    let n = 0, all = 0;
    for (let i = 0; i < s.p.length; i += 3) { all++; if (inside(poly, s.p[i], s.p[i + 1])) n++; }
    if (all && n / all >= 0.6) out.push(k);
  });
  return out;
}

export const moveStroke = (s: Stroke, dx: number, dy: number): Stroke => ({ ...s, p: s.p.map((v, i) => (i % 3 === 0 ? r1(v + dx) : i % 3 === 1 ? r1(v + dy) : v)) });
export const scaleStroke = (s: Stroke, k: number, dx = 0, dy = 0): Stroke =>
  ({ ...s, w: r2(s.w * k), p: s.p.map((v, i) => (i % 3 === 2 ? v : r1((v + (i % 3 === 0 ? dx : dy)) * k))) });
