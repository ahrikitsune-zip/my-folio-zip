// Picture markup: draw on a picture with a pen, highlighter, arrows, boxes, circles and text, and blur private details.
// Saving makes a new picture (the page then shows it); the original stays in page history.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { imageInfo, imageUrl, saveImage } from "../lib/store";
import { ask, confirmBox } from "./overlays";
import { Icon } from "./icons";

type Tool = "pen" | "hl" | "arrow" | "box" | "circle" | "text" | "blur";
interface Op { tool: Tool; color: string; size: number; pts: { x: number; y: number; p: number }[]; text?: string }

const COLORS = ["#E5484D", "#F2A93B", "#30A46C", "#2F6FE4", "#8E4EC6", "#111111", "#FFFFFF"];
const TOOLS: { id: Tool; label: string; d: string }[] = [
  { id: "pen", label: "Pen", d: "M3 21l3.5-1 11-11-2.5-2.5-11 11zM14 6l2.5 2.5" },
  { id: "hl", label: "Highlighter", d: "m9 15 6-6 3 3-6 6H9zM4 20h10" },
  { id: "arrow", label: "Arrow", d: "M5 19 19 5M10 5h9v9" },
  { id: "box", label: "Box", d: "M4 6h16v12H4z" },
  { id: "circle", label: "Circle", d: "M12 4a8 7 0 1 0 0.01 0" },
  { id: "text", label: "Text", d: "M5 6V4h14v2M12 4v16M9 20h6" },
  { id: "blur", label: "Blur (hide details)", d: "M4 4h4v4H4zM12 4h4v4h-4zM8 8h4v4H8zM16 8h4v4h-4zM4 12h4v4H4zM12 12h4v4h-4zM8 16h4v4H8zM16 16h4v4h-4z" }
];
const SIZES = [{ id: 1, label: "Thin" }, { id: 2, label: "Medium" }, { id: 4, label: "Thick" }];

/** Draw one mark onto the picture. `img` is the original (blur reads from it). */
function drawOp(ctx: CanvasRenderingContext2D, op: Op, img: HTMLImageElement, unit: number) {
  const [a, b] = [op.pts[0], op.pts[op.pts.length - 1]];
  const w = op.size * unit;
  ctx.save();
  ctx.strokeStyle = op.color; ctx.fillStyle = op.color; ctx.lineCap = "round"; ctx.lineJoin = "round";
  if (op.tool === "pen" || op.tool === "hl") {
    if (op.tool === "hl") { ctx.globalAlpha = 0.35; ctx.globalCompositeOperation = "multiply"; }
    for (let i = 1; i < op.pts.length; i++) {
      const p0 = op.pts[i - 1], p1 = op.pts[i];
      ctx.lineWidth = op.tool === "hl" ? w * 6 : w * (0.5 + (p1.p || 0.5)); // the pen follows S Pen pressure
      ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
    }
  } else if (op.tool === "box") {
    ctx.lineWidth = w; ctx.strokeRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
  } else if (op.tool === "circle") {
    ctx.lineWidth = w; ctx.beginPath();
    ctx.ellipse((a.x + b.x) / 2, (a.y + b.y) / 2, Math.abs(b.x - a.x) / 2 || 1, Math.abs(b.y - a.y) / 2 || 1, 0, 0, Math.PI * 2); ctx.stroke();
  } else if (op.tool === "arrow") {
    ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    const ang = Math.atan2(b.y - a.y, b.x - a.x), head = Math.max(10, w * 4);
    ctx.beginPath(); ctx.moveTo(b.x, b.y);
    ctx.lineTo(b.x - head * Math.cos(ang - 0.45), b.y - head * Math.sin(ang - 0.45));
    ctx.lineTo(b.x - head * Math.cos(ang + 0.45), b.y - head * Math.sin(ang + 0.45));
    ctx.closePath(); ctx.fill();
  } else if (op.tool === "text" && op.text) {
    const size = Math.max(14, unit * 9 * op.size);
    ctx.font = `600 ${size}px Inter, system-ui, sans-serif`; ctx.textBaseline = "top";
    ctx.lineWidth = size / 6; ctx.strokeStyle = op.color === "#FFFFFF" ? "#111" : "#fff";
    op.text.split("\n").forEach((line, i) => { ctx.strokeText(line, a.x, a.y + i * size * 1.2); ctx.fillText(line, a.x, a.y + i * size * 1.2); });
  } else if (op.tool === "blur") {
    // Pixelate the area so the details can't be read (and can't be "un-blurred" from the saved picture).
    const x = Math.max(0, Math.min(a.x, b.x)), y = Math.max(0, Math.min(a.y, b.y));
    const rw = Math.min(img.naturalWidth - x, Math.abs(b.x - a.x)), rh = Math.min(img.naturalHeight - y, Math.abs(b.y - a.y));
    if (rw > 2 && rh > 2) {
      const block = Math.max(12, Math.round(unit * 10));
      const small = document.createElement("canvas");
      small.width = Math.max(1, Math.round(rw / block)); small.height = Math.max(1, Math.round(rh / block));
      small.getContext("2d")!.drawImage(img, x, y, rw, rh, 0, 0, small.width, small.height);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(small, 0, 0, small.width, small.height, x, y, rw, rh);
    }
  }
  ctx.restore();
}

