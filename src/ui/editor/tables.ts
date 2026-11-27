// Tables with My Folio's extras: a table style and color, fit-to-width, and per-cell color and alignment.
// Plus sorting rows by a column.
import { Table, TableCell, TableHeader, TableRow, TableView } from "@tiptap/extension-table";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Fragment } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { Extension, Mark, mergeAttributes } from "@tiptap/core";
import { openMenuAt } from "../overlays";
import { TableMap } from "@tiptap/pm/tables";
import type { Editor } from "@tiptap/react";
import { BLACK, WHITE, contrast, hexToRgb } from "../../lib/color";

export type TableStyle = "lines" | "striped" | "soft" | "plain";
export const TABLE_STYLES: { id: TableStyle; label: string }[] = [
  { id: "lines", label: "Lines" },
  { id: "striped", label: "Striped rows" },
  { id: "soft", label: "Soft colored" },
  { id: "plain", label: "No lines" }
];

/** Dark or white text, whichever reads better on this color. */
export const textOn = (hex: string) => {
  const c = hexToRgb(hex);
  if (!c) return "inherit";
  return contrast(c, WHITE) >= contrast(c, BLACK) * 0.9 ? "#FFFFFF" : "#1F2430";
};

export type TotalFn = "sum" | "avg" | "count" | "min" | "max";
export const TOTALS: { id: TotalFn; label: string }[] = [
  { id: "sum", label: "Sum" }, { id: "avg", label: "Average" }, { id: "count", label: "Count" }, { id: "min", label: "Smallest" }, { id: "max", label: "Largest" }
];
export interface Tag { label: string; color: string }
export const DEFAULT_TAGS: Tag[] = [
  { label: "Not started", color: "#E3E6EA" }, { label: "In progress", color: "#DCE7FA" }, { label: "Waiting", color: "#FBEFC4" },
  { label: "Done", color: "#DCEAD5" }, { label: "Important", color: "#F7DCE2" }
];

/** A number in a cell ("1,234", "$5", "12%") or NaN. */
export const cellNumber = (s: string) => { const t = s.replace(/[\s,$€£%]/g, ""); return /^-?\d+(\.\d+)?$/.test(t) ? parseFloat(t) : NaN; };
const letters = (i: number) => { let s = ""; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };

/** The total of one column, written for the total row. */
export function totalOf(table: PMNode, col: number, fn: TotalFn) {
  const head = hasHeaderRow(table);
  const vals: string[] = [];
  table.forEach((row, _o, i) => { if (head && i === 0) return; if (col < row.childCount) vals.push(row.child(col).textContent); });
  if (fn === "count") return String(vals.filter((v) => v.trim()).length);
  const nums = vals.map(cellNumber).filter((n) => !isNaN(n));
  if (!nums.length) return "—";
  const r = fn === "sum" ? nums.reduce((a, b) => a + b, 0) : fn === "avg" ? nums.reduce((a, b) => a + b, 0) / nums.length : fn === "min" ? Math.min(...nums) : Math.max(...nums);
  return r.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

/** Draws the table: its style and color, plus parts that aren't text you edit — column letters and the total row. */
class FolioTableView extends TableView {
  head: HTMLTableSectionElement | null = null;
  foot: HTMLTableSectionElement | null = null;
  view: EditorView;
  getPos: () => number | undefined;
  constructor(node: PMNode, cellMinWidth: number, view: EditorView, attrs: Record<string, unknown> = {}, getPos: () => number | undefined = () => undefined) {
    super(node, cellMinWidth, view, attrs);
    this.view = view;
    this.getPos = getPos;
    this.applyLook(node);
  }
  update(node: PMNode) {
    const ok = super.update(node);
    if (ok) this.applyLook(node);
    return ok;
  }
  /** Clicks on the letters or totals are ours, not the editor's. */
  stopEvent(e: Event) { return !!(e.target as HTMLElement).closest?.(".t-letters, .t-total"); }
  ignoreMutation(m: MutationRecord | { type: "selection"; target: Node }) {
    if ((m.target as HTMLElement).closest?.(".t-letters, .t-total")) return true;
    return super.ignoreMutation(m as MutationRecord);
  }
  applyLook(node: PMNode) {
    const t = this.table;
    t.dataset.tstyle = (node.attrs.tstyle as string) || "lines";
    if (node.attrs.fit === false) t.dataset.fit = "auto"; else delete t.dataset.fit;
    if (node.attrs.sticky) t.dataset.sticky = "1"; else delete t.dataset.sticky;
    if (node.attrs.numbers) t.dataset.numbers = "1"; else delete t.dataset.numbers;
    this.dom.classList.toggle("sticky-wrap", !!node.attrs.sticky);
    const c = node.attrs.tcolor as string | null;
    if (c) { t.style.setProperty("--tc", c); t.style.setProperty("--tc-fg", textOn(c)); }
    else { t.style.removeProperty("--tc"); t.style.removeProperty("--tc-fg"); }
    const width = TableMap.get(node).width;
    // Column letters (A, B, C…) above the table.
    if (node.attrs.numbers) {
      if (!this.head) { this.head = document.createElement("thead"); this.head.className = "t-letters"; this.head.contentEditable = "false"; t.insertBefore(this.head, this.contentDOM); }
      this.head.innerHTML = `<tr>${Array.from({ length: width }, (_, i) => `<th>${letters(i)}</th>`).join("")}</tr>`;
    } else if (this.head) { this.head.remove(); this.head = null; }
    // Total row under the table: click a total to choose what it shows.
    const totals = (node.attrs.totals ?? null) as Record<string, TotalFn | "none"> | null;
    if (totals) {
      if (!this.foot) { this.foot = document.createElement("tfoot"); this.foot.className = "t-total"; this.foot.contentEditable = "false"; t.appendChild(this.foot); }
      this.foot.innerHTML = `<tr>${Array.from({ length: width }, (_, i) => {
        const fn = totals[i];
        const label = fn && fn !== "none" ? TOTALS.find((x) => x.id === fn)!.label : "";
        const val = fn && fn !== "none" ? totalOf(node, i, fn) : "";
        return `<td data-col="${i}" title="Choose what this column shows">${label ? `<span class="t-fn">${label}</span> <b>${val}</b>` : `<span class="t-add">${i === 0 ? "Total" : "+"}</span>`}</td>`;
      }).join("")}</tr>`;
      this.foot.onclick = (e) => {
        const td = (e.target as HTMLElement).closest("td");
        if (!td) return;
        const col = Number(td.dataset.col);
        openMenuAt(td, [...TOTALS, { id: "none", label: "Nothing" }].map((o) => ({
          label: ((totals[col] ?? "none") === o.id ? "✓ " : "    ") + o.label,
          onSelect: () => {
            const pos = this.getPos();
            if (typeof pos !== "number") return;
            const cur = this.view.state.doc.nodeAt(pos);
            if (!cur) return;
            this.view.dispatch(this.view.state.tr.setNodeMarkup(pos, undefined, { ...cur.attrs, totals: { ...(cur.attrs.totals ?? {}), [col]: o.id } }));
          }
        })));
      };
    } else if (this.foot) { this.foot.remove(); this.foot = null; }
  }
}

const jsonAttr = (name: string) => ({
  default: null,
  parseHTML: (el: HTMLElement) => { try { return JSON.parse(el.getAttribute(`data-${name}`) ?? "null"); } catch { return null; } },
  renderHTML: (a: Record<string, unknown>) => (a[name] ? { [`data-${name}`]: JSON.stringify(a[name]) } : {})
});
const flagAttr = (name: string) => ({
  default: false,
  parseHTML: (el: HTMLElement) => el.hasAttribute(`data-${name}`),
  renderHTML: (a: Record<string, unknown>) => (a[name] ? { [`data-${name}`]: "1" } : {})
});

const FolioTable = Table.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      tstyle: { default: null, parseHTML: (el) => el.getAttribute("data-tstyle"), renderHTML: (a) => (a.tstyle ? { "data-tstyle": a.tstyle } : {}) },
      tcolor: { default: null, parseHTML: (el) => el.getAttribute("data-tcolor"), renderHTML: (a) => (a.tcolor ? { "data-tcolor": a.tcolor } : {}) },
      fit: { default: true, parseHTML: (el) => el.getAttribute("data-fit") !== "auto", renderHTML: (a) => (a.fit === false ? { "data-fit": "auto" } : {}) },
      sticky: flagAttr("sticky"),
      numbers: flagAttr("numbers"),
      /** Total row: which total each column shows (null = no total row). */
      totals: jsonAttr("totals"),
      /** Status tags you can put in cells (null = the standard set). */
      tags: jsonAttr("tags")
    };
  },
  addNodeView() {
    return ({ node, view, getPos, HTMLAttributes }) =>
      new FolioTableView(node, this.options.cellMinWidth, view, mergeAttributes(this.options.HTMLAttributes, HTMLAttributes), getPos as () => number | undefined);
  }
}).configure({ resizable: true, cellMinWidth: 80 });

