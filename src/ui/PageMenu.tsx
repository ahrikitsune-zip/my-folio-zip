// The page menu (••• in the top bar): page font and text size, page info, focus mode, new window, print, delete.
import { editedAt, getItem, imageInfo, path, pageDoc, sectionOf, todos, updateItem, useApp, type ItemRow } from "../lib/store";
import { getPrefs, setPrefs, usePrefs } from "../lib/prefs";
import { startPen } from "./ink/session";
import { layerId } from "./ink/InkLayer";
import type { DocJSON, Item } from "../lib/model";
import { openDialog, type MenuItem } from "./overlays";
import { deleteItem } from "./Sidebar";
import { openDecor } from "./Cover";
import { archive, duplicate, moveTo, openHistory, saveTemplate } from "./Organize";

export const FONTS: { id: NonNullable<Item["font"]>; name: string; note: string; family: string }[] = [
  { id: "inter", name: "Inter", note: "clean and neutral", family: "'Inter Variable', Inter, system-ui, sans-serif" },
  { id: "lexend", name: "Lexend", note: "easy to read", family: "Lexend, system-ui, sans-serif" },
  { id: "serif", name: "Serif", note: "bookish, for long notes", family: "'Source Serif 4 Variable', Georgia, serif" },
  { id: "hand", name: "Handwritten", note: "for journal pages", family: "Caveat, 'Segoe Print', cursive" },
  { id: "mono", name: "Mono", note: "for code and lists", family: "ui-monospace, 'SF Mono', Menlo, Consolas, monospace" }
];
const SIZES = [{ id: "s", label: "Small" }, { id: "m", label: "Medium" }, { id: "l", label: "Large" }] as const;

/** The font and size a page uses: its own, else its section's, else your default. */
export function pageLook(page: ItemRow | undefined) {
  const sec = sectionOf(page);
  const p = getPrefs();
  return { font: page?.font ?? sec?.font ?? p.pageFont ?? "inter", size: page?.textSize ?? sec?.textSize ?? p.textSize ?? "m" };
}

function FontPanel({ id, close }: { id: string; close: () => void }) {
  const app = useApp();
  usePrefs();
  const page = getItem(id, app);
  if (!page) return null;
  const sec = sectionOf(page, app);
  const look = pageLook(page);
  return (
    <div className="font-panel">
      <h3>Page font</h3>
      <div className="font-list">
        {FONTS.map((f) => (
          <button key={f.id} className={`font-row${look.font === f.id ? " on" : ""}`} aria-pressed={look.font === f.id} onClick={() => void updateItem(id, { font: f.id })}>
            <span className="font-sample" style={{ fontFamily: f.family, fontSize: f.id === "hand" ? 22 : 16 }}>{f.name}</span>
            <span className="font-note">{f.note}</span>
          </button>
        ))}
      </div>
      <div className="lbl-sm">Text size</div>
      <div className="seg" role="radiogroup" aria-label="Text size">
        {SIZES.map((s) => <button key={s.id} role="radio" aria-checked={look.size === s.id} className={look.size === s.id ? "on" : ""} onClick={() => void updateItem(id, { textSize: s.id })}>{s.label}</button>)}
      </div>
      {sec && (
        <button className="btn wide ghost" onClick={() => {
          void updateItem(sec.id, { font: look.font, textSize: look.size });
          // Pages in the section that never picked their own now follow it; this page too.
          void updateItem(id, { font: undefined, textSize: undefined });
          close();
        }}>Use for every page in “{sec.title}”</button>
      )}
      <div className="row end"><button className="btn primary" onClick={close}>Done</button></div>
    </div>
  );
}
export const openFontPanel = (id: string) => openDialog("Page font", (close) => <FontPanel id={id} close={close} />);

const textOf = (n: DocJSON): string => (n.text ?? "") + (n.content?.map((c) => textOf(c) + (c.type !== "text" ? " " : "")).join("") ?? "");
const when = (t: number) => new Date(t).toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });

function Info({ id, close }: { id: string; close: () => void }) {
  const app = useApp();
  const page = getItem(id, app);
  if (!page) return null;
  // A board or canvas counts the text of its notes or tiles.
  const parts = page.layout === "board" || page.layout === "canvas" ? [...app.recs.values()].flatMap((r) => (r.data.type === "item" && r.data.item.parentId === id && !r.data.item.trashedAt ? [r.id] : [])) : [id];
  const text = parts.map((p) => textOf(pageDoc(p, app))).join(" ").replace(/\s+/g, " ").trim();
  const words = text ? text.split(" ").length : 0;
  const pics = parts.reduce((n, p) => {
    let c = 0;
    const walk = (d: DocJSON) => { if (d.type === "folioImage") c++; if (d.type === "gallery") c += ((d.attrs?.images as string[]) ?? []).length; d.content?.forEach(walk); };
    walk(pageDoc(p, app));
    return n + c;
  }, 0);
  const tasks = todos(app).filter((t) => parts.includes(t.pageId) && t.text.trim());
  const open = tasks.filter((t) => !t.checked).length;
  const last = Math.max(...parts.map((p) => editedAt(p, app)), editedAt(id, app));
  const synced = app.sync.status === "local" ? "No, this device only" : app.unsynced.some((u) => parts.includes(u.replace(/^c_/, "")) || u === id) ? "Not yet, waiting to upload" : "Yes";
  const kind = page.layout === "board" ? "Sticky board" : page.layout === "canvas" ? "Canvas page" : "Page";
  const rows: [string, string][] = [
    ["Type", kind], ["Words", words.toLocaleString()], ["Characters", text.length.toLocaleString()],
    ["Reading time", words ? `about ${Math.max(1, Math.round(words / 220))} min` : "—"],
    ...(tasks.length ? [["Open to-dos", `${open} of ${tasks.length}`] as [string, string]] : []),
    ...(pics ? [["Pictures", String(pics)] as [string, string]] : []),
    ["Created", when(page.createdAt)], ["Last edited", when(last)],
    ["Lives in", path(page.parentId, app).map((p) => p.title || "Untitled").join(" / ")], ["Synced", synced]
  ];
  void imageInfo;
  return (
    <div className="page-info">
      <h3>{page.title || "Untitled page"}</h3>
      <dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <div className="row end"><button className="btn primary" onClick={close}>Close</button></div>
    </div>
  );
}
export const openPageInfo = (id: string) => openDialog("Page info", (close) => <Info id={id} close={close} />);

export function openInNewWindow(id: string) {
  window.open(`${location.origin}${location.pathname}#p=${id}`, "_blank", "popup,width=1100,height=900");
}

export function pageMenu(page: ItemRow, focus: () => void): MenuItem[] {
  const flowing = !page.layout || page.layout === "flowing";
  return [
    { label: "Page font and size…", hint: "Aa", onSelect: () => openFontPanel(page.id) },
    { label: "Cover and background…", onSelect: () => openDecor(page.id) },
    { label: "Page info…", onSelect: () => openPageInfo(page.id) },
    { label: page.favorite ? "Remove from favorites" : "Add to favorites", onSelect: () => void updateItem(page.id, { favorite: !page.favorite }) },
    { label: "Page history…", onSelect: () => openHistory(page.id) },
    ...(flowing ? [{ label: "Save as template…", onSelect: () => void saveTemplate(page) }] : []),
    { label: "Move to…", separatorBefore: true, onSelect: () => moveTo(page) },
    { label: "Duplicate", onSelect: () => void duplicate(page) },
    { label: "Archive", onSelect: () => void archive(page) },
    ...(page.layout !== "board" ? [
      { label: "Write on the page", hint: "pen", separatorBefore: true, onSelect: () => startPen(layerId(page.id)) },
      { label: getPrefs().hideInk ? "Show handwriting" : "Hide handwriting", onSelect: () => setPrefs({ hideInk: !getPrefs().hideInk }) }
    ] : []),
    { label: "Focus mode", hint: "Ctrl+Shift+F", separatorBefore: true, onSelect: focus },
    { label: "Open in a new window", onSelect: () => openInNewWindow(page.id) },
    { label: flowing ? "Print or save as PDF" : "Print", hint: "Ctrl+P", onSelect: () => window.print() },
    { label: "Delete page…", danger: true, separatorBefore: true, onSelect: () => void deleteItem(page) }
  ];
}