function Editor({ id, done }: { id: string; done: (newId: string | null) => void }) {
  const url = imageUrl(id);
  const info = imageInfo(id);
  const canvas = useRef<HTMLCanvasElement>(null);
  const img = useRef<HTMLImageElement | null>(null);
  const [ready, setReady] = useState(false);
  const [tool, setTool] = useState<Tool>("pen");
  const [color, setColor] = useState(COLORS[0]);
  const [size, setSize] = useState(2);
  const [ops, setOps] = useState<Op[]>([]);
  const [redo, setRedo] = useState<Op[]>([]);
  const live = useRef<Op | null>(null);
  const [, tick] = useState(0);

  useEffect(() => {
    if (!url) return;
    const im = new Image();
    im.onload = () => { img.current = im; const c = canvas.current!; c.width = im.naturalWidth; c.height = im.naturalHeight; setReady(true); };
    im.src = url;
  }, [url]);
  const unit = () => Math.max(1.5, (img.current?.naturalWidth ?? 1000) / 500);
  const paint = () => {
    const c = canvas.current, im = img.current;
    if (!c || !im) return;
    const ctx = c.getContext("2d")!;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.drawImage(im, 0, 0);
    for (const op of [...ops, ...(live.current ? [live.current] : [])]) drawOp(ctx, op, im, unit());
  };
  useEffect(paint, [ops, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? redoOne() : undo(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") { e.preventDefault(); redoOne(); }
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  });

  const at = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * canvas.current!.width, y: ((e.clientY - r.top) / r.height) * canvas.current!.height, p: e.pressure || 0.5 };
  };
  const down = async (e: React.PointerEvent) => {
    if (!ready || e.button > 0) return;
    e.preventDefault();
    const p = at(e);
    if (tool === "text") {
      const r = await ask("Text on the picture", "", "Add");
      if (r?.text) { setOps((o) => [...o, { tool, color, size, pts: [p], text: r.text }]); setRedo([]); }
      return;
    }
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    live.current = { tool, color, size, pts: [p, p] };
    paint();
  };
  const move = (e: React.PointerEvent) => {
    if (!live.current) return;
    const p = at(e);
    if (live.current.tool === "pen" || live.current.tool === "hl") live.current.pts.push(p);
    else live.current.pts[1] = p;
    paint();
  };
  const up = () => {
    if (!live.current) return;
    const op = live.current;
    live.current = null;
    setOps((o) => [...o, op]); setRedo([]); tick((n) => n + 1);
  };
  const undo = () => setOps((o) => { if (!o.length) return o; setRedo((r) => [o[o.length - 1], ...r]); return o.slice(0, -1); });
  const redoOne = () => setRedo((r) => { if (!r.length) return r; setOps((o) => [...o, r[0]]); return r.slice(1); });
  const save = async () => {
    const c = canvas.current!;
    const mime = info?.mime === "image/png" ? "image/png" : "image/webp";
    const blob = await new Promise<Blob | null>((res) => c.toBlob(res, mime, 0.9));
    if (!blob) return done(null);
    const data = await new Promise<string>((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(",")[1]); fr.readAsDataURL(blob); });
    done(await saveImage({ mime: blob.type, data, w: c.width, h: c.height }));
  };
  const cancel = async () => { if (!ops.length || (await confirmBox("Leave without saving?", "Your marks on this picture will be lost.", "Leave"))) done(null); };
  const btn = (label: string, d: string, on: boolean, run: () => void, disabled = false) => (
    <button type="button" className={`mk-btn${on ? " on" : ""}`} aria-label={label} title={label} aria-pressed={on} disabled={disabled} onClick={run}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
    </button>
  );
  return (
    <div className="markup" role="dialog" aria-modal="true" aria-label="Mark up picture">
      <div className="mk-bar" role="toolbar" aria-label="Markup tools">
        {TOOLS.map((t) => btn(t.label, t.d, tool === t.id, () => setTool(t.id)))}
        <span className="mk-sep" />
        {tool !== "blur" && COLORS.map((c) => (
          <button key={c} type="button" className={`mk-color${color === c ? " on" : ""}`} style={{ background: c }} aria-label={`Color ${c}`} aria-pressed={color === c} onClick={() => setColor(c)} />
        ))}
        {tool !== "blur" && <span className="mk-sep" />}
        {tool !== "blur" && SIZES.map((s) => (
          <button key={s.id} type="button" className={`mk-size${size === s.id ? " on" : ""}`} aria-label={s.label} title={s.label} aria-pressed={size === s.id} onClick={() => setSize(s.id)}>
            <span style={{ width: 4 + s.id * 3, height: 4 + s.id * 3 }} />
          </button>
        ))}
        <span className="mk-sep" />
        {btn("Undo (Ctrl+Z)", "M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3", false, undo, !ops.length)}
        {btn("Redo (Ctrl+Y)", "m15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3", false, redoOne, !redo.length)}
        <span className="sp" />
        <button type="button" className="btn" onClick={() => void cancel()}>Cancel</button>
        <button type="button" className="btn primary" disabled={!ops.length} onClick={() => void save()}>Save</button>
      </div>
      <div className="mk-stage">
        {url ? <canvas ref={canvas} className={`mk-canvas t-${tool}`} onPointerDown={(e) => void down(e)} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
          : <p className="viewer-wait">This picture is still syncing.</p>}
      </div>
      <p className="mk-hint">{tool === "blur" ? "Drag over what you want to hide (names, numbers, faces)." : tool === "text" ? "Click where the text should go." : tool === "pen" ? "Draw with the mouse, a finger or the S Pen (it follows pressure)." : "Drag on the picture."}</p>
    </div>
  );
}

let current: { id: string; resolve: (id: string | null) => void } | null = null;
const ls = new Set<() => void>();
const emit = () => ls.forEach((l) => l());
/** Open the markup editor; resolves with the new picture's id, or null if you cancel. */
export function openMarkup(id: string) {
  return new Promise<string | null>((resolve) => { current = { id, resolve }; emit(); });
}
export function MarkupHost() {
  const m = useSyncExternalStore((l) => { ls.add(l); return () => ls.delete(l); }, () => current);
  if (!m) return null;
  return <Editor key={m.id} id={m.id} done={(nid) => { const r = m.resolve; current = null; emit(); r(nid); }} />;
}
void Icon;