const cellAttrs = {
  background: {
    default: null,
    parseHTML: (el: HTMLElement) => el.getAttribute("data-bg"),
    renderHTML: (a: Record<string, unknown>) => (a.background ? { "data-bg": a.background, style: `background-color:${a.background};color:${textOn(String(a.background))}` } : {})
  },
  align: {
    default: null,
    parseHTML: (el: HTMLElement) => el.style.textAlign || null,
    renderHTML: (a: Record<string, unknown>) => (a.align ? { style: `text-align:${a.align}` } : {})
  },
  valign: {
    default: null,
    parseHTML: (el: HTMLElement) => el.style.verticalAlign || null,
    renderHTML: (a: Record<string, unknown>) => (a.valign ? { style: `vertical-align:${a.valign}` } : {})
  }
};
const FolioCell = TableCell.extend({ addAttributes() { return { ...this.parent?.(), ...cellAttrs }; } });
const FolioHeader = TableHeader.extend({ addAttributes() { return { ...this.parent?.(), ...cellAttrs }; } });

/** A status tag in a cell: a colored pill. */
export const TagMark = Mark.create({
  name: "tag",
  inclusive: false,
  addAttributes() { return { color: { default: "#E3E6EA", parseHTML: (el) => (el as HTMLElement).dataset.color, renderHTML: (a) => ({ "data-color": a.color, style: `background:${a.color};color:${textOn(String(a.color))}` }) } }; },
  parseHTML() { return [{ tag: "span[data-tag]" }]; },
  renderHTML({ HTMLAttributes }) { return ["span", mergeAttributes(HTMLAttributes, { "data-tag": "", class: "tag" }), 0]; }
});

/* ---------------- filter rows (on this screen only; nothing is changed) ---------------- */

