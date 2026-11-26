// Sticky board: a page type whose notes float into columns like a pinboard.
// Notes are items (kind "note") under the board page; each note's text is a content record, like a page.
// Only the note you're editing has a live editor; the rest are drawn as plain HTML (fast with many notes).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import { generateHTML } from "@tiptap/core";
import {
  children, createItem, docTitle, editedAt, getItem, isAlive, items, openPage, pageDoc, sectionOf, setPageDoc,
  setFind, setTodoChecked, sharedState, trashItem, restoreItem, updateItem, useApp, type ItemRow
} from "../lib/store";
import type { DocJSON } from "../lib/model";
import { extensions } from "./editor/extensions";
import { Toolbar } from "./editor/Toolbar";
import { onEditorContextMenu } from "./editor/contextMenu";
import { textOn } from "./editor/tables";
import { flash } from "./editor/find";
import { CoverBanner } from "./Cover";
import { ColorPicker } from "./ColorPicker";
import { Icon } from "./icons";
import { Sortable, SortableList } from "./sortable";
import { confirmBox, openDialog, openMenu, openMenuAt, showToast, type MenuItem } from "./overlays";

export const NOTE_COLORS = ["#FBEFC4", "#F7DCE2", "#D8E9F3", "#DCEAD5", "#E6DEF3", "#FBE2D3", "#FFFFFF"];
const GAP = 14, ROW = 8;

const lastColor = () => { try { return localStorage.getItem("folio.noteColor") || NOTE_COLORS[0]; } catch { return NOTE_COLORS[0]; } };
const rememberColor = (c: string) => { try { localStorage.setItem("folio.noteColor", c); } catch { /* storage blocked */ } };
const noteName = (id: string) => docTitle(id).slice(0, 40) || "Untitled note";

export const BoardIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" aria-hidden="true"><rect x="3" y="3" width="8" height="10" rx="2" /><rect x="13" y="3" width="8" height="6" rx="2" /><rect x="3" y="15" width="8" height="6" rx="2" /><rect x="13" y="11" width="8" height="10" rx="2" /></svg>
);

/* ---------------- actions ---------------- */

export async function newNote(boardId: string, color = lastColor()) {
  // New notes go first (after pinned ones) so you see them straight away.
  const first = children(boardId, "note").filter((n) => !n.pinned)[0];
  return createItem("note", boardId, "", { color, w: 1, order: first ? first.order - 1 : 1 });
}

function setColor(n: ItemRow, c: string) { rememberColor(c); void updateItem(n.id, { color: c }); }

function pickNoteColor(n: ItemRow) {
  let picked = n.color || NOTE_COLORS[0];
  openDialog("Note color", (close) => (
    <div>
      <h3>Note color</h3>
      <ColorPicker value={picked} onChange={(h) => (picked = h)} />
      <div className="row end">
        <button className="btn" onClick={close}>Cancel</button>
        <button className="btn primary" onClick={() => { close(); setColor(n, picked); }}>Apply</button>
      </div>
    </div>
  ));
}

async function deleteNote(n: ItemRow) {
  const name = noteName(n.id);
  if (!(await confirmBox(`Delete “${name}”?`, "The note will move to the Trash. You can restore it from there for 30 days."))) return;
  await trashItem(n.id);
  showToast("Note moved to the Trash", { label: "Undo", run: () => void restoreItem(n.id) });
}

async function copyNote(n: ItemRow) {
  const sibs = children(n.parentId, "note");
  const next = sibs[sibs.findIndex((x) => x.id === n.id) + 1];
  const id = await createItem("note", n.parentId, "", { color: n.color, w: n.w, h: n.h, order: next ? (n.order + next.order) / 2 : n.order + 1 });
  await setPageDoc(id, pageDoc(n.id));
}

async function turnIntoPage(n: ItemRow) {
  const board = getItem(n.parentId);
  const sec = sectionOf(board);
  if (!board || !sec) return;
  const doc = pageDoc(n.id);
  const title = docTitle(n.id).slice(0, 80);
  const id = await createItem("page", sec.id, title, { layout: "flowing" });
  await setPageDoc(id, doc);
  await trashItem(n.id);
  showToast(`“${title || "Untitled page"}” is now a page`, { label: "Open", run: () => openPage(id) });
}

