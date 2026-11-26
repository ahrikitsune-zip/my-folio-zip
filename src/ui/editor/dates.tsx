// Date chips: a small date pill you can put anywhere, most usefully on a checklist item.
// Shows "Today", "Tomorrow", a weekday for the coming week, or "Nov 26"; overdue open to-dos turn red.
import { Node, mergeAttributes } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import type { Editor } from "@tiptap/react";
import { openDialog } from "../overlays";

const DAY = 86400000;
const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
export const parseISO = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return y ? new Date(y, m - 1, d) : null; };
export const toISO = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** "Today", "Tomorrow", "Yesterday", "Fri" (this coming week), else "Nov 26" (with the year if it isn't this year). */
export function dateLabel(iso: string) {
  const d = parseISO(iso);
  if (!d) return iso;
  const diff = Math.round((startOf(d) - startOf(new Date())) / DAY);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  if (diff > 1 && diff < 7) return d.toLocaleDateString(undefined, { weekday: "short" });
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
}
export const isPast = (iso: string) => { const d = parseISO(iso); return !!d && startOf(d) < startOf(new Date()); };

export const DateChip = Node.create({
  name: "dateChip",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() { return { date: { default: toISO(new Date()), parseHTML: (el) => (el as HTMLElement).dataset.date } }; },
  parseHTML() { return [{ tag: "span[data-date-chip]" }]; },
  renderHTML({ node, HTMLAttributes }) {
    const iso = node.attrs.date as string;
    return ["span", mergeAttributes(HTMLAttributes, { "data-date-chip": "", "data-date": iso, class: `date-chip${isPast(iso) ? " past" : ""}`, title: parseISO(iso)?.toLocaleDateString(undefined, { dateStyle: "full" }) ?? iso }), dateLabel(iso)];
  },
  renderText({ node }) { return dateLabel(node.attrs.date as string); },
  addProseMirrorPlugins() {
    const editor = this.editor;
    return [new Plugin({
      props: {
        // Click a date chip to change or remove it.
        handleClickOn: (_view, pos, node) => {
          if (node.type.name !== "dateChip" || !editor.isEditable) return false;
          pickDate(editor, node.attrs.date as string, pos);
          return true;
        }
      }
    })];
  }
});

/** Pick a date: inserts a chip at the cursor, or (with `at`) changes the chip there. */
export function pickDate(editor: Editor, initial?: string, at?: number) {
  let picked = initial ?? toISO(new Date());
  const put = (iso: string | null) => {
    if (at !== undefined) {
      const c = editor.chain().focus();
      if (iso) c.command(({ tr }) => { tr.setNodeMarkup(at, undefined, { date: iso }); return true; }).run();
      else c.deleteRange({ from: at, to: at + 1 }).run();
    } else if (iso) editor.chain().focus().insertContent([{ type: "dateChip", attrs: { date: iso } }, { type: "text", text: " " }]).run();
  };
  const quick = (days: number) => { const d = new Date(); d.setDate(d.getDate() + days); return toISO(d); };
  openDialog("Date", (close) => (
    <div className="date-pick">
      <h3>{at !== undefined ? "Change the date" : "Add a date"}</h3>
      <div className="row wrap-gap">
        {[["Today", 0], ["Tomorrow", 1], ["In a week", 7]].map(([l, n]) => <button key={l} className="btn sm" onClick={() => { close(); put(quick(n as number)); }}>{l}</button>)}
      </div>
      <input type="date" defaultValue={picked} aria-label="Date" onChange={(e) => (picked = e.target.value)} />
      <div className="row end">
        {at !== undefined && <button className="btn danger" onClick={() => { close(); put(null); }}>Remove</button>}
        <span className="sp" />
        <button className="btn" onClick={close}>Cancel</button>
        <button className="btn primary" onClick={() => { close(); if (picked) put(picked); }}>{at !== undefined ? "Save" : "Add"}</button>
      </div>
    </div>
  ));
}
