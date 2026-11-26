// Canvas page: tiles you place anywhere on a dotted page (xTiles-style).
// Tiles are items (kind "tile") under the canvas page; each tile's text is a content record, like a page.
// Only the tile you're editing has a live editor; the toolbar floats above it (or stays fixed, in Settings).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import { generateHTML } from "@tiptap/core";
import {
  children, createItem, docTitle, getItem, isAlive, items, pageDoc, pageInk, restoreItem, saveTileDefaults, setFind, setPageDoc, setTodoChecked,
  sharedState, todos, trashItem, updateItem, useApp, type ItemRow
} from "../lib/store";
import type { DocJSON, Item } from "../lib/model";
import { usePrefs } from "../lib/prefs";
import { extensions } from "./editor/extensions";
import { Toolbar } from "./editor/Toolbar";
import { onEditorContextMenu } from "./editor/contextMenu";
import { textOn } from "./editor/tables";
import { flash } from "./editor/find";
import { CoverBanner } from "./Cover";
import { ColorPicker } from "./ColorPicker";
import { ItemMark, pickIcon } from "./IconPicker";
import { Caret, Icon } from "./icons";
import { confirmBox, openDialog, openMenu, showToast, type MenuItem } from "./overlays";
import { Sortable, SortableList } from "./sortable";
import { InkLayer, PenButton, PenToolButton } from "./ink/InkLayer";
import { maxY, scaleStroke, bbox, type Box, type Stroke } from "./ink/geom";

const GRID = 22;           // the dot spacing; tiles snap to it
const SNAP = 8;            // distance at which a tile lines up with another tile's edge
const MIN_W = 180;
export const TILE_COLORS = [
  { name: "Amber", c: "#FCE3B6" }, { name: "Teal", c: "#CFEDE4" }, { name: "Blue", c: "#DCE7FA" },
  { name: "Purple", c: "#E9E1F8" }, { name: "Rose", c: "#F9DCE5" }, { name: "Slate", c: "#DEE4EF" }
];
const STYLES: { id: NonNullable<Item["tstyle"]>; label: string }[] = [
  { id: "stripe", label: "Stripe" }, { id: "header", label: "Header" }, { id: "tint", label: "Tinted" }, { id: "plain", label: "Plain" }
];
const snapG = (v: number) => Math.round(v / GRID) * GRID;
const tileName = (t: ItemRow) => t.title || docTitle(t.id).slice(0, 40) || "Untitled tile";

export const CanvasIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3" /><rect x="6" y="7" width="6" height="5" rx="1" /><rect x="13" y="11" width="5" height="6" rx="1" /></svg>
);

/* ---------------- actions ---------------- */

async function newTile(canvasId: string, x: number, y: number) {
  const d = sharedState().tileDefaults ?? {};
  const top = Math.max(0, ...children(canvasId, "tile").map((t) => t.order));
  return createItem("tile", canvasId, "", {
    x: Math.max(0, snapG(x)), y: Math.max(0, snapG(y)), w: 330, order: top + 1,
    tstyle: (d.tstyle as Item["tstyle"]) ?? "stripe", color: d.color ?? TILE_COLORS[0].c,
    showTitle: d.showTitle ?? true, progress: d.progress ?? false, collapsible: d.collapsible ?? false
  });
}

async function deleteTile(t: ItemRow) {
  if (!(await confirmBox(`Delete “${tileName(t)}”?`, "The tile will move to the Trash. You can restore it from there for 30 days."))) return;
  await trashItem(t.id);
  showToast("Tile moved to the Trash", { label: "Undo", run: () => void restoreItem(t.id) });
}

async function copyTile(t: ItemRow) {
  const top = Math.max(0, ...children(t.parentId, "tile").map((x) => x.order));
  const { id: _i, ...rest } = t; void _i;
  const id = await createItem("tile", t.parentId, t.title, { ...rest, x: (t.x ?? 0) + GRID, y: (t.y ?? 0) + GRID, order: top + 1, collapsed: false });
  await setPageDoc(id, pageDoc(t.id));
}