const filterKey = new PluginKey<Map<number, string>>("tableFilter");
const fold = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const TableFilter = Extension.create({
  name: "tableFilter",
  addProseMirrorPlugins() {
    return [new Plugin<Map<number, string>>({
      key: filterKey,
      state: {
        init: () => new Map(),
        apply(tr, prev) {
          const meta = tr.getMeta(filterKey) as { pos: number; q: string } | undefined;
          let next = prev;
          if (tr.docChanged && prev.size) { next = new Map(); prev.forEach((q, pos) => { const m = tr.mapping.mapResult(pos); if (!m.deleted) next.set(m.pos, q); }); }
          if (meta) { next = new Map(next); if (meta.q) next.set(meta.pos, meta.q); else next.delete(meta.pos); }
          return next;
        }
      },
      props: {
        decorations(state) {
          const filters = filterKey.getState(state);
          if (!filters?.size) return null;
          const decos: Decoration[] = [];
          filters.forEach((q, pos) => {
            const table = state.doc.nodeAt(pos);
            if (!table || table.type.name !== "table") return;
            const words = fold(q).split(/\s+/).filter(Boolean);
            const head = hasHeaderRow(table);
            let off = pos + 1, shown = 0, total = 0;
            table.forEach((row, _o, i) => {
              const isHead = head && i === 0;
              const hide = !isHead && !words.every((w) => fold(row.textContent).includes(w));
              if (!isHead) { total++; if (!hide) shown++; }
              if (hide) decos.push(Decoration.node(off, off + row.nodeSize, { class: "row-hidden" }));
              off += row.nodeSize;
            });
            // A note above the table while it's filtered, with a way back to all rows.
            decos.push(Decoration.widget(pos, (view) => {
              const el = document.createElement("div");
              el.className = "filter-chip";
              el.contentEditable = "false";
              el.append(`Showing ${shown} of ${total} rows with “${q}” `);
              const btn = document.createElement("button");
              btn.type = "button"; btn.textContent = "Show all";
              btn.onmousedown = (e) => { e.preventDefault(); view.dispatch(view.state.tr.setMeta(filterKey, { pos, q: "" })); };
              el.append(btn);
              return el;
            }, { side: -1, key: `filter-${pos}-${q}-${shown}`, ignoreSelection: true, stopEvent: () => true }));
          });
          return DecorationSet.create(state.doc, decos);
        }
      }
    })];
  }
});
export function setTableFilter(editor: Editor, q: string) {
  const t = tableAt(editor);
  if (!t) return;
  editor.view.dispatch(editor.state.tr.setMeta(filterKey, { pos: t.pos, q: q.trim() }));
}
export function tableFilter(editor: Editor) {
  const t = tableAt(editor);
  if (!t) return null;
  const q = filterKey.getState(editor.state)?.get(t.pos);
  if (!q) return null;
  const words = fold(q).split(/\s+/).filter(Boolean);
  const head = hasHeaderRow(t.table);
  let shown = 0, total = 0;
  t.table.forEach((row, _o, i) => { if (head && i === 0) return; total++; if (words.every((w) => fold(row.textContent).includes(w))) shown++; });
  return { q, shown, total };
}

/* ---------------- copy and paste with spreadsheets ---------------- */

/** Copying table cells gives tab-separated text too, so they paste into Excel or Google Sheets as cells;
 *  pasting tab-separated text (outside a table) makes a new table. */
const SpreadsheetClipboard = Extension.create({
  name: "spreadsheetClipboard",
  addProseMirrorPlugins() {
    return [new Plugin({
      props: {
        clipboardTextSerializer: (slice) => {
          let hasRows = false;
          slice.content.descendants((n) => { if (n.type.name === "tableRow") hasRows = true; });
          if (!hasRows) return slice.content.textBetween(0, slice.content.size, "\n\n");
          const lines: string[] = [];
          slice.content.descendants((n) => {
            if (n.type.name !== "tableRow") return true;
            const cells: string[] = [];
            n.forEach((c) => cells.push(c.textContent.replace(/[\t\n]/g, " ")));
            lines.push(cells.join("\t"));
            return false;
          });
          return lines.join("\n");
        },
        handlePaste: (view, event) => {
          const cb = event.clipboardData;
          if (!cb || cb.getData("text/html").includes("<table")) return false; // the editor reads tables itself
          const text = cb.getData("text/plain");
          if (!text.includes("\t") || !text.includes("\n")) return false;
          const { $from } = view.state.selection;
          for (let d = $from.depth; d > 0; d--) if ($from.node(d).type.name === "table") return false;
          const rows = text.replace(/\r/g, "").replace(/\n$/, "").split("\n").map((l) => l.split("\t"));
          const cols = Math.max(...rows.map((r) => r.length));
          const sch = view.state.schema;
          const mk = (t: string, head: boolean) => sch.nodes[head ? "tableHeader" : "tableCell"].create(null, sch.nodes.paragraph.create(null, t ? sch.text(t) : null));
          const table = sch.nodes.table.create(null, rows.map((r, i) => sch.nodes.tableRow.create(null, Array.from({ length: cols }, (_, c) => mk(r[c] ?? "", i === 0)))));
          view.dispatch(view.state.tr.replaceSelectionWith(table).scrollIntoView());
          event.preventDefault();
          return true;
        }
      }
    })];
  }
});