function boardsExcept(boardId: string | null) {
  return items().filter((p) => p.kind === "page" && p.layout === "board" && p.id !== boardId && isAlive(p.id));
}

function noteMenu(n: ItemRow): MenuItem[] {
  const boards = boardsExcept(n.parentId);
  return [
    { label: "Color…", onSelect: () => pickNoteColor(n) },
    { label: n.pinned ? "Unpin" : "Pin to top", onSelect: () => void updateItem(n.id, { pinned: !n.pinned }) },
    { label: "Copy", onSelect: () => void copyNote(n) },
    { label: "Size", onSelect: () => {}, sub: [
      ...[1, 2, 3].map((c) => ({ label: `${(n.w ?? 1) === c ? "✓ " : "    "}${c} column${c > 1 ? "s" : ""} wide`, onSelect: () => void updateItem(n.id, { w: c }) })),
      { label: `${(n.w ?? 1) >= 6 ? "✓ " : "    "}Full width`, onSelect: () => void updateItem(n.id, { w: 6 }) },
      { label: "Taller", separatorBefore: true, onSelect: () => { const el = document.querySelector(`[data-note="${n.id}"]`) as HTMLElement | null; void updateItem(n.id, { h: Math.round(((el?.offsetHeight ?? 120) + 80) / ROW) * ROW }); } },
      { label: "Fit to the text", disabled: !n.h, onSelect: () => void updateItem(n.id, { h: null }) },
      { label: "Reset size", separatorBefore: true, disabled: (n.w ?? 1) === 1 && !n.h, onSelect: () => void updateItem(n.id, { w: 1, h: null }) }
    ] },
    { label: "Turn into a page", separatorBefore: true, onSelect: () => void turnIntoPage(n) },
    boards.length
      ? { label: "Move to another board", onSelect: () => {}, sub: boards.map((b) => ({ label: b.title || "Untitled board", onSelect: () => void updateItem(n.id, { parentId: b.id, order: 0 }).then(() => showToast(`Moved to “${b.title || "Untitled board"}”`, { label: "Undo", run: () => void updateItem(n.id, { parentId: n.parentId, order: n.order }) })) })) }
      : { label: "Move to another board", disabled: true, onSelect: () => {} },
    { label: "Delete…", danger: true, separatorBefore: true, onSelect: () => void deleteNote(n) }
  ];
}

/** Color swatches across the top of a note's menu. */
function swatchHeader(n: ItemRow) {
  const saved = (sharedState().swatches ?? []).filter((c) => !NOTE_COLORS.includes(c.toUpperCase())).slice(0, 6);
  return (close: () => void) => (
    <div className="quick-bar note-colors" onMouseDown={(e) => e.preventDefault()}>
      <div className="qb-row">
        {[...NOTE_COLORS, ...saved].map((c) => (
          <button key={c} className={`qb-sw mark${(n.color || NOTE_COLORS[0]).toUpperCase() === c.toUpperCase() ? " on" : ""}`} style={{ background: c }}
            aria-label={`Note color ${c}`} title="Note color" onClick={() => { close(); setColor(n, c); }} />
        ))}
        <button className="qb-sw more" aria-label="Custom color" title="Any color…" onClick={() => { close(); pickNoteColor(n); }}>+</button>
      </div>
    </div>
  );
}

/* ---------------- one note ---------------- */

