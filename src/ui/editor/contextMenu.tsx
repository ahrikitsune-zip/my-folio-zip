// Right-click menu inside the page: a quick formatting bar on top, then clipboard, format, links,
// collapsible sections, insert, table options and block moves. Shift + right-click gives the
// browser's own menu (with spelling fixes). Touch screens keep their own long-press menu.
import type { Editor } from "@tiptap/react";
import { TextSelection } from "@tiptap/pm/state";
import { CellSelection } from "@tiptap/pm/tables";
import { ask, openMenu, showToast, type MenuItem } from "../overlays";
import { applyColor, pickColor } from "./Toolbar";
import { align, cellColor, cellMenu, deleteTable, filterRows, openTableStyle, rowMenu, sort } from "./TableBar";
import { duplicateColumn, duplicateTable, moveColumn } from "./tables";
import { tableAt } from "./tables";
import { pickImages } from "./image";
import { insertTileRow } from "./tileRow";
import { pickDate } from "./dates";

const MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const k = (s: string) => (MAC ? s.replace(/Ctrl\+/g, "⌘").replace(/Shift\+/g, "⇧").replace(/Alt\+/g, "⌥") : s);

/** Readable text colors and soft highlights for one-click use. */
const TEXT = ["#B4637A", "#286983", "#907AA9", "#C27C0E", "#3E8E7E", "#8A8F98"];
const MARK = ["#F7E3A1", "#F7C8D3", "#CDE7D8", "#D6E6F5", "#E6DAF2"];

/** The top-level block holding the cursor. */
function block(editor: Editor) {
  const { doc, selection } = editor.state;
  const $f = selection.$from;
  if ($f.depth < 1) return null;
  const index = $f.index(0);
  const start = $f.before(1);
  const node = doc.child(index);
  return { index, start, end: start + node.nodeSize, node };
}

function moveBlock(editor: Editor, dir: -1 | 1) {
  const b = block(editor);
  if (!b) return;
  const { doc, selection } = editor.state;
  const other = dir < 0 ? (b.index > 0 ? doc.child(b.index - 1) : null) : (b.index < doc.childCount - 1 ? doc.child(b.index + 1) : null);
  if (!other) return;
  const offset = selection.from - b.start;
  const tr = editor.state.tr.delete(b.start, b.end);
  const at = dir < 0 ? b.start - other.nodeSize : b.start + other.nodeSize;
  tr.insert(at, b.node);
  tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(at + offset, tr.doc.content.size))));
  editor.view.dispatch(tr.scrollIntoView());
  editor.commands.focus();
}

function deleteBlock(editor: Editor) {
  const b = block(editor);
  if (!b) return;
  if (editor.state.doc.childCount === 1) editor.chain().focus().clearContent().run();
  else editor.chain().focus().deleteRange({ from: b.start, to: b.end }).run();
  showToast("Block deleted", { label: "Undo", run: () => editor.chain().focus().undo().run() });
}

async function copyCut(editor: Editor, cut: boolean) {
  editor.view.focus();
  if (!document.execCommand(cut ? "cut" : "copy")) showToast(`Press ${k(cut ? "Ctrl+X" : "Ctrl+C")} to ${cut ? "cut" : "copy"}`);
}

async function paste(editor: Editor, plain: boolean) {
  editor.view.focus();
  try {
    if (!plain && navigator.clipboard.read) {
      const items = await navigator.clipboard.read();
      for (const it of items) {
        if (it.types.includes("text/html")) { editor.view.pasteHTML(await (await it.getType("text/html")).text()); return; }
      }
    }
    const text = await navigator.clipboard.readText();
    if (text) editor.view.pasteText(text);
  } catch {
    showToast(`The browser blocked pasting from the menu. Press ${k(plain ? "Ctrl+Shift+V" : "Ctrl+V")} instead.`);
  }
}