export const tableExtensions = [FolioTable, TableRow, FolioHeader, FolioCell, TagMark, TableFilter, SpreadsheetClipboard];

/** Where the cursor is in a table: the table, its position, and the cursor's row and column. */
export function tableAt(editor: Editor) {
  const { $from } = editor.state.selection;
  let tableDepth = -1, cellDepth = -1;
  for (let d = $from.depth; d > 0; d--) {
    const n = $from.node(d).type.name;
    if (cellDepth < 0 && (n === "tableCell" || n === "tableHeader")) cellDepth = d;
    if (n === "table") { tableDepth = d; break; }
  }
  if (tableDepth < 0) return null;
  const table = $from.node(tableDepth);
  const pos = $from.before(tableDepth);
  const map = TableMap.get(table);
  let col = 0, row = 0;
  if (cellDepth > 0) {
    const rect = map.findCell($from.before(cellDepth) - pos - 1);
    col = rect.left; row = rect.top;
  }
  return { table, pos, map, col, row };
}

export const hasHeaderRow = (table: PMNode) => {
  let all = true;
  table.firstChild?.forEach((c) => { if (c.type.name !== "tableHeader") all = false; });
  return all;
};
export const hasHeaderColumn = (table: PMNode) => {
  let all = true;
  table.forEach((r) => { if (r.firstChild?.type.name !== "tableHeader") all = false; });
  return all;
};

