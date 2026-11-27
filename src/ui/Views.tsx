// Smart views: lists gathered from every notebook — All pages, To-do, Favorites, Not synced, Trash.
import { useMemo, useState, type ReactNode } from "react";
import {
  TRASH_DAYS, archived, docTitle, editedAt, isShown, openNotebook, openSection, unarchiveItem, emptyTrash, getItem, isAlive, items, openPage, openView, path, purgeItem, restoreItem,
  setTodoChecked, syncNow, todos, trashed, unsyncedItems, updateItem, useApp, type ItemRow, type Todo, type View
} from "../lib/store";
import { Icon } from "./icons";
import { ItemMark } from "./IconPicker";
import { confirmBox, openMenuAt, showToast } from "./overlays";
import { BoardIcon } from "./Board";
import { CanvasIcon } from "./Canvas";
import { dateLabel, isPast } from "./editor/dates";

export const VIEWS: { id: View; label: string; icon: () => ReactNode }[] = [
  { id: "all", label: "All pages", icon: () => Icon.pages() },
  { id: "todo", label: "To-do", icon: () => Icon.todo() },
  { id: "favorites", label: "Favorites", icon: () => Icon.star(false) },
  { id: "unsynced", label: "Not synced", icon: () => Icon.cloudOff() },
  { id: "archive", label: "Archive", icon: () => Icon.archive() },
  { id: "trash", label: "Trash", icon: () => Icon.trash() }
];

const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 7) return d === 1 ? "yesterday" : `${d} days ago`;
  return new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric", year: new Date(t).getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
};
/** "Notebook › Section" (› parent page) for a page, without the page itself. */
const where = (it: ItemRow) => path(it.parentId).map((p) => p.title || "Untitled").join(" › ");
const KIND: Record<string, string> = { notebook: "Notebook", section: "Section", page: "Page", note: "Sticky note", tile: "Canvas tile" };
const title = (it: ItemRow) => it.kind === "note" ? (docTitle(it.id).slice(0, 60) || "Untitled note")
  : it.kind === "tile" ? (it.title || docTitle(it.id).slice(0, 60) || "Untitled tile")
  : it.title || (it.kind === "page" ? "Untitled page" : "Untitled");