function tileMenu(t: ItemRow): MenuItem[] {
  return [
    { label: "Tile settings…", onSelect: () => openTileSettings(t.id) },
    { label: "Icon or image…", onSelect: () => pickIcon(t) },
    { label: "Copy", onSelect: () => void copyTile(t) },
    { label: "Reset size", disabled: (t.w ?? 330) === 330 && !t.h, onSelect: () => void updateItem(t.id, { w: 330, h: null }) },
    { label: "Bring to front", onSelect: () => void updateItem(t.id, { order: Math.max(0, ...children(t.parentId, "tile").map((x) => x.order)) + 1 }) },
    moveToCanvas(t),
    { label: "Delete…", danger: true, separatorBefore: true, onSelect: () => void deleteTile(t) }
  ];
}

/** Move a tile to another canvas page (it lands below that page's tiles). */
function moveToCanvas(t: ItemRow): MenuItem {
  const canvases = items().filter((p) => p.kind === "page" && p.layout === "canvas" && p.id !== t.parentId && isAlive(p.id));
  if (!canvases.length) return { label: "Move to another canvas", disabled: true, onSelect: () => {} };
  return {
    label: "Move to another canvas", onSelect: () => {},
    sub: canvases.map((c) => ({
      label: c.title || "Untitled canvas",
      onSelect: () => {
        const bottom = Math.max(0, ...children(c.id, "tile").map((x) => (x.y ?? 0) + 200));
        const from = t.parentId, x = t.x, y = t.y;
        void updateItem(t.id, { parentId: c.id, x: 0, y: snapG(bottom) });
        showToast(`Moved to “${c.title || "Untitled canvas"}”`, { label: "Undo", run: () => void updateItem(t.id, { parentId: from, x, y }) });
      }
    }))
  };
}

/** Phone reordering: tiles swap places, so the computer layout keeps the same spots in the new order. */
function restack(reading: ItemRow[], ids: string[]) {
  const slots = reading.map((t) => ({ x: t.x ?? 0, y: t.y ?? 0 }));
  ids.forEach((id, k) => {
    const t = reading.find((r) => r.id === id);
    if (t && ((t.x ?? 0) !== slots[k].x || (t.y ?? 0) !== slots[k].y)) void updateItem(id, slots[k]);
  });
}

/* ---------------- tile settings ---------------- */

function Switch({ label, hint, on, set }: { label: string; hint: string; on: boolean; set: (v: boolean) => void }) {
  return (
    <button role="switch" aria-checked={on} className="tile-switch" onClick={() => set(!on)}>
      <span className="ts-text"><b>{label}</b><span>{hint}</span></span>
      <span className={`ts-track${on ? " on" : ""}`}><span /></span>
    </button>
  );
}

