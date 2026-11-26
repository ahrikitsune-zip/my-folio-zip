// The table bar: floats above a table while the cursor is in it, with a ⋮ menu on the cursor's column.
import { useLayoutEffect, useReducer, useRef, useState, type ReactNode } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { confirmBox, openDialog, openMenuAt, showToast, type MenuItem } from "../overlays";
import { ColorPicker } from "../ColorPicker";
import { pickerPresets } from "../../lib/themes";
import {
  TABLE_STYLES, TOTALS, duplicateColumn, duplicateRow, duplicateTable, hasHeaderColumn, hasHeaderRow, moveColumn, moveColumnTo, moveRow, moveRowTo, selectColumn,
  setCellTag, setColumnWidths, setTableFilter, sortByColumn, tableAt, tableFilter, tagsOf, type TableStyle, type Tag, type TotalFn
} from "./tables";
import { insertDate } from "./insert";
import { ask } from "../overlays";

const S = ({ children }: { children: ReactNode }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
const P = (d: string) => <S><path d={d} /></S>;

export const sort = (e: Editor, dir: 1 | -1) => { const err = sortByColumn(e, dir); if (err) showToast(err); };
export const deleteTable = async (e: Editor) => {
  if (await confirmBox("Delete this table?", "The whole table and everything in it will be removed. You can undo with Ctrl+Z.")) e.chain().focus().deleteTable().run();
};

/** Pick a color for the selected cells (or a whole column). */
export function cellColor(e: Editor, column = false) {
  if (column) selectColumn(e);
  const cur = (e.getAttributes("tableCell").background || e.getAttributes("tableHeader").background) as string | undefined;
  let picked = cur || "#F7E3E7";
  openDialog(column ? "Column color" : "Cell color", (close) => (
    <div>
      <h3>{column ? "Column color" : "Cell color"}</h3>
      <ColorPicker value={picked} onChange={(h) => (picked = h)} />
      <div className="row end">
        <button className="btn" onClick={() => { close(); e.chain().focus().setCellAttribute("background", null).run(); }}>Remove</button>
        <button className="btn primary" onClick={() => { close(); e.chain().focus().setCellAttribute("background", picked).run(); }}>Apply</button>
      </div>
    </div>
  ));
}

export const align = (e: Editor, a: "left" | "center" | "right", column = false) => {
  if (column) selectColumn(e);
  e.chain().focus().setCellAttribute("align", a === "left" ? null : a).run();
};

const report = (err: string | null) => { if (err) showToast(err); };

/** What this column shows in the total row (turns the total row on). */
function setTotal(e: Editor, fn: TotalFn | "none") {
  const t = tableAt(e);
  if (!t) return;
  const totals = { ...(t.table.attrs.totals ?? {}), [t.col]: fn };
  e.view.dispatch(e.state.tr.setNodeMarkup(t.pos, undefined, { ...t.table.attrs, totals }));
}

export function rowMenu(e: Editor): MenuItem[] {
  const t = tableAt(e);
  const first = t && hasHeaderRow(t.table) ? 1 : 0;
  return [
    { label: "Insert row above", onSelect: () => e.chain().focus().addRowBefore().run() },
    { label: "Insert row below", onSelect: () => e.chain().focus().addRowAfter().run() },
    { label: "Move row up", separatorBefore: true, disabled: !t || t.row <= first, onSelect: () => report(moveRow(e, -1)) },
    { label: "Move row down", disabled: !t || t.row < first || t.row >= t.map.height - 1, onSelect: () => report(moveRow(e, 1)) },
    { label: "Duplicate row", onSelect: () => report(duplicateRow(e)) },
    { label: "Text at the top", separatorBefore: true, onSelect: () => e.chain().focus().setCellAttribute("valign", null).run() },
    { label: "Text in the middle", onSelect: () => e.chain().focus().setCellAttribute("valign", "middle").run() },
    { label: "Text at the bottom", onSelect: () => e.chain().focus().setCellAttribute("valign", "bottom").run() },
    { label: "Delete row", danger: true, separatorBefore: true, onSelect: () => e.chain().focus().deleteRow().run() }
  ];
}

/** Things to put in a cell: a status tag, a checkbox, a date. */
export function cellMenu(e: Editor): MenuItem[] {
  const t = tableAt(e);
  const tags = t ? tagsOf(t.table) : [];
  return [
    { label: "Status tag", onSelect: () => {}, sub: [
      ...tags.map((g) => ({ label: g.label, onSelect: () => setCellTag(e, g) })),
      { label: "Clear the cell", separatorBefore: true, onSelect: () => setCellTag(e, null) },
      { label: "Edit status tags…", onSelect: () => editTags(e) }
    ] },
    { label: "Checkbox", onSelect: () => e.chain().focus().toggleTaskList().run() },
    { label: "Date…", onSelect: () => insertDate(e) }
  ];
}

/** Edit this table's status tags: names and colors. */
function TagEditor({ editor, close }: { editor: Editor; close: () => void }) {
  const t = tableAt(editor);
  const [tags, setTags] = useState<Tag[]>(t ? tagsOf(t.table) : []);
  const colors = pickerPresets();
  const save = () => {
    const now = tableAt(editor);
    if (now) editor.view.dispatch(editor.state.tr.setNodeMarkup(now.pos, undefined, { ...now.table.attrs, tags: tags.filter((g) => g.label.trim()) }));
    close();
  };
  return (
    <div className="tag-editor">
      <h3>Status tags</h3>
      <p className="muted small">The tags you can put in this table's cells. Tags already in cells keep their look.</p>
      {tags.map((g, i) => (
        <div key={i} className="tag-row">
          <span className="tag" style={{ background: g.color }}>{g.label || "Tag"}</span>
          <input value={g.label} aria-label={`Tag ${i + 1} name`} onChange={(ev) => setTags(tags.map((x, j) => (j === i ? { ...x, label: ev.target.value } : x)))} />
          <div className="tag-colors">
            {[...new Set(["#E3E6EA", "#DCE7FA", "#FBEFC4", "#DCEAD5", "#F7DCE2", "#E6DEF3", "#FBE2D3", ...colors])].slice(0, 10).map((c) => (
              <button key={c} aria-label={`Color ${c}`} className={g.color === c ? "on" : ""} style={{ background: c }} onClick={() => setTags(tags.map((x, j) => (j === i ? { ...x, color: c } : x)))} />
            ))}
          </div>
          <button className="ibtn" aria-label={`Remove ${g.label}`} onClick={() => setTags(tags.filter((_, j) => j !== i))}>×</button>
        </div>
      ))}
      <button className="btn wide ghost" onClick={() => setTags([...tags, { label: "", color: "#E6DEF3" }])}>+ Add a tag</button>
      <div className="row end"><button className="btn" onClick={close}>Cancel</button><button className="btn primary" onClick={save}>Save</button></div>
    </div>
  );
}
export const editTags = (e: Editor) => openDialog("Status tags", (close) => <TagEditor editor={e} close={close} />);

export async function filterRows(e: Editor) {
  const cur = tableFilter(e);
  const r = await ask("Show only rows containing", cur?.q ?? "", "Filter");
  if (r) setTableFilter(e, r.text);
  e.commands.focus();
}

function columnMenu(e: Editor): MenuItem[] {
  const t = tableAt(e);
  const totals = (t?.table.attrs.totals ?? {}) as Record<string, string>;
  const cur = t ? totals[t.col] ?? "none" : "none";
  return [
    { label: "Insert column left", onSelect: () => e.chain().focus().addColumnBefore().run() },
    { label: "Insert column right", onSelect: () => e.chain().focus().addColumnAfter().run() },
    { label: "Move column left", separatorBefore: true, disabled: !t || t.col === 0, onSelect: () => report(moveColumn(e, -1)) },
    { label: "Move column right", disabled: !t || t.col >= t.map.width - 1, onSelect: () => report(moveColumn(e, 1)) },
    { label: "Duplicate column", onSelect: () => report(duplicateColumn(e)) },
    { label: "Total for this column", onSelect: () => {}, sub: [...TOTALS, { id: "none" as const, label: "Nothing" }].map((o) => ({ label: (cur === o.id ? "✓ " : "    ") + o.label, onSelect: () => setTotal(e, o.id) })) },
    { label: "Sort A to Z (1 to 9)", separatorBefore: true, onSelect: () => sort(e, 1) },
    { label: "Sort Z to A (9 to 1)", onSelect: () => sort(e, -1) },
    { label: "Align column left", separatorBefore: true, onSelect: () => align(e, "left", true) },
    { label: "Align column center", onSelect: () => align(e, "center", true) },
    { label: "Align column right", onSelect: () => align(e, "right", true) },
    { label: "Column color…", onSelect: () => cellColor(e, true) },
    { label: "Delete column", danger: true, separatorBefore: true, onSelect: () => e.chain().focus().deleteColumn().run() }
  ];
}

/** Table style, color and options. Changes show straight away. */
function StyleDialog({ editor, close }: { editor: Editor; close: () => void }) {
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const t = tableAt(editor);
  if (!t) return <div><p>Put the cursor in a table first.</p><div className="row end"><button className="btn" onClick={close}>Close</button></div></div>;
  const a = t.table.attrs as { tstyle: TableStyle | null; tcolor: string | null; fit: boolean };
  const set = (attrs: Record<string, unknown>) => { editor.chain().updateAttributes("table", attrs).run(); rerender(); };
  const toggle = (cmd: "toggleHeaderRow" | "toggleHeaderColumn") => { editor.chain()[cmd]().run(); rerender(); };
  const style = a.tstyle || "lines";
  const colors = [...new Set(pickerPresets())];
  return (
    <div className="tstyle">
      <h3>Table style</h3>
      <div className="tstyle-cards">
        {TABLE_STYLES.map((s) => (
          <button key={s.id} className={`tstyle-card${s.id === style ? " on" : ""}`} aria-pressed={s.id === style} onClick={() => set({ tstyle: s.id })}>
            <span className={`tstyle-mini s-${s.id}`} style={a.tcolor ? ({ "--tc": a.tcolor } as React.CSSProperties) : undefined}>{Array.from({ length: 9 }, (_, i) => <i key={i} />)}</span>
            {s.label}
          </button>
        ))}
      </div>
      <h4>Table color</h4>
      <div className="swatches">
        <button className={`swatch-auto${!a.tcolor ? " on" : ""}`} aria-label="Theme color" title="Follows the theme" onClick={() => set({ tcolor: null })}>Auto</button>
        {colors.map((c) => <button key={c} aria-label={`Use ${c}`} className={a.tcolor?.toUpperCase() === c ? "on" : ""} style={{ background: c }} onClick={() => set({ tcolor: c })} />)}
        <button className="swatch-more" aria-label="Pick any color" title="Pick any color" onClick={() => {
          let picked = a.tcolor || colors[0];
          close();
          openDialog("Table color", (c2) => (
            <div>
              <h3>Table color</h3>
              <ColorPicker value={picked} onChange={(h) => (picked = h)} />
              <div className="row end"><button className="btn" onClick={c2}>Cancel</button><button className="btn primary" onClick={() => { c2(); editor.chain().focus().updateAttributes("table", { tcolor: picked }).run(); }}>Apply</button></div>
            </div>
          ));
        }}>+</button>
      </div>
      <h4>Options</h4>
      <label className="chk"><input type="checkbox" checked={hasHeaderRow(t.table)} onChange={() => toggle("toggleHeaderRow")} /> Header row</label>
      <label className="chk"><input type="checkbox" checked={hasHeaderColumn(t.table)} onChange={() => toggle("toggleHeaderColumn")} /> Header column (first column bold)</label>
      <label className="chk"><input type="checkbox" checked={a.fit !== false} onChange={() => set({ fit: a.fit === false })} /> Fit table to page width</label>
      <label className="chk"><input type="checkbox" checked={!!t.table.attrs.sticky} onChange={() => set({ sticky: !t.table.attrs.sticky })} /> Keep the header row in view while scrolling</label>
      <label className="chk"><input type="checkbox" checked={!!t.table.attrs.numbers} onChange={() => set({ numbers: !t.table.attrs.numbers })} /> Row and column numbers (1, 2, 3 · A, B, C)</label>
      <label className="chk"><input type="checkbox" checked={!!t.table.attrs.totals} onChange={() => set({ totals: t.table.attrs.totals ? null : { [t.map.width - 1]: "sum" } })} /> Total row at the bottom</label>
      <div className="lbl-sm">Columns</div>
      <div className="row wrap-gap">
        <button className="btn sm" onClick={() => { setColumnWidths(editor, "equal"); rerender(); }}>Make columns equal</button>
        <button className="btn sm" onClick={() => { setColumnWidths(editor, "fit"); rerender(); }}>Fit columns to text</button>
        <button className="btn sm" onClick={() => { close(); editTags(editor); }}>Edit status tags…</button>
        <button className="btn sm" onClick={() => { close(); duplicateTable(editor); }}>Duplicate table</button>
      </div>
      <div className="row end"><button className="btn primary" onClick={() => { close(); editor.commands.focus(); }}>Done</button></div>
    </div>
  );
}
export const openTableStyle = (e: Editor) => openDialog("Table style and options", (close) => <StyleDialog editor={e} close={close} />);

interface Btn { label: string; icon: ReactNode; run: (e: Editor, a: HTMLElement) => void; sep?: boolean; danger?: boolean }
const BAR: Btn[] = [
  { label: "Add row below", icon: P("M3 4h18v10H3zM12 17v4M10 19h4"), run: (e) => e.chain().focus().addRowAfter().run() },
  { label: "Add column right", icon: P("M3 3h10v18H3zM17 12h4M19 10v4"), run: (e) => e.chain().focus().addColumnAfter().run() },
  { label: "Delete row", icon: P("M3 4h18v10H3zM9 19h6"), run: (e) => e.chain().focus().deleteRow().run(), sep: true },
  { label: "Delete column", icon: P("M3 3h10v18H3zM17 12h4"), run: (e) => e.chain().focus().deleteColumn().run() },
  { label: "Merge or split cells", icon: P("M3 5h18v14H3zM12 5v4M12 15v4M8 12h8"), run: (e) => e.chain().focus().mergeOrSplit().run(), sep: true },
  { label: "Cell color", icon: <S><path d="M4 20h16" className="swatch-bar" strokeWidth={3} /><path d="m7 15 5-11 5 11M9 11h6" /></S>, run: (e) => cellColor(e), sep: true },
  { label: "Align left", icon: P("M4 6h16M4 12h10M4 18h16"), run: (e) => align(e, "left") },
  { label: "Align center", icon: P("M4 6h16M7 12h10M4 18h16"), run: (e) => align(e, "center") },
  { label: "Align right", icon: P("M4 6h16M10 12h10M4 18h16"), run: (e) => align(e, "right") },
  { label: "Sort by this column", icon: P("M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4"), sep: true,
    run: (e, a) => openMenuAt(a, [{ label: "Sort A to Z (1 to 9)", onSelect: () => sort(e, 1) }, { label: "Sort Z to A (9 to 1)", onSelect: () => sort(e, -1) }]) },
  { label: "Table style and options", icon: P("M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12"), run: (e) => openTableStyle(e), sep: true },
  { label: "Filter rows", icon: P("M3 5h18l-7 8v6l-4-2v-4z"), run: (e) => void filterRows(e), sep: true },
  { label: "Put in this cell", icon: P("M12 5v14M5 12h14"), run: (e, a) => openMenuAt(a, cellMenu(e)) },
  { label: "Delete table", icon: P("M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"), run: (e) => void deleteTable(e), danger: true }
];

export function TableBar({ editor }: { editor: Editor }) {
  const at = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const t = e.isFocused || document.activeElement?.closest?.(".table-bar") ? tableAt(e) : null;
      const f = t ? tableFilter(e) : null;
      return t ? { pos: t.pos, col: t.col, row: t.row, table: t.table, filter: f ? `${f.q}|${f.shown}|${f.total}` : "", cellBg: (e.getAttributes("tableCell").background || e.getAttributes("tableHeader").background) as string | undefined } : null;
    },
    equalityFn: (a, b) => (!a && !b) || (!!a && !!b && a.pos === b.pos && a.col === b.col && a.row === b.row && a.table === b.table && a.cellBg === b.cellBg && a.filter === b.filter)
  });
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ top: number; left: number; width: number; colTop: number; colLeft: number; rowTop: number; bottom: number } | null>(null);

  const barRef = useRef<HTMLDivElement>(null);
  const [barH, setBarH] = useState(38);

  useLayoutEffect(() => {
    if (!at) { setBox(null); return; }
    const wrap = editor.view.nodeDOM(at.pos) as HTMLElement | null;
    // Tables always keep room above them for this bar (see styles), so nothing moves when you click in or out.
    const place = () => {
      const host = ref.current?.offsetParent as HTMLElement | null;
      if (!host || !wrap) return;
      const t = tableAt(editor);
      const h = host.getBoundingClientRect(), w = wrap.getBoundingClientRect();
      let colTop = w.top - h.top, colLeft = w.left - h.left + 20, rowTop = w.top - h.top + 20;
      if (t) {
        const cell = editor.view.nodeDOM(t.pos + 1 + t.map.positionAt(0, t.col, t.table)) as HTMLElement | null;
        if (cell) {
          const c = cell.getBoundingClientRect();
          colTop = c.top - h.top;
          colLeft = (Math.max(c.left, w.left) + Math.min(c.right, w.right)) / 2 - h.left;
          if (t.table.attrs.numbers) colLeft += 22; // keep the column letter visible
        }
        const here = editor.view.nodeDOM(t.pos + 1 + t.map.positionAt(t.row, t.col, t.table)) as HTMLElement | null;
        const row = here?.closest("tr");
        if (row) { const r = row.getBoundingClientRect(); rowTop = r.top + r.height / 2 - h.top; }
      }
      setBox({ top: w.top - h.top, left: w.left - h.left, width: w.width, colTop, colLeft, rowTop, bottom: w.bottom - h.top });
    };
    place();
    wrap?.addEventListener("scroll", place);
    addEventListener("resize", place);
    return () => { wrap?.removeEventListener("scroll", place); removeEventListener("resize", place); };
  }, [at, editor, barH]);

  // The bar can wrap onto two rows on a phone; keep the room above the table matching its height.
  useLayoutEffect(() => {
    const el = barRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBarH(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, [box !== null]); // eslint-disable-line react-hooks/exhaustive-deps

  // Drag a row or column handle to move it; a plain click still opens its menu.
  const [drop, setDrop] = useState<{ top: number; left: number; width: number; height: number } | null>(null);
  const dragged = useRef(false);
  const startDrag = (kind: "row" | "col") => (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const t0 = tableAt(editor);
    const wrap = t0 && (editor.view.nodeDOM(t0.pos) as HTMLElement | null);
    const table = wrap?.querySelector("table");
    const host = ref.current?.offsetParent as HTMLElement | null;
    if (!t0 || !table || !host) return;
    const sx = e.clientX, sy = e.clientY;
    let moving = false, target = kind === "row" ? t0.row : t0.col;
    const first = kind === "row" && hasHeaderRow(t0.table) ? 1 : 0;
    const rows = Array.from(table.tBodies[0]?.rows ?? []);
    const move = (ev: PointerEvent) => {
      if (!moving && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
      moving = true;
      ev.preventDefault();
      const h = host.getBoundingClientRect(), tb = table.getBoundingClientRect();
      if (kind === "row") {
        let best = target, bestD = Infinity;
        rows.forEach((r, i) => {
          const b = r.getBoundingClientRect();
          if (i < first || !b.height) return;
          const d = ev.clientY < b.top ? b.top - ev.clientY : ev.clientY > b.bottom ? ev.clientY - b.bottom : 0;
          if (d < bestD) { bestD = d; best = i; }
        });
        target = best;
        const b = rows[best].getBoundingClientRect();
        setDrop({ top: b.top - h.top, left: tb.left - h.left, width: tb.width, height: b.height });
      } else {
        const cells = Array.from(rows[0]?.cells ?? []);
        let best = target, bestD = Infinity;
        cells.forEach((c, i) => {
          const b = c.getBoundingClientRect();
          const d = ev.clientX < b.left ? b.left - ev.clientX : ev.clientX > b.right ? ev.clientX - b.right : 0;
          if (d < bestD) { bestD = d; best = i; }
        });
        target = best;
        const b = cells[best]?.getBoundingClientRect();
        if (b) setDrop({ top: tb.top - h.top, left: b.left - h.left, width: b.width, height: tb.height });
      }
    };
    const up = () => {
      removeEventListener("pointermove", move); removeEventListener("pointerup", up); removeEventListener("pointercancel", up);
      setDrop(null);
      if (!moving) return;
      dragged.current = true;
      setTimeout(() => (dragged.current = false), 0);
      report(kind === "row" ? moveRowTo(editor, target) : moveColumnTo(editor, target));
    };
    addEventListener("pointermove", move); addEventListener("pointerup", up); addEventListener("pointercancel", up);
  };

  if (!at) return <div ref={ref} hidden />;
  const keep = (e: React.MouseEvent) => { if ((e.target as HTMLElement).closest("button")) e.preventDefault(); };
  return (
    <div ref={ref}>
      {box && (
        <>
          <div ref={barRef} className="table-bar" role="toolbar" aria-label="Table" onMouseDown={keep}
            style={{ top: box.top, left: box.left, maxWidth: box.width }}>
            {BAR.map((b) => (
              <span key={b.label} className="tb-item">
                {b.sep && <span className="tb-sep" aria-hidden="true" />}
                <button type="button" className={`tb-btn${b.danger ? " danger" : ""}`} aria-label={b.label} title={b.label}
                  style={b.label === "Cell color" && at.cellBg ? ({ "--swatch": at.cellBg } as React.CSSProperties) : undefined}
                  onClick={(e) => b.run(editor, e.currentTarget)}>{b.icon}</button>
              </span>
            ))}
          </div>
          <button type="button" className="col-menu-btn" aria-label="Column options" title="Column options — drag to move the column" onMouseDown={keep} onPointerDown={startDrag("col")}
            style={{ top: box.colTop - 9, left: box.colLeft - 14 }}
            onClick={(e) => { if (!dragged.current) openMenuAt(e.currentTarget, columnMenu(editor)); }}>
            <S><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></S>
          </button>
          <button type="button" className="row-menu-btn" aria-label="Row options" title="Row options — drag to move the row" onMouseDown={keep} onPointerDown={startDrag("row")}
            style={{ top: box.rowTop - 14, left: box.left - 22 }}
            onClick={(e) => { if (!dragged.current) openMenuAt(e.currentTarget, rowMenu(editor)); }}>
            <S><circle cx="12" cy="5" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="12" cy="19" r="1" /></S>
          </button>
          {drop && <div className="t-drop" aria-hidden="true" style={drop} />}
        </>
      )}
    </div>
  );
}