function PageRow({ it, meta, actions }: { it: ItemRow; meta?: ReactNode; actions?: ReactNode }) {
  return (
    <li className="view-row">
      <button className="view-open" onClick={() => openPage(it.id)}>
        <ItemMark item={it} fallback={<span className="pg-ic">{Icon.page()}</span>} />
        <span className="view-main"><span className="view-title">{title(it)}</span><span className="view-where">{where(it)}</span></span>
        {meta && <span className="view-meta">{meta}</span>}
      </button>
      {actions}
    </li>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="view-empty">{children}</p>;
}

function AllPages() {
  const app = useApp();
  const [sort, setSort] = useState<"edited" | "created" | "title">("edited");
  const [q, setQ] = useState("");
  const pages = useMemo(() => {
    const list = items(app).filter((p) => p.kind === "page" && isShown(p.id, app));
    const f = q.trim().toLowerCase();
    const shown = f ? list.filter((p) => title(p).toLowerCase().includes(f)) : list;
    if (sort === "title") return shown.sort((a, b) => title(a).localeCompare(title(b), undefined, { numeric: true, sensitivity: "base" }));
    if (sort === "created") return shown.sort((a, b) => b.createdAt - a.createdAt);
    return shown.sort((a, b) => editedAt(b.id, app) - editedAt(a.id, app));
  }, [app, sort, q]);
  const label = { edited: "Last edited", created: "Date created", title: "Title A–Z" };
  return (
    <>
      <div className="view-tools">
        <input type="search" className="view-filter" placeholder="Filter by title" aria-label="Filter pages by title" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn sm" aria-label="Sort pages" onClick={(e) => openMenuAt(e.currentTarget, (["edited", "created", "title"] as const).map((k) => ({ label: (k === sort ? "✓ " : "    ") + label[k], onSelect: () => setSort(k) })))}>↑↓ {label[sort]}</button>
      </div>
      {pages.length === 0 ? <Empty>{q ? `No pages called “${q}”.` : "No pages yet."}</Empty> : (
        <ul className="view-list">{pages.map((p) => <PageRow key={p.id} it={p} meta={sort === "created" ? `created ${ago(p.createdAt)}` : ago(editedAt(p.id, app))} />)}</ul>
      )}
    </>
  );
}

function Todo() {
  const app = useApp();
  const [showDone, setShowDone] = useState(false);
  const [byDate, setByDate] = useState(false);
  // Ticked here, kept on screen until you leave, so a mis-tap is easy to undo.
  const [justDone, setJustDone] = useState<Set<string>>(new Set());
  // Show a tick straight away, while the page saves.
  const [ticked, setTicked] = useState<Map<string, boolean>>(new Map());
  const all = useMemo(() => todos(app), [app]);
  const key = (t: Todo) => `${t.pageId}:${t.index}`;
  const shown = all.filter((t) => t.text.trim() && (showDone || !t.checked || justDone.has(key(t))));
  const groups = new Map<string, typeof shown>();
  for (const t of shown) groups.set(t.pageId, [...(groups.get(t.pageId) ?? []), t]);
  const order = [...groups.keys()].sort((a, b) => editedAt(b, app) - editedAt(a, app));
  const open = all.filter((t) => !t.checked && t.text.trim()).length;
  const overdue = all.filter((t) => !t.checked && t.due && isPast(t.due)).length;
  const label = (pid: string) => {
    const p = getItem(pid, app)!;
    const board = p.kind === "note" || p.kind === "tile" ? getItem(p.parentId, app) : undefined;
    return { p, board, text: board ? `${board.title || "Untitled"} · ${title(p)}` : title(p) };
  };
  const item = (t: Todo, showPage: boolean) => (
    <li key={key(t)} className={(ticked.get(key(t)) ?? t.checked) ? "done" : ""}>
      <label>
        <input type="checkbox" checked={ticked.get(key(t)) ?? t.checked} onChange={(e) => {
          const on = e.target.checked;
          setTicked((m) => new Map(m).set(key(t), on));
          setJustDone((s) => new Set(s).add(key(t)));
          void setTodoChecked(t.pageId, t.index, on);
        }} />
        <span>
          {t.due && <span className={`date-chip${!t.checked && isPast(t.due) ? " past" : ""}`}>{dateLabel(t.due)}</span>}
          {t.text}
          {showPage && <button className="todo-from" onClick={(e) => { e.preventDefault(); const l = label(t.pageId); openPage(l.board ? l.board.id : t.pageId); }}>{label(t.pageId).text}</button>}
        </span>
      </label>
    </li>
  );
  // By date: everything in one list, soonest first; items without a date at the end.
  const dated = [...shown].sort((a, b) => (a.due ?? "9999") < (b.due ?? "9999") ? -1 : (a.due ?? "9999") > (b.due ?? "9999") ? 1 : 0);
  return (
    <>
      <div className="view-tools">
        <span className="view-count">{open === 0 ? "Nothing left to do" : `${open} to do`}{overdue ? <b className="overdue"> · {overdue} overdue</b> : null}</span>
        <span className="sp" />
        <div className="seg small" role="radiogroup" aria-label="Group to-dos">
          <button role="radio" aria-checked={!byDate} className={!byDate ? "on" : ""} onClick={() => setByDate(false)}>By page</button>
          <button role="radio" aria-checked={byDate} className={byDate ? "on" : ""} onClick={() => setByDate(true)}>By date</button>
        </div>
        <label className="chk inline"><input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /> Show done</label>
      </div>
      {shown.length === 0 ? <Empty>No open checklist items. Add one on any page with the checklist button, or type <kbd>[ ]</kbd> and a space. Add a date to an item with + Insert → Date.</Empty>
        : byDate ? <ul className="todo-list flat">{dated.map((t) => item(t, true))}</ul>
        : order.map((pid) => {
          const { p, board, text } = label(pid);
          return (
            <section key={pid} className="todo-group">
              <button className="todo-page" onClick={() => openPage(board ? board.id : pid)}>
                {board ? <span className="pg-ic">{p.kind === "tile" ? <CanvasIcon /> : <BoardIcon />}</span> : <ItemMark item={p} fallback={<span className="pg-ic">{Icon.page()}</span>} />}
                <b>{text}</b><span className="view-where">{where(board ?? p)}</span>
              </button>
              <ul className="todo-list">{groups.get(pid)!.map((t) => item(t, false))}</ul>
            </section>
          );
        })}
    </>
  );
}

function Favorites() {
  const app = useApp();
  const favs = items(app).filter((p) => p.favorite && isShown(p.id, app) && p.kind === "page")
    .sort((a, b) => editedAt(b.id, app) - editedAt(a.id, app));
  return favs.length === 0
    ? <Empty>No favorites yet. Open a page and click the ☆ star at the top to add it here.</Empty>
    : <ul className="view-list">{favs.map((p) => (
        <PageRow key={p.id} it={p} meta={ago(editedAt(p.id, app))}
          actions={<button className="ibtn" aria-label={`Remove ${title(p)} from favorites`} title="Remove from favorites" onClick={() => void updateItem(p.id, { favorite: false })}>{Icon.star(true)}</button>} />
      ))}</ul>;
}

function Unsynced() {
  const app = useApp();
  const list = unsyncedItems(app).filter((i) => isAlive(i.id, app) || i.trashedAt);
  const st = app.sync.status;
  if (st === "local") return <Empty>My Folio is on this device only, so nothing is sent anywhere. To sync between devices, connect Google Drive in Settings.</Empty>;
  const why: Record<string, string> = {
    auth: "Google sign-in ran out. Your changes are safe on this device; sign in to send them.",
    offline: "You're offline. Changes are saved on this device and will sync when you're back online.",
    error: `Sync hit a problem${app.sync.message ? `: ${app.sync.message}` : ""}. Your changes are safe on this device.`,
    syncing: "Syncing now…",
    idle: "Waiting for the next sync."
  };
  return (
    <>
      <div className="view-tools">
        <span className="view-count">{list.length === 0 ? "Everything is synced." : why[st] ?? ""}</span>
        <span className="sp" />
        {list.length > 0 && st !== "syncing" && <button className="btn sm" onClick={() => void syncNow()}>{Icon.cloud()} Sync now</button>}
      </div>
      {list.length === 0 ? <Empty>All your notes are saved in Google Drive.</Empty> : (
        <ul className="view-list">{list.map((it) => it.kind === "page" && isAlive(it.id, app)
          ? <PageRow key={it.id} it={it} meta={ago(editedAt(it.id, app))} />
          : <li key={it.id} className="view-row"><span className="view-open static"><span className="view-main"><span className="view-title">{title(it)}</span><span className="view-where">{KIND[it.kind]}{it.trashedAt ? " · in Trash" : ""}</span></span></span></li>)}
        </ul>
      )}
    </>
  );
}

function Archive() {
  const app = useApp();
  const list = archived(app);
  const open = (it: ItemRow) => {
    if (it.kind === "page") openPage(it.id);
    else if (it.kind === "section") openSection(it.id);
    else openNotebook(it.id);
  };
  return (
    <>
      <div className="view-tools"><span className="view-count">Archived things are kept but stay out of your lists, search and To-do. Bring them back any time.</span></div>
      {list.length === 0 ? <Empty>Nothing archived. Use Archive in a page, section or notebook menu to put away what you're done with.</Empty> : (
        <ul className="view-list">
          {list.map((it) => (
            <li key={it.id} className="view-row">
              <span className="view-open static">
                <ItemMark item={it} fallback={<span className="pg-ic">{it.kind === "page" ? Icon.page() : it.kind === "notebook" ? Icon.book() : Icon.tab()}</span>} />
                <span className="view-main"><span className="view-title">{title(it)}</span><span className="view-where">{KIND[it.kind]}{where(it) ? ` · from ${where(it)}` : ""}</span></span>
                <span className="view-meta">archived {ago(it.archivedAt!)}</span>
              </span>
              {it.kind === "page" && <button className="btn sm" onClick={() => open(it)}>Look</button>}
              <button className="btn sm" onClick={() => { void unarchiveItem(it.id); showToast(`“${title(it)}” is back`, { label: "Open", run: () => open(it) }); }}>Unarchive</button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Trash() {
  const app = useApp();
  const list = trashed(app);
  const daysLeft = (t: number) => Math.max(0, Math.ceil(TRASH_DAYS - (Date.now() - t) / 86400000));
  const restore = (it: ItemRow) => {
    void restoreItem(it.id);
    const target = it.kind === "note" || it.kind === "tile" ? it.parentId! : it.id;
    showToast(`Restored “${title(it)}”`, it.kind === "page" || it.kind === "note" || it.kind === "tile" ? { label: "Open", run: () => openPage(target) } : undefined);
  };
  const forever = async (it: ItemRow) => {
    const inside = it.kind === "note" || it.kind === "tile" || (it.kind === "page" && it.layout !== "board" && it.layout !== "canvas") ? "" : " and everything in it";
    if (await confirmBox(`Delete “${title(it)}” forever?`, `This ${KIND[it.kind].toLowerCase()}${inside} will be gone from all your devices. This can't be undone.`, "Delete forever")) await purgeItem(it.id);
  };
  return (
    <>
      <div className="view-tools">
        <span className="view-count">Deleted things stay here for {TRASH_DAYS} days, then are removed for good.</span>
        <span className="sp" />
        {list.length > 0 && <button className="btn sm danger" onClick={async () => {
          if (await confirmBox("Empty the Trash?", `All ${list.length} item${list.length === 1 ? "" : "s"} will be deleted forever from all your devices. This can't be undone.`, "Empty Trash")) await emptyTrash();
        }}>Empty Trash</button>}
      </div>
      {list.length === 0 ? <Empty>The Trash is empty.</Empty> : (
        <ul className="view-list">
          {list.map((it) => (
            <li key={it.id} className="view-row">
              <span className="view-open static">
                <ItemMark item={it} fallback={<span className="pg-ic">{it.kind === "tile" || it.layout === "canvas" ? <CanvasIcon /> : it.kind === "note" || it.layout === "board" ? <BoardIcon /> : it.kind === "page" ? Icon.page() : it.kind === "notebook" ? Icon.book() : Icon.tab()}</span>} />
                <span className="view-main"><span className="view-title">{title(it)}</span><span className="view-where">{KIND[it.kind]}{where(it) ? ` · from ${where(it)}` : ""}</span></span>
                <span className="view-meta">deleted {ago(it.trashedAt!)} · {daysLeft(it.trashedAt!)} days left</span>
              </span>
              <button className="btn sm" onClick={() => restore(it)}>Restore</button>
              <button className="ibtn" aria-label={`Delete ${title(it)} forever`} title="Delete forever" onClick={() => void forever(it)}>{Icon.trash()}</button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export function ViewScreen({ view }: { view: View }) {
  const v = VIEWS.find((x) => x.id === view)!;
  return (
    <div className="view-screen">
      <div className="view-wrap">
        <div className="view-head">
          <span className="view-ic" aria-hidden="true">{v.icon()}</span>
          <h1>{v.label}</h1>
          <span className="sp" />
          <button className="ibtn" aria-label="Close view" title="Back to your page" onClick={() => openView(null)}>{Icon.close()}</button>
        </div>
        {view === "all" && <AllPages />}
        {view === "todo" && <Todo />}
        {view === "favorites" && <Favorites />}
        {view === "unsynced" && <Unsynced />}
        {view === "archive" && <Archive />}
        {view === "trash" && <Trash />}
      </div>
    </div>
  );
}