function TileSettings({ id, close }: { id: string; close: () => void }) {
  const app = useApp();
  const t = getItem(id, app);
  if (!t) return null;
  const set = (patch: Partial<Item>) => void updateItem(id, patch);
  const saved = (sharedState(app).swatches ?? []).slice(0, 6);
  const look = tileLook(t);
  return (
    <div className="tile-settings">
      <h3>This tile</h3>
      <div className="lbl-sm">Style</div>
      <div className="ts-styles">
        {STYLES.map((s) => (
          <button key={s.id} className={`ts-style${(t.tstyle ?? "stripe") === s.id ? " on" : ""}`} aria-pressed={(t.tstyle ?? "stripe") === s.id} onClick={() => set({ tstyle: s.id })}>
            <span className={`ts-mini s-${s.id}`} style={look.vars} />{s.label}
          </button>
        ))}
      </div>
      {t.tstyle !== "plain" && (
        <>
          <div className="lbl-sm">Color</div>
          <div className="swatches">
            {[...TILE_COLORS.map((x) => x.c), ...saved].map((c) => (
              <button key={c} aria-label={`Tile color ${c}`} className={(t.color ?? "").toUpperCase() === c.toUpperCase() ? "on" : ""} style={{ background: c }} onClick={() => set({ color: c })} />
            ))}
            <button className="swatch-more" aria-label="Any color" title="Any color…" onClick={() => {
              let picked = t.color ?? TILE_COLORS[0].c;
              close();
              openDialog("Tile color", (c2) => (
                <div>
                  <h3>Tile color</h3>
                  <ColorPicker value={picked} onChange={(h) => (picked = h)} />
                  <div className="row end"><button className="btn" onClick={c2}>Cancel</button><button className="btn primary" onClick={() => { c2(); set({ color: picked }); }}>Apply</button></div>
                </div>
              ));
            }}>+</button>
          </div>
        </>
      )}
      <div className="lbl-sm">Parts</div>
      <Switch label="Title" hint="Name at the top" on={t.showTitle !== false} set={(v) => set({ showTitle: v })} />
      <Switch label="Progress" hint="Shows “2 of 4” checklist items done" on={!!t.progress} set={(v) => set({ progress: v })} />
      <Switch label="Collapsible" hint="Fold the tile to its title" on={!!t.collapsible} set={(v) => set({ collapsible: v, collapsed: v ? t.collapsed : false })} />
      <button className="btn wide ghost" onClick={() => { close(); pickIcon(t); }}>{t.emoji || t.image ? "Change icon…" : "Add an icon…"}</button>
      <button className="btn wide ghost" onClick={() => {
        void saveTileDefaults({ tstyle: t.tstyle, color: t.color, showTitle: t.showTitle !== false, progress: !!t.progress, collapsible: !!t.collapsible });
        showToast("New tiles will look like this one");
      }}>Make this the default for new tiles</button>
      <div className="row end">
        <button className="btn danger" onClick={() => { close(); void deleteTile(t); }}>Delete…</button>
        <span className="sp" />
        <button className="btn primary" onClick={close}>Done</button>
      </div>
    </div>
  );
}
export const openTileSettings = (id: string) => openDialog("Tile settings", (close) => <TileSettings id={id} close={close} />);

/** Colors for a tile's style: band/stripe color, its text color, and a tint for the whole tile. */
function tileLook(t: ItemRow) {
  const c = t.color || TILE_COLORS[0].c;
  return { vars: { "--tc": c, "--tc-fg": textOn(c) } as React.CSSProperties };
}

/* ---------------- one tile ---------------- */

function TileEditor({ t, onEditor, at }: { t: ItemRow; onEditor: (e: Editor | null) => void; at: { x: number; y: number } | null }) {
  const timer = useRef<number>();
  const editor = useEditor({
    extensions,
    content: pageDoc(t.id),
    editorProps: { attributes: { class: "page-body tile-body", "aria-label": "Tile text" } },
    onUpdate: ({ editor: e }) => {
      clearTimeout(timer.current);
      timer.current = window.setTimeout(() => { timer.current = undefined; void setPageDoc(t.id, e.getJSON() as DocJSON); }, 400);
    }
  });
  useEffect(() => {
    if (!editor) return;
    onEditor(editor);
    const pos = at ? editor.view.posAtCoords({ left: at.x, top: at.y })?.pos : null;
    editor.chain().focus(pos ?? "end").run();
    const dom = editor.view.dom;
    const menu = (ev: MouseEvent) => onEditorContextMenu(editor, ev);
    dom.addEventListener("contextmenu", menu);
    return () => {
      dom.removeEventListener("contextmenu", menu);
      if (timer.current) { clearTimeout(timer.current); void setPageDoc(t.id, editor.getJSON() as DocJSON); }
      onEditor(null);
    };
  }, [editor]); // eslint-disable-line react-hooks/exhaustive-deps
  return <EditorContent editor={editor} />;
}

interface Guide { x?: number; y?: number }
/** True while resizing (not moving): show the size label. */
const mode = (d: { x: number; y: number }, t: ItemRow) => d.x === (t.x ?? 0) && d.y === (t.y ?? 0);

