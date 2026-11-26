// The + Insert menu, links to other pages, and dates.
import { useMemo, useState } from "react";
import { Extension } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import type { Editor } from "@tiptap/react";
import { getItem, openPage, path, search, useApp } from "../../lib/store";
import { openDialog, type MenuItem } from "../overlays";
import { pickImages } from "./image";

/** Pages link to each other with "#p=<id>"; clicking one opens that page. Web links open with Ctrl/⌘+click. */
export const PageLinks = Extension.create({
  name: "pageLinks",
  addProseMirrorPlugins() {
    return [new Plugin({
      props: {
        handleClick: (_view, _pos, event) => {
          const a = (event.target as HTMLElement).closest?.("a");
          const href = a?.getAttribute("href") ?? "";
          const m = href.match(/^#p=([\w-]+)/);
          if (m) { event.preventDefault(); if (getItem(m[1])) openPage(m[1]); return true; }
          if (a && (event.ctrlKey || event.metaKey) && /^https?:/.test(href)) { window.open(href, "_blank", "noopener"); return true; }
          return false;
        }
      }
    })];
  }
});

function PagePicker({ onPick, close }: { onPick: (id: string, title: string) => void; close: () => void }) {
  const app = useApp();
  const [q, setQ] = useState("");
  const pages = useMemo(() => {
    const hits = q.trim() ? search(q, app).filter((h) => h.item.kind === "page").map((h) => h.item) : [...app.recs.values()].flatMap((r) => (r.data.type === "item" && r.data.item.kind === "page" && !r.data.item.trashedAt ? [{ id: r.id, ...r.data.item }] : [])).slice(0, 30);
    return hits.slice(0, 30);
  }, [q, app]);
  return (
    <div className="page-picker">
      <h3>Link to a page</h3>
      <input autoFocus placeholder="Find a page" aria-label="Find a page" value={q} onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && pages[0]) { close(); onPick(pages[0].id, pages[0].title); } }} />
      <ul className="pp-list">
        {pages.map((p) => (
          <li key={p.id}><button onClick={() => { close(); onPick(p.id, p.title); }}>
            <b>{p.title || "Untitled page"}</b><span>{path(p.parentId, app).map((x) => x.title).join(" › ")}</span>
          </button></li>
        ))}
        {!pages.length && <li className="muted">No pages match.</li>}
      </ul>
    </div>
  );
}

export function linkToPage(editor: Editor) {
  openDialog("Link to a page", (close) => (
    <PagePicker close={close} onPick={(id, title) => {
      const { empty } = editor.state.selection;
      const c = editor.chain().focus();
      if (empty) c.insertContent({ type: "text", text: title || "Untitled page", marks: [{ type: "link", attrs: { href: `#p=${id}` } }] }).insertContent(" ").run();
      else c.setLink({ href: `#p=${id}` }).run();
    }} />
  ));
}

const fmt = (d: Date) => d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
export function insertDate(editor: Editor) {
  const today = new Date();
  let picked = today.toISOString().slice(0, 10);
  openDialog("Insert a date", (close) => (
    <div>
      <h3>Insert a date</h3>
      <input type="date" defaultValue={picked} aria-label="Date" onChange={(e) => (picked = e.target.value)} />
      <div className="row end">
        <button className="btn" onClick={() => { close(); editor.chain().focus().insertContent(fmt(today) + " ").run(); }}>Today</button>
        <button className="btn primary" onClick={() => { close(); const [y, m, d] = picked.split("-").map(Number); if (y) editor.chain().focus().insertContent(fmt(new Date(y, m - 1, d)) + " ").run(); }}>Insert</button>
      </div>
    </div>
  ));
}

export function insertMenu(e: Editor): MenuItem[] {
  const c = () => e.chain().focus();
  const inTable = e.isActive("table");
  return [
    { label: "Table", hint: "3 × 3", disabled: inTable, onSelect: () => c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
    { label: "Picture…", onSelect: () => pickImages(e) },
    { label: "Checklist", hint: "[ ]", onSelect: () => c().toggleTaskList().run() },
    { label: "Toggle block", onSelect: () => c().setDetails().updateAttributes("details", { open: true }).run() },
    { label: "Divider line", hint: "---", onSelect: () => c().setHorizontalRule().run() },
    { label: "Code block", hint: "```", onSelect: () => c().toggleCodeBlock().run() },
    { label: "Quote", hint: ">", onSelect: () => c().toggleBlockquote().run() },
    { label: "Link to a page…", separatorBefore: true, onSelect: () => linkToPage(e) },
    { label: "Date…", onSelect: () => insertDate(e) }
  ];
}
