// Tables with Folio's extras: a table style and color, fit-to-width, and per-cell color and alignment.
// Plus sorting rows by a column.
import { Table, TableCell, TableHeader, TableRow, TableView } from "@tiptap/extension-table";
import type { Node as PMNode } from "@tiptap/pm/model";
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

/** Puts the table's style and color on the <table> element the editor draws. */
class FolioTableView extends TableView {
  constructor(node: PMNode, cellMinWidth: number, view: unknown, attrs: Record<string, unknown> = {}) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    super(node, cellMinWidth, view as any, attrs);
    this.applyLook(node);
  }
  update(node: PMNode) {
    const ok = super.update(node);
    if (ok) this.applyLook(node);
    return ok;
  }
  applyLook(node: PMNode) {
    const t = this.table;
    t.dataset.tstyle = (node.attrs.tstyle as string) || "lines";
    if (node.attrs.fit === false) t.dataset.fit = "auto"; else delete t.dataset.fit;
    const c = node.attrs.tcolor as string | null;
    if (c) { t.style.setProperty("--tc", c); t.style.setProperty("--tc-fg", textOn(c)); }
    else { t.style.removeProperty("--tc"); t.style.removeProperty("--tc-fg"); }
  }
}

const FolioTable = Table.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      tstyle: { default: null, parseHTML: (el) => el.getAttribute("data-tstyle"), renderHTML: (a) => (a.tstyle ? { "data-tstyle": a.tstyle } : {}) },
      tcolor: { default: null, parseHTML: (el) => el.getAttribute("data-tcolor"), renderHTML: (a) => (a.tcolor ? { "data-tcolor": a.tcolor } : {}) },
      fit: { default: true, parseHTML: (el) => el.getAttribute("data-fit") !== "auto", renderHTML: (a) => (a.fit === false ? { "data-fit": "auto" } : {}) }
    };
  }
}).configure({ resizable: true, cellMinWidth: 80, View: FolioTableView });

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
  }
};
const FolioCell = TableCell.extend({ addAttributes() { return { ...this.parent?.(), ...cellAttrs }; } });
const FolioHeader = TableHeader.extend({ addAttributes() { return { ...this.parent?.(), ...cellAttrs }; } });

export const tableExtensions = [FolioTable, TableRow, FolioHeader, FolioCell];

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
  const key = (r: PMNode) => (t.col < r.childCount ? r.child(t.col).textContent : "");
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