function NoteEditor({ n, onEditor, at }: { n: ItemRow; onEditor: (e: Editor | null) => void; at: { x: number; y: number } | null }) {
  const timer = useRef<number>();
  const editor = useEditor({
    extensions,
    content: pageDoc(n.id),
    editorProps: { attributes: { class: "page-body note-body", "aria-label": "Note text" } },
    onUpdate: ({ editor: e }) => {
      clearTimeout(timer.current);
      timer.current = window.setTimeout(() => { timer.current = undefined; void setPageDoc(n.id, e.getJSON() as DocJSON); }, 400);
    }
  });
  useEffect(() => {
    if (!editor) return;
    onEditor(editor);
    // Put the cursor where you clicked (or at the end).
    const pos = at ? editor.view.posAtCoords({ left: at.x, top: at.y })?.pos : null;
    editor.chain().focus(pos ?? "end").run();
    const dom = editor.view.dom;
    const menu = (ev: MouseEvent) => onEditorContextMenu(editor, ev);
    dom.addEventListener("contextmenu", menu);
    return () => {
      dom.removeEventListener("contextmenu", menu);
      if (timer.current) { clearTimeout(timer.current); void setPageDoc(n.id, editor.getJSON() as DocJSON); }
      onEditor(null);
    };
  }, [editor]); // eslint-disable-line react-hooks/exhaustive-deps
  return <EditorContent editor={editor} />;
}

function Note({ n, cols, colW, active, draggable, onActivate, onEditor }: {
  n: ItemRow; cols: number; colW: number; active: boolean; draggable: boolean;
  onActivate: (id: string, at: { x: number; y: number } | null) => void; onEditor: (e: Editor | null) => void;
}) {
  const app = useApp();
  const doc = pageDoc(n.id, app);
  const html = useMemo(() => { try { return generateHTML(doc as never, extensions); } catch { return ""; } }, [doc]);
  const card = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [span, setSpan] = useState(10);
  const [preview, setPreview] = useState<{ w: number; h: number | null } | null>(null);
  const [clickAt, setClickAt] = useState<{ x: number; y: number } | null>(null);
  const w = Math.min(preview?.w ?? n.w ?? 1, cols);
  const h = preview ? preview.h : n.h ?? null;
  const bg = n.color || NOTE_COLORS[0];
  const fg = textOn(bg);

  // Rows to span = the card's real height (text or dragged height), so notes pack without gaps.
  useLayoutEffect(() => {
    const el = card.current;
    if (!el) return;
    const update = () => setSpan(Math.max(4, Math.ceil((el.offsetHeight + GAP) / ROW)));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /** Drag to resize: "w" = right edge (width, in whole columns), "h" = bottom edge (height), "wh" = corner (both). */
  const startResize = (e: React.PointerEvent, mode: "w" | "h" | "wh" = "wh") => {
    e.preventDefault(); e.stopPropagation();
    const el = card.current!, b = body.current!;
    const start = { x: e.clientX, y: e.clientY, w: el.offsetWidth, h: el.offsetHeight };
    const natural = b.scrollHeight + 28;
    let last: { w: number; h: number | null } = { w: n.w ?? 1, h: n.h ?? null };
    const move = (ev: PointerEvent) => {
      const nw = mode === "h" ? (n.w ?? 1) : Math.max(1, Math.min(cols, Math.round((start.w + ev.clientX - start.x + GAP) / (colW + GAP))));
      const raw = start.h + ev.clientY - start.y;
      const nh = mode === "w" ? (n.h ?? null) : raw <= natural + 6 ? null : Math.round(raw / ROW) * ROW;
      last = { w: nw, h: nh };
      setPreview(last);
    };
    const up = () => {
      removeEventListener("pointermove", move); removeEventListener("pointerup", up);
      setPreview(null);
      if (last.w !== (n.w ?? 1) || last.h !== (n.h ?? null)) void updateItem(n.id, { w: last.w, h: last.h });
    };
    addEventListener("pointermove", move); addEventListener("pointerup", up);
  };

  const onStaticClick = (e: React.MouseEvent) => {
    const t = e.target as HTMLElement;
    // Tick a checkbox without opening the note for editing.
    if (t instanceof HTMLInputElement && t.type === "checkbox") {
      e.stopPropagation();
      const boxes = [...(body.current?.querySelectorAll('ul[data-type="taskList"] > li > label > input') ?? [])];
      const i = boxes.indexOf(t);
      if (i >= 0) void setTodoChecked(n.id, i, t.checked);
      return;
    }
    // A click on a checkbox's label also ticks the box (the browser re-sends it to the input): don't open the note.
    if (t.closest('ul[data-type="taskList"] > li > label')) return;
    if (t.closest("a")) return;
    setClickAt({ x: e.clientX, y: e.clientY });
    onActivate(n.id, { x: e.clientX, y: e.clientY });
  };

  return (
    <Sortable id={n.id}>
      {({ ref, style, dragProps, dragging }) => (
        <div ref={ref} className={`note-cell${dragging ? " dragging" : ""}`}
          style={{ ...style, gridColumn: `span ${w}`, gridRow: `span ${span}` }}
          {...(draggable && !active ? dragProps : {})}>
          <div ref={card} data-note={n.id} className={`note${active ? " active" : ""}${n.pinned ? " pinned" : ""}${preview ? " resizing" : ""}`}
            style={{ background: bg, color: fg, minHeight: h ?? undefined, "--page-fg": fg, colorScheme: fg === "#FFFFFF" ? "dark" : "light" } as React.CSSProperties}
            onContextMenu={(e) => { if (!active) { e.preventDefault(); openMenu(e, noteMenu(n), swatchHeader(n)); } }}>
            {n.pinned && <span className="note-pin" aria-label="Pinned">{Icon.pin(true)}</span>}
            <div className="note-tools">
              <button className="note-btn" aria-label="Note color" title="Color" onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => { e.stopPropagation(); openMenuAt(e.currentTarget, [{ label: "Any color…", onSelect: () => pickNoteColor(n) }], swatchHeader(n)); }}>
                <span className="note-dot" />
              </button>
              <button className="note-btn" aria-label={`More for ${noteName(n.id)}`} title="More" onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => { e.stopPropagation(); openMenuAt(e.currentTarget, noteMenu(n), swatchHeader(n)); }}>{Icon.more()}</button>
            </div>
            <div ref={body} className="note-content">
              {active
                ? <NoteEditor n={n} onEditor={onEditor} at={clickAt} />
                : <div className="page-body note-body note-static" onClick={onStaticClick} dangerouslySetInnerHTML={{ __html: html || "<p></p>" }} />}
            </div>
            {preview && <span className="note-size" aria-hidden="true">{w} column{w > 1 ? "s" : ""}{preview.h ? " · taller" : ""}</span>}
            <span className="note-edge r" aria-hidden="true" title="Drag to make wider or narrower" onPointerDown={(e) => startResize(e, "w")} />
            <span className="note-edge b" aria-hidden="true" title="Drag to make taller or shorter" onPointerDown={(e) => startResize(e, "h")} />
            <span className="note-grip" role="separator" aria-label="Drag to resize" title="Drag to resize" onPointerDown={(e) => startResize(e, "wh")}>
              <svg width="10" height="10" viewBox="0 0 10 10" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true"><path d="M9 3 3 9M9 6 6 9" /></svg>
            </span>
          </div>
        </div>
      )}
    </Sortable>
  );
}