function Tile({ t, stacked, active, others, onActivate, onEditor, onGuides, z }: {
  t: ItemRow; stacked: boolean; active: boolean; others: ItemRow[]; z: number;
  onActivate: (id: string, at: { x: number; y: number } | null) => void; onEditor: (e: Editor | null) => void; onGuides: (g: Guide[]) => void;
}) {
  const app = useApp();
  const doc = pageDoc(t.id, app);
  const html = useMemo(() => { try { return generateHTML(doc as never, extensions); } catch { return ""; } }, [doc]);
  const [drag, setDrag] = useState<{ x: number; y: number; w: number; h: number | null } | null>(null);
  const [title, setTitle] = useState(t.title);
  const [clickAt, setClickAt] = useState<{ x: number; y: number } | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => setTitle(t.title), [t.title]);

  const x = drag?.x ?? t.x ?? 0, y = drag?.y ?? t.y ?? 0, w = drag?.w ?? t.w ?? 330;
  const h = drag ? drag.h : t.h ?? null;
  const style = t.tstyle ?? "stripe";
  const showTitle = t.showTitle !== false;
  const tasks = todos(app).filter((d) => d.pageId === t.id && d.text.trim());
  const done = tasks.filter((d) => d.checked).length;
  const collapsed = !!t.collapsible && !!t.collapsed;

  /** Move or resize with the pointer; tiles snap to the dots and line up with other tiles' edges.
   *  Resize: "w" = right edge (width), "h" = bottom edge (height), "wh" = corner (both). */
  const startDrag = (e: React.PointerEvent, mode: "move" | "w" | "h" | "wh") => {
    if (stacked || e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    const node = el.current!;
    // The height the tile needs for its title and text (a dragged height can only make it taller).
    const natural = [...node.children].reduce((sum, c) => sum + ((c as HTMLElement).classList.contains("tile-head") || (c as HTMLElement).classList.contains("tile-content") ? (c as HTMLElement).offsetHeight : 0), 0) + 8;
    const start = { px: e.clientX, py: e.clientY, x: t.x ?? 0, y: t.y ?? 0, w: t.w ?? 330, h: node.offsetHeight };
    let cur = { x: start.x, y: start.y, w: start.w, h: t.h ?? null };
    let moved = false;
    const xs = others.flatMap((o) => [o.x ?? 0, (o.x ?? 0) + (o.w ?? 330)]);
    const ys = others.map((o) => o.y ?? 0);
    const near = (v: number, list: number[]) => list.find((l) => Math.abs(l - v) <= SNAP);
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - start.px, dy = ev.clientY - start.py;
      if (!moved && Math.abs(dx) + Math.abs(dy) < 4) return;
      moved = true;
      const guides: Guide[] = [];
      if (mode === "move") {
        let nx = snapG(start.x + dx), ny = snapG(start.y + dy);
        const lx = near(start.x + dx, xs), rx = near(start.x + dx + start.w, xs), ty = near(start.y + dy, ys);
        if (lx !== undefined) { nx = lx; guides.push({ x: lx }); } else if (rx !== undefined) { nx = rx - start.w; guides.push({ x: rx }); }
        if (ty !== undefined) { ny = ty; guides.push({ y: ty }); }
        cur = { ...cur, x: Math.max(0, nx), y: Math.max(0, ny) };
      } else {
        let nw = start.w, nh = cur.h;
        if (mode !== "h") {
          nw = Math.max(MIN_W, snapG(start.w + dx));
          const r = near(start.x + start.w + dx, xs);
          if (r !== undefined && r - start.x >= MIN_W) { nw = r - start.x; guides.push({ x: r }); }
        }
        if (mode !== "w") {
          const raw = start.h + dy;
          nh = raw <= natural + 6 ? null : Math.max(natural, snapG(raw));
        }
        cur = { ...cur, w: nw, h: nh };
      }
      setDrag(cur);
      onGuides(guides);
    };
    const up = () => {
      removeEventListener("pointermove", move); removeEventListener("pointerup", up);
      onGuides([]); setDrag(null);
      if (!moved) return;
      if (mode === "move") void updateItem(t.id, { x: cur.x, y: cur.y });
      else void updateItem(t.id, { w: cur.w, h: cur.h });
    };
    addEventListener("pointermove", move); addEventListener("pointerup", up);
  };

  const onBodyClick = (e: React.MouseEvent) => {
    const tg = e.target as HTMLElement;
    if (tg instanceof HTMLInputElement && tg.type === "checkbox") {
      e.stopPropagation();
      const boxes = [...(body.current?.querySelectorAll('ul[data-type="taskList"] > li > label > input') ?? [])];
      const i = boxes.indexOf(tg);
      if (i >= 0) void setTodoChecked(t.id, i, tg.checked);
      return;
    }
    if (tg.closest('ul[data-type="taskList"] > li > label') || tg.closest("a")) return;
    setClickAt({ x: e.clientX, y: e.clientY });
    onActivate(t.id, { x: e.clientX, y: e.clientY });
  };

  const head = (
    <div className={`tile-head${showTitle ? "" : " bare"}`} onPointerDown={(e) => { if (!(e.target as HTMLElement).closest("input, button")) startDrag(e, "move"); }}
      onContextMenu={(e) => openMenu(e, tileMenu(t))} title={stacked ? undefined : "Drag to move"}>
      {showTitle && (
        <>
          {(t.emoji || t.image) && <ItemMark item={t} fallback={null} />}
          <input className="tile-title" value={title} placeholder="Title" aria-label="Tile title"
            onChange={(e) => setTitle(e.target.value)} onBlur={() => { if (title !== t.title) void updateItem(t.id, { title }); }}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); (e.target as HTMLInputElement).blur(); onActivate(t.id, null); } }} />
        </>
      )}
      {t.progress && tasks.length > 0 && <span className="tile-progress">{done} of {tasks.length}</span>}
      {t.collapsible && (
        <button className="tile-fold" aria-label={collapsed ? "Expand tile" : "Fold tile"} aria-expanded={!collapsed} onClick={() => void updateItem(t.id, { collapsed: !collapsed })}><Caret open={!collapsed} /></button>
      )}
      <button className="tile-more" aria-label={`Settings for ${tileName(t)}`} title="Tile settings" onClick={(e) => { e.stopPropagation(); openTileSettings(t.id); }}>{Icon.more()}</button>
    </div>
  );

  return (
    <div ref={el} className={`tile s-${style}${active ? " active" : ""}${drag ? " moving" : ""}${showTitle ? "" : " no-title"}`}
      style={{ ...(stacked ? {} : { left: x, top: y, width: w, minHeight: h ?? undefined, zIndex: active || drag ? 35 : z }), ...tileLook(t).vars }}
      data-tile={t.id}>
      {head}
      {!collapsed && (
        <div ref={body} className="tile-content">
          {active
            ? <TileEditor t={t} onEditor={onEditor} at={clickAt} />
            : <div className="page-body tile-body tile-static" onClick={onBodyClick} dangerouslySetInnerHTML={{ __html: html || "<p></p>" }} />}
        </div>
      )}
      {!stacked && (
        <>
          <span className="tile-resize rx" aria-label="Drag to change the width" title="Drag to change the width" onPointerDown={(e) => startDrag(e, "w")} />
          <span className="tile-resize ry" aria-label="Drag to change the height" title="Drag to change the height" onPointerDown={(e) => startDrag(e, "h")} />
          <span className="tile-resize rxy" aria-label="Drag to resize" title="Drag to resize" onPointerDown={(e) => startDrag(e, "wh")}>
            <svg width="10" height="10" viewBox="0 0 10 10" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true"><path d="M9 3 3 9M9 6 6 9" /></svg>
          </span>
          {drag && mode(drag, t) && <span className="tile-size" aria-hidden="true">{Math.round(w)} × {h ? Math.round(h) : "auto"}</span>}
        </>
      )}
    </div>
  );
}