/** Numbers sort as numbers (1, 2, 10), words A–Z ignoring case; empty cells always go last. */
function compare(a: string, b: string) {
  const ea = !a.trim(), eb = !b.trim();
  if (ea || eb) return ea === eb ? 0 : ea ? 1 : -1;
  const num = (s: string) => { const t = s.replace(/[\s,$€£%]/g, ""); return /^-?\d+(\.\d+)?$/.test(t) ? parseFloat(t) : NaN; };
  const na = num(a), nb = num(b);
  if (!isNaN(na) && !isNaN(nb)) return na - nb;
  // Dates ("Thu, Nov 26, 2026", "2026-11-26") sort by date.
  const da = Date.parse(a), db = Date.parse(b);
  if (!isNaN(da) && !isNaN(db) && /\d{4}/.test(a) && /\d{4}/.test(b)) return da - db;
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

/** Sort the table's rows by the cursor's column. The header row stays on top. Returns an error message, or null. */
export function sortByColumn(editor: Editor, dir: 1 | -1): string | null {
  const t = tableAt(editor);
  if (!t) return null;
  const rows: PMNode[] = [];
  let merged = false;
  t.table.forEach((r) => { rows.push(r); r.forEach((c) => { if (c.attrs.colspan > 1 || c.attrs.rowspan > 1) merged = true; }); });
  if (merged) return "Tables with merged cells can't be sorted. Split the cells first.";
  const head = hasHeaderRow(t.table) ? rows.slice(0, 1) : [];
  const body = rows.slice(head.length);
  // A date chip sorts by its date; everything else by its text.
  const cellKey = (c: PMNode) => { let s = ""; c.descendants((n) => { if (n.type.name === "dateChip") s += `${n.attrs.date} `; else if (n.isText) s += n.text; }); return s.trim(); };
  const key = (r: PMNode) => (t.col < r.childCount ? cellKey(r.child(t.col)) : "");
  const sorted = body.map((r, i) => ({ r, i })).sort((x, y) => {
    const ex = !key(x.r).trim(), ey = !key(y.r).trim();
    if (ex || ey) return ex === ey ? x.i - y.i : ex ? 1 : -1; // empty last either way
    return dir * compare(key(x.r), key(y.r)) || x.i - y.i;
  }).map((x) => x.r);
  const tr = editor.state.tr.replaceWith(t.pos + 1, t.pos + t.table.nodeSize - 1, [...head, ...sorted]);
  editor.view.dispatch(tr);
  editor.commands.focus();
  return null;
}

/** Select the whole column the cursor is in (for column color, alignment). */
export function selectColumn(editor: Editor) {
  const t = tableAt(editor);
  if (!t) return false;
  const first = t.map.positionAt(0, t.col, t.table) + t.pos + 1;
  const last = t.map.positionAt(t.map.height - 1, t.col, t.table) + t.pos + 1;
  return editor.commands.setCellSelection({ anchorCell: first, headCell: last });
}

/* ---------------- rows and columns ---------------- */

function rowsOf(table: PMNode) { const rows: PMNode[] = []; table.forEach((r) => rows.push(r)); return rows; }
const hasMerged = (table: PMNode) => { let m = false; table.descendants((n) => { if ((n.attrs.colspan ?? 1) > 1 || (n.attrs.rowspan ?? 1) > 1) m = true; return !m; }); return m; };
const MERGED = "This table has merged cells. Split them first (table bar → merge or split).";

/** Replace the table's rows and put the cursor back in cell (row, col). */
function putRows(editor: Editor, pos: number, table: PMNode, rows: PMNode[], row: number, col: number, attrs?: Record<string, unknown>) {
  const newTable = table.type.create(attrs ?? table.attrs, Fragment.fromArray(rows));
  const tr = editor.state.tr.replaceWith(pos, pos + table.nodeSize, newTable);
  const map = TableMap.get(newTable);
  const r = Math.max(0, Math.min(row, map.height - 1)), c = Math.max(0, Math.min(col, map.width - 1));
  const cellPos = pos + 1 + map.positionAt(r, c, newTable);
  tr.setSelection(TextSelection.near(tr.doc.resolve(cellPos + 2)));
  editor.view.dispatch(tr.scrollIntoView());
  editor.commands.focus();
}

/** Move the cursor's row up (-1) or down (+1). The header row stays first. */
export function moveRow(editor: Editor, dir: -1 | 1): string | null {
  const t = tableAt(editor);
  return t ? moveRowTo(editor, t.row + dir) : null;
}

/** Move the cursor's row so it ends up at row `to` (dragging the row handle). The header row stays first. */
export function moveRowTo(editor: Editor, to: number): string | null {
  const t = tableAt(editor);
  if (!t) return null;
  if (hasMerged(t.table)) return MERGED;
  const rows = rowsOf(t.table);
  const first = hasHeaderRow(t.table) ? 1 : 0;
  if (t.row < first || to < first || to >= rows.length || to === t.row) return null;
  const [r] = rows.splice(t.row, 1);
  rows.splice(to, 0, r);
  putRows(editor, t.pos, t.table, rows, to, t.col);
  return null;
}

/** Move the cursor's column left (-1) or right (+1). Totals move with it. */
export function moveColumn(editor: Editor, dir: -1 | 1): string | null {
  const t = tableAt(editor);
  return t ? moveColumnTo(editor, t.col + dir) : null;
}

/** Move the cursor's column so it ends up at column `to` (dragging the column handle). Totals move with it. */
export function moveColumnTo(editor: Editor, to: number): string | null {
  const t = tableAt(editor);
  if (!t) return null;
  if (hasMerged(t.table)) return MERGED;
  if (to < 0 || to >= t.map.width || to === t.col) return null;
  const order = Array.from({ length: t.map.width }, (_, i) => i);
  order.splice(t.col, 1);
  order.splice(to, 0, t.col); // order[newIndex] = oldIndex
  const rows = rowsOf(t.table).map((r) => {
    const cells: PMNode[] = []; r.forEach((c) => cells.push(c));
    return r.type.create(r.attrs, Fragment.fromArray(order.map((i) => cells[i])));
  });
  const totals = t.table.attrs.totals as Record<string, string> | null;
  let attrs: Record<string, unknown> | undefined;
  if (totals) {
    const next: Record<string, string> = {};
    order.forEach((old, i) => { if (totals[old] != null) next[i] = totals[old]; });
    attrs = { ...t.table.attrs, totals: next };
  }
  putRows(editor, t.pos, t.table, rows, t.row, to, attrs);
  return null;
}

export function duplicateRow(editor: Editor) {
  const t = tableAt(editor);
  if (!t) return null;
  if (hasMerged(t.table)) return MERGED;
  const rows = rowsOf(t.table);
  const src = rows[t.row];
  // A copy of the header row becomes an ordinary row.
  const copy = src.type.create(src.attrs, Fragment.fromArray(rowsOf(src).map((c) => (c.type.name === "tableHeader" && t.row === 0 ? editor.state.schema.nodes.tableCell.create(c.attrs, c.content) : c))));
  rows.splice(t.row + 1, 0, copy);
  putRows(editor, t.pos, t.table, rows, t.row + 1, t.col);
  return null;
}

export function duplicateColumn(editor: Editor) {
  const t = tableAt(editor);
  if (!t) return null;
  if (hasMerged(t.table)) return MERGED;
  const rows = rowsOf(t.table).map((r) => {
    const cells = rowsOf(r);
    cells.splice(t.col + 1, 0, cells[t.col]);
    return r.type.create(r.attrs, Fragment.fromArray(cells));
  });
  putRows(editor, t.pos, t.table, rows, t.row, t.col + 1);
  return null;
}

export function duplicateTable(editor: Editor) {
  const t = tableAt(editor);
  if (!t) return;
  const end = t.pos + t.table.nodeSize;
  editor.chain().focus().insertContentAt(end, [{ type: "paragraph" }, t.table.toJSON()]).run();
}

/** Column widths: all the same, or each as wide as its text needs. */
export function setColumnWidths(editor: Editor, mode: "equal" | "fit") {
  const t = tableAt(editor);
  if (!t) return;
  const widths: number[] = Array.from({ length: t.map.width }, () => 80);
  if (mode === "fit") {
    t.table.forEach((r) => { let c = 0; r.forEach((cell) => { const longest = Math.max(...cell.textContent.split(/\s+/).map((w) => w.length), 0); const all = cell.textContent.length; widths[c] = Math.max(widths[c], Math.min(380, Math.max(longest * 9 + 28, Math.min(all, 34) * 8 + 28))); c += cell.attrs.colspan ?? 1; }); });
  }
  const tr = editor.state.tr;
  t.table.descendants((cell, offset) => {
    if (cell.type.name !== "tableCell" && cell.type.name !== "tableHeader") return true;
    const rect = t.map.findCell(offset);
    const colwidth = mode === "equal" ? null : widths.slice(rect.left, rect.right);
    tr.setNodeMarkup(t.pos + 1 + offset, undefined, { ...cell.attrs, colwidth });
    return false;
  });
  editor.view.dispatch(tr);
}

/** The status tags this table offers. */
export const tagsOf = (table: PMNode): Tag[] => (table.attrs.tags as Tag[] | null) ?? DEFAULT_TAGS;

/** Put a status tag in the cursor's cell (replacing its text), or clear it. */
export function setCellTag(editor: Editor, tag: Tag | null) {
  const { $from } = editor.state.selection;
  for (let d = $from.depth; d > 0; d--) {
    const n = $from.node(d);
    if (n.type.name !== "tableCell" && n.type.name !== "tableHeader") continue;
    const start = $from.before(d) + 1, end = $from.after(d) - 1;
    const sch = editor.state.schema;
    const para = sch.nodes.paragraph.create(null, tag ? sch.text(tag.label, [sch.marks.tag.create({ color: tag.color })]) : null);
    editor.view.dispatch(editor.state.tr.replaceWith(start, end, para));
    editor.commands.focus();
    return;
  }
}