/* ---------------- the board ---------------- */

export function BoardView({ page }: { page: ItemRow }) {
  const app = useApp();
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(900);
  const [active, setActive] = useState<{ id: string; at: { x: number; y: number } | null } | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [q, setQ] = useState("");
  const [onlyColor, setOnlyColor] = useState<string | null>(null);
  const [title, setTitle] = useState(page.title);
  useEffect(() => setTitle(page.title), [page.id, page.title]);
  useEffect(() => { setActive(null); setQ(""); setOnlyColor(null); }, [page.id]);
  // Opened from search: bring the note into view and flash it.
  useEffect(() => {
    const f = app.find;
    if (!f || getItem(f.target, app)?.parentId !== page.id) return;
    setFind(null);
    requestAnimationFrame(() => flash(document.querySelector(`[data-note="${f.target}"]`)));
  }, [app.find, page.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const minCol = width < 560 ? 140 : 210;
  const cols = Math.max(1, Math.floor((width + GAP) / (minCol + GAP)));
  const colW = (width - GAP * (cols - 1)) / cols;

  const sort = page.pageSort ?? "manual";
  const all = children(page.id, "note", app);
  const notes = useMemo(() => {
    let list = [...all];
    if (sort === "edited") list.sort((a, b) => editedAt(b.id, app) - editedAt(a.id, app));
    if (sort === "created") list.sort((a, b) => b.createdAt - a.createdAt);
    list.sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned));
    if (onlyColor) list = list.filter((n) => (n.color || NOTE_COLORS[0]).toUpperCase() === onlyColor);
    const f = q.trim().toLowerCase();
    if (f) list = list.filter((n) => JSON.stringify(pageDoc(n.id, app)).toLowerCase().includes(f));
    return list;
  }, [all, sort, onlyColor, q, app]);
  const colorsUsed = [...new Set(all.map((n) => (n.color || NOTE_COLORS[0]).toUpperCase()))];
  const manual = sort === "manual" && !q && !onlyColor;
  const SORTS = { manual: "My order", edited: "Last edited", created: "Date created" } as const;

  const add = async () => { const id = await newNote(page.id); setActive({ id, at: null }); };
  const saveTitle = (v: string) => { setTitle(v); void updateItem(page.id, { title: v }); };

  return (
    <>
      {editor ? <Toolbar editor={editor} /> : <div className="toolbar board-hint" aria-hidden="true">Click a note to edit it · drag a note to move it · drag its corner or edges to resize (or ••• → Size)</div>}
      <div className="page-scroll board-scroll" onMouseDown={(e) => { if (!(e.target as HTMLElement).closest(".note, .menu")) setActive(null); }}>
        <CoverBanner page={page} />
        <div className="board">
          <div className="board-head">
            <input className="board-title" value={title} placeholder="Untitled board" aria-label="Board title" onChange={(e) => saveTitle(e.target.value)} />
            <span className="board-meta"><BoardIcon /> Sticky board · {all.length} note{all.length === 1 ? "" : "s"}</span>
          </div>
          <div className="board-tools">
            <button className="btn primary sm-add" onClick={() => void add()}>{Icon.plus()} New sticky</button>
            {colorsUsed.length > 1 && (
              <span className="board-colors" role="group" aria-label="Show notes of one color">
                {colorsUsed.map((c) => (
                  <button key={c} className={onlyColor === c ? "on" : ""} style={{ background: c }} aria-pressed={onlyColor === c} aria-label={`Only ${c} notes`} title={onlyColor === c ? "Show all colors" : "Only this color"}
                    onClick={() => setOnlyColor(onlyColor === c ? null : c)} />
                ))}
              </span>
            )}
            <span className="sp" />
            <input type="search" className="view-filter board-search" placeholder="Search notes" aria-label="Search notes" value={q} onChange={(e) => setQ(e.target.value)} />
            <button className="btn sm" aria-label="Sort notes" onClick={(e) => openMenuAt(e.currentTarget, (Object.keys(SORTS) as (keyof typeof SORTS)[]).map((k) => ({ label: (k === sort ? "✓ " : "    ") + SORTS[k], onSelect: () => void updateItem(page.id, { pageSort: k }) })))}>↑↓ {SORTS[sort as keyof typeof SORTS] ?? "My order"}</button>
          </div>
          <div ref={wrap} className="board-grid" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
            <SortableList ids={notes.map((n) => n.id)} axis="grid" disabled={!manual}>
              {notes.map((n) => (
                <Note key={n.id} n={n} cols={cols} colW={colW} active={active?.id === n.id} draggable={manual}
                  onActivate={(id, at) => setActive({ id, at })} onEditor={setEditor} />
              ))}
            </SortableList>
          </div>
          {all.length === 0 && <p className="view-empty board-empty">No notes yet. Click <b>New sticky</b> to add one.</p>}
          {all.length > 0 && notes.length === 0 && <p className="view-empty">No notes match.</p>}
          {!manual && all.length > 1 && <p className="sort-note">To drag notes, choose “My order” and clear the search and color filter.</p>}
        </div>
      </div>
    </>
  );
}