/* ---------------- the canvas ---------------- */

export function CanvasView({ page }: { page: ItemRow }) {
  const app = useApp();
  const prefs = usePrefs();
  const [active, setActive] = useState<{ id: string; at: { x: number; y: number } | null } | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [guides, setGuides] = useState<Guide[]>([]);
  const [title, setTitle] = useState(page.title);
  const [narrow, setNarrow] = useState(false);
  const area = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => setTitle(page.title), [page.id, page.title]);
  useEffect(() => setActive(null), [page.id]);
  // Opened from search: bring the tile into view and flash it.
  useEffect(() => {
    const f = app.find;
    if (!f || getItem(f.target, app)?.parentId !== page.id) return;
    setFind(null);
    requestAnimationFrame(() => flash(document.querySelector(`[data-tile="${f.target}"]`)));
  }, [app.find, page.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setNarrow(el.clientWidth < 640));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const tiles = children(page.id, "tile", app);
  // Phone: tiles stack in reading order (top to bottom, then left to right).
  const reading = [...tiles].sort((a, b) => (a.y ?? 0) - (b.y ?? 0) || (a.x ?? 0) - (b.x ?? 0));
  const width = Math.max(0, ...tiles.map((t) => (t.x ?? 0) + (t.w ?? 330))) + 400;
  const ink = pageInk(page.id, app) as Stroke[];
  const inkBox = ink.length ? bbox(ink) : null;
  const height = Math.max(Math.max(0, ...tiles.map((t) => (t.y ?? 0))) + 700, Math.ceil(maxY(ink)) + 300);
  const widthAll = Math.max(width, inkBox ? Math.ceil(inkBox.x + inkBox.w) + 200 : 0);
  /** Lasso some handwriting, then "Make a tile": it moves into a new tile at the same spot. */
  const inkToTile = async (picked: Stroke[], b: Box) => {
    const pad = 8, innerW = Math.max(160, b.w + pad * 2), k = 1000 / innerW;
    const id = await newTile(page.id, b.x - pad - 16, b.y - pad - 44);
    await updateItem(id, { w: Math.ceil(innerW + 32) });
    const strokes = picked.map((s) => scaleStroke(s, k, -(b.x - pad), -(b.y - pad)));
    await setPageDoc(id, { type: "doc", content: [{ type: "ink", attrs: { strokes, h: Math.ceil((b.h + pad * 2) * k), paper: "plain" } }, { type: "paragraph" }] });
    showToast("Your handwriting is now a tile");
  };
  const act = active ? getItem(active.id, app) : undefined;
  const created = new Date(page.createdAt).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });

  const addAt = async (x: number, y: number) => { const id = await newTile(page.id, x, y); setActive({ id, at: null }); };
  const addNext = () => {
    const bottom = Math.max(0, ...tiles.map((t) => {
      const el = area.current?.querySelector(`[data-tile="${t.id}"]`) as HTMLElement | null;
      return (t.y ?? 0) + (el?.offsetHeight ?? 120);
    }));
    void addAt(0, tiles.length ? bottom + GRID : 0);
  };
  const onAreaDown = (e: React.MouseEvent) => {
    const tg = e.target as HTMLElement;
    if (tg.closest(".tile, .toolbar, .menu")) return;
    if (tg !== area.current) { setActive(null); return; }
    if (active) { setActive(null); return; } // first click outside just stops editing
    if (narrow) return;
    const r = area.current!.getBoundingClientRect();
    void addAt(e.clientX - r.left - 20, e.clientY - r.top - 20);
  };

  // Floating toolbar: above the tile being edited (inside the canvas, so it scrolls with it).
  // Above the tile when there's room; below it for a tile at the very top, so it never covers the page title.
  const actH = act ? ((area.current?.querySelector(`[data-tile="${act.id}"]`) as HTMLElement | null)?.offsetHeight ?? 120) : 0;
  const floatAt = act && !narrow && !prefs.fixedToolbar
    ? { left: Math.max(0, act.x ?? 0), top: (act.y ?? 0) >= 50 ? (act.y ?? 0) - 50 : (act.y ?? 0) + actH + 8 }
    : null;
  const tileBtn = act ? (
    <button type="button" className="tb-btn tile-btn" aria-label="Tile settings" title="Tile settings" onClick={() => openTileSettings(act.id)}>
      <span className="tile-chip" style={tileLook(act).vars} />Tile
    </button>
  ) : null;

  return (
    <>
      {editor && !floatAt ? <Toolbar editor={editor} trailing={tileBtn} reserve={70} />
        : <div className="toolbar board-hint" aria-hidden="true">{narrow ? "Tap a tile to edit it · + Tile adds one" : "Click empty space to add a tile · drag a tile by its top to move it · drag its edges or corner to resize"}</div>}
      <div ref={scroller} className="page-scroll canvas-scroll" onMouseDown={(e) => { if (!(e.target as HTMLElement).closest(".tile, .toolbar, .menu, .canvas-area")) setActive(null); }}>
        <CoverBanner page={page} />
        <div className="canvas-head">
          <input className="board-title" value={title} placeholder="Untitled canvas" aria-label="Canvas title" onChange={(e) => { setTitle(e.target.value); void updateItem(page.id, { title: e.target.value }); }} />
          <span className="board-meta"><CanvasIcon /> Canvas · {created}</span>
          <span className="sp" />
          {!narrow && <PenToolButton pageId={page.id} className="btn sm pen-head" />}
          <button className="btn sm" onClick={addNext}>{Icon.plus()} Tile</button>
        </div>
        <div ref={area} className={`canvas-area${narrow ? " stacked" : ""}`} style={narrow ? undefined : { width: widthAll, height }} onMouseDown={onAreaDown}>
          {narrow ? (
            // Phone: tiles stack in reading order. Press and hold the grip, then drag, to change the order.
            <SortableList ids={reading.map((t) => t.id)} axis="y" onReorder={(ids) => restack(reading, ids)}>
              {reading.map((t, i) => (
                <Sortable key={t.id} id={t.id}>
                  {({ ref, style, dragProps, dragging }) => (
                    <div ref={ref} style={style} className={`stack-item${dragging ? " dragging" : ""}`}>
                      <span className="stack-grip" {...dragProps} aria-label={`Move ${tileName(t)}`} title="Press, hold and drag to move">⠿</span>
                      <Tile t={t} stacked active={active?.id === t.id} z={i + 1} others={[]}
                        onActivate={(id, at) => setActive({ id, at })} onEditor={setEditor} onGuides={setGuides} />
                    </div>
                  )}
                </Sortable>
              ))}
            </SortableList>
          ) : tiles.map((t, i) => (
            <Tile key={t.id} t={t} stacked={false} active={active?.id === t.id} z={i + 1} others={tiles.filter((o) => o.id !== t.id)}
              onActivate={(id, at) => setActive({ id, at })} onEditor={setEditor} onGuides={setGuides} />
          ))}
          {guides.map((g, i) => <div key={i} className="canvas-guide" style={g.x !== undefined ? { left: g.x, top: 0, bottom: 0, width: 0 } : { top: g.y, left: 0, right: 0, height: 0 }} />)}
          {floatAt && editor && (
            <div className="tile-toolbar" style={{ left: floatAt.left, top: floatAt.top }}>
              <Toolbar editor={editor} floating trailing={tileBtn} reserve={70} />
            </div>
          )}
          {!narrow && <InkLayer pageId={page.id} fixedScale={1} onMakeTile={(p, b) => void inkToTile(p, b)} />}
          {tiles.length === 0 && <p className="canvas-empty">{narrow ? <>Tap <b>+ Tile</b> to add your first tile.</> : <>Click anywhere on the dots to add a tile, or use <b>+ Tile</b>.</>}</p>}
        </div>
      </div>
      {!narrow && <PenButton pageId={page.id} />}
    </>
  );
}