export async function editLink(editor: Editor) {
  const cur = editor.getAttributes("link").href as string | undefined;
  const r = await ask(cur ? "Edit link" : "Add a link", cur ?? "https://", "Save");
  if (!r) return;
  const href = r.text.trim();
  const c = editor.chain().focus().extendMarkRange("link");
  if (!href) { c.unsetLink().run(); return; }
  const url = /^[a-z]+:/i.test(href) ? href : `https://${href}`;
  if (editor.state.selection.empty && !cur) c.insertContent({ type: "text", text: href, marks: [{ type: "link", attrs: { href: url } }] }).run();
  else c.setLink({ href: url }).run();
}

function items(editor: Editor): MenuItem[] {
  const e = editor;
  const c = () => e.chain().focus();
  const empty = e.state.selection.empty;
  const inLink = e.isActive("link");
  const inTable = !!tableAt(e);
  const b = block(e);
  const last = e.state.doc.childCount - 1;

  const format: MenuItem[] = [
    { label: "Bold", hint: k("Ctrl+B"), onSelect: () => c().toggleBold().run() },
    { label: "Italic", hint: k("Ctrl+I"), onSelect: () => c().toggleItalic().run() },
    { label: "Underline", hint: k("Ctrl+U"), onSelect: () => c().toggleUnderline().run() },
    { label: "Strikethrough", hint: k("Ctrl+Shift+S"), onSelect: () => c().toggleStrike().run() },
    { label: "Inline code", hint: k("Ctrl+E"), onSelect: () => c().toggleCode().run() },
    { label: "Text color…", separatorBefore: true, onSelect: () => pickColor(e, "color") },
    { label: "Highlight…", hint: k("Ctrl+Shift+H"), onSelect: () => pickColor(e, "highlight") },
    { label: "Clear formatting", separatorBefore: true, onSelect: () => c().unsetAllMarks().run() },
    { label: "Normal text", separatorBefore: true, hint: k("Ctrl+Alt+0"), onSelect: () => c().setParagraph().run() },
    { label: "Big heading", hint: k("Ctrl+Alt+1"), onSelect: () => c().toggleHeading({ level: 1 }).run() },
    { label: "Medium heading", hint: k("Ctrl+Alt+2"), onSelect: () => c().toggleHeading({ level: 2 }).run() },
    { label: "Small heading", hint: k("Ctrl+Alt+3"), onSelect: () => c().toggleHeading({ level: 3 }).run() },
    { label: "Bulleted list", separatorBefore: true, hint: k("Ctrl+Shift+8"), onSelect: () => c().toggleBulletList().run() },
    { label: "Numbered list", hint: k("Ctrl+Shift+7"), onSelect: () => c().toggleOrderedList().run() },
    { label: "Checklist", hint: k("Ctrl+Shift+9"), onSelect: () => c().toggleTaskList().run() },
    { label: "Quote", hint: k("Ctrl+Shift+B"), onSelect: () => c().toggleBlockquote().run() },
    { label: "Code block", hint: k("Ctrl+Alt+C"), onSelect: () => c().toggleCodeBlock().run() }
  ];

  const collapsible: MenuItem[] = [
    { label: "Toggle block", onSelect: () => c().setDetails().updateAttributes("details", { open: true }).run() },
    { label: "Collapse all headings", separatorBefore: true, onSelect: () => c().setAllFolded(true).run() },
    { label: "Expand all headings", onSelect: () => c().setAllFolded(false).run() }
  ];

  const insert: MenuItem[] = [
    { label: "Picture…", onSelect: () => pickImages(e) },
    { label: "Table", disabled: inTable, onSelect: () => c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
    { label: "Toggle block", onSelect: () => c().setDetails().updateAttributes("details", { open: true }).run() },
    { label: "Row of tiles", disabled: e.isActive("tileRow"), onSelect: () => insertTileRow(e) },
    { label: "Date…", onSelect: () => pickDate(e) },
    { label: "Checklist", onSelect: () => c().toggleTaskList().run() },
    { label: "Divider line", onSelect: () => c().setHorizontalRule().run() },
    { label: "Code block", onSelect: () => c().toggleCodeBlock().run() }
  ];

  const table: MenuItem[] = [
    { label: "Add row above", onSelect: () => c().addRowBefore().run() },
    { label: "Add row below", onSelect: () => c().addRowAfter().run() },
    { label: "Add column left", onSelect: () => c().addColumnBefore().run() },
    { label: "Add column right", onSelect: () => c().addColumnAfter().run() },
    { label: "Merge or split cells", separatorBefore: true, onSelect: () => c().mergeOrSplit().run() },
    { label: "Cell color…", onSelect: () => cellColor(e) },
    { label: "Align left", onSelect: () => align(e, "left") },
    { label: "Align center", onSelect: () => align(e, "center") },
    { label: "Align right", onSelect: () => align(e, "right") },
    { label: "Sort A to Z (1 to 9)", separatorBefore: true, onSelect: () => sort(e, 1) },
    { label: "Sort Z to A (9 to 1)", onSelect: () => sort(e, -1) },
    { label: "Row", separatorBefore: true, onSelect: () => {}, sub: rowMenu(e) },
    { label: "Column", onSelect: () => {}, sub: [
      { label: "Move column left", onSelect: () => { const r = moveColumn(e, -1); if (r) showToast(r); } },
      { label: "Move column right", onSelect: () => { const r = moveColumn(e, 1); if (r) showToast(r); } },
      { label: "Duplicate column", onSelect: () => { const r = duplicateColumn(e); if (r) showToast(r); } }
    ] },
    { label: "Put in this cell", onSelect: () => {}, sub: cellMenu(e) },
    { label: "Filter rows…", onSelect: () => void filterRows(e) },
    { label: "Duplicate table", onSelect: () => duplicateTable(e) },
    { label: "Table style and options…", separatorBefore: true, onSelect: () => openTableStyle(e) },
    { label: "Delete row", separatorBefore: true, danger: true, onSelect: () => c().deleteRow().run() },
    { label: "Delete column", danger: true, onSelect: () => c().deleteColumn().run() },
    { label: "Delete table…", danger: true, onSelect: () => void deleteTable(e) }
  ];

  return [
    { label: "Cut", hint: k("Ctrl+X"), disabled: empty, onSelect: () => void copyCut(e, true) },
    { label: "Copy", hint: k("Ctrl+C"), disabled: empty, onSelect: () => void copyCut(e, false) },
    { label: "Paste", hint: k("Ctrl+V"), onSelect: () => void paste(e, false) },
    { label: "Paste as plain text", hint: k("Ctrl+Shift+V"), onSelect: () => void paste(e, true) },
    { label: "Select all", hint: k("Ctrl+A"), separatorBefore: true, onSelect: () => c().selectAll().run() },
    { label: "Format", sub: format, onSelect: () => {} },
    ...(inLink
      ? [
          { label: "Open link", separatorBefore: true, onSelect: () => window.open(e.getAttributes("link").href, "_blank", "noopener") },
          { label: "Edit link…", onSelect: () => void editLink(e) },
          { label: "Remove link", onSelect: () => c().extendMarkRange("link").unsetLink().run() }
        ]
      : [{ label: "Add a link…", separatorBefore: true, onSelect: () => void editLink(e) }]),
    { label: "Collapsible section", sub: collapsible, onSelect: () => {} },
    { label: "Insert", sub: insert, onSelect: () => {} },
    ...(inTable ? [{ label: "Table", sub: table, onSelect: () => {} }] : []),
    { label: "Move block up", separatorBefore: true, disabled: !b || b.index === 0, onSelect: () => moveBlock(e, -1) },
    { label: "Move block down", disabled: !b || b.index === last, onSelect: () => moveBlock(e, 1) },
    { label: "Delete block", danger: true, disabled: !b, onSelect: () => deleteBlock(e) },
    { label: "Shift + right-click for the browser menu and spelling fixes", note: true, separatorBefore: true, onSelect: () => {} }
  ];
}

/** The quick bar at the top of the menu: B I U S, one-click colors and highlights. */
function QuickBar({ editor, close }: { editor: Editor; close: () => void }) {
  const run = (f: () => void) => () => { close(); f(); };
  const c = () => editor.chain().focus();
  const on = (m: string) => (editor.isActive(m) ? " on" : "");
  const keep = (ev: React.MouseEvent) => ev.preventDefault();
  return (
    <div className="quick-bar" onMouseDown={keep}>
      <div className="qb-row">
        <button className={`qb b${on("bold")}`} aria-label="Bold" title={`Bold (${k("Ctrl+B")})`} onClick={run(() => c().toggleBold().run())}>B</button>
        <button className={`qb i${on("italic")}`} aria-label="Italic" title={`Italic (${k("Ctrl+I")})`} onClick={run(() => c().toggleItalic().run())}>I</button>
        <button className={`qb u${on("underline")}`} aria-label="Underline" title={`Underline (${k("Ctrl+U")})`} onClick={run(() => c().toggleUnderline().run())}>U</button>
        <button className={`qb s${on("strike")}`} aria-label="Strikethrough" title="Strikethrough" onClick={run(() => c().toggleStrike().run())}>S</button>
        <span className="sp" />
        <button className="qb clear" aria-label="Clear formatting" title="Clear formatting" onClick={run(() => c().unsetAllMarks().run())}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true"><path d="M6 4h12M12 4l-3 16M4 20l16-16" /></svg>
        </button>
      </div>
      <div className="qb-row">
        <span className="qb-lbl" aria-hidden="true">A</span>
        {TEXT.map((h) => <button key={h} className="qb-sw text" style={{ background: h }} aria-label={`Text color ${h}`} title="Text color" onClick={run(() => applyColor(editor, "color", h))}>A</button>)}
        <button className="qb-sw none" aria-label="Remove text color" title="Remove text color" onClick={run(() => applyColor(editor, "color", null))}>⌀</button>
        <button className="qb-sw more" aria-label="More text colors" title="More colors…" onClick={run(() => pickColor(editor, "color"))}>+</button>
      </div>
      <div className="qb-row">
        <span className="qb-lbl hl" aria-hidden="true">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="m9 15 6-6 3 3-6 6H9z" /><path d="M4 20h10" /></svg>
        </span>
        {MARK.map((h) => <button key={h} className="qb-sw mark" style={{ background: h }} aria-label={`Highlight ${h}`} title="Highlight" onClick={run(() => applyColor(editor, "highlight", h))} />)}
        <button className="qb-sw none" aria-label="Remove highlight" title="Remove highlight" onClick={run(() => applyColor(editor, "highlight", null))}>⌀</button>
        <button className="qb-sw more" aria-label="More highlight colors" title="More colors…" onClick={run(() => pickColor(editor, "highlight"))}>+</button>
      </div>
    </div>
  );
}

/** Hook this to the editor's contextmenu event. */
export function onEditorContextMenu(editor: Editor, ev: MouseEvent) {
  if (ev.shiftKey) return; // the browser's own menu
  const touch = (ev as PointerEvent).pointerType === "touch" || matchMedia("(hover: none)").matches;
  if (touch) return; // phones and tablets keep their long-press menu
  ev.preventDefault();
  // Right-click outside the selection moves the cursor there (like Word); inside keeps the selection.
  const hit = editor.view.posAtCoords({ left: ev.clientX, top: ev.clientY });
  const { from, to } = editor.state.selection;
  const isCells = editor.state.selection instanceof CellSelection;
  if (hit && !isCells && (hit.pos < from || hit.pos > to || from === to)) editor.commands.setTextSelection(hit.pos);
  editor.view.focus();
  openMenu(ev, items(editor), (close) => <QuickBar editor={editor} close={close} />);
}
