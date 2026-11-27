// Left panel: smart views, Pinned, Recent, and the notebook tree (notebooks inside notebooks).
import { ExtrasList } from "./Extras";
import { useApp, children, createItem, getItem, isShown, items, openNotebook, openPage, openView, path, reconnect, sharedState, trashItem, restoreItem, updateItem, todos, trashed, unsyncedItems, docTitle, TRASH_DAYS, type ItemRow, type View } from "../lib/store";
import { VIEWS } from "./Views";
import { archive, duplicate, moveTo } from "./Organize";
import { BoardIcon } from "./Board";
import { CanvasIcon } from "./Canvas";
import { NOTEBOOK_COLORS } from "../lib/model";
import { sectionPresets } from "../lib/themes";
import { getPrefs, setPrefs, usePrefs, type PanelMode } from "../lib/prefs";
import { Caret, Icon, Logo } from "./icons";
import { ItemMark, pickIcon } from "./IconPicker";
import { ask, confirmBox, openMenu, openMenuAt, showToast, type MenuItem } from "./overlays";

export async function newNotebook(parentId: string | null) {
  const r = await ask(parentId ? "New notebook inside" : "New notebook", "", "Create", NOTEBOOK_COLORS[0]);
  if (!r) return;
  const id = await createItem("notebook", parentId, r.text, { color: r.color });
  const sec = await createItem("section", id, "Notes", { color: "0" });
  if (parentId) setPrefs({ collapsed: getPrefs().collapsed.filter((c) => c !== parentId) });
  const pg = await createItem("page", sec, "", { layout: "flowing" });
  openPage(pg);
  focusTitle();
}
export const focusTitle = () => setTimeout(() => (document.querySelector(".page-title") as HTMLTextAreaElement | null)?.focus(), 30);

export async function newSection(notebookId: string) {
  const used = children(notebookId, "section").length;
  const presets = sectionPresets();
  const preset = used % presets.length;
  const r = await ask("New section", "", "Create", presets[preset]);
  if (!r) return;
  // Unchanged preset: store its number so the tab follows the theme. A hand-picked color stays as it is.
  const color = r.color?.toUpperCase() === presets[preset].toUpperCase() ? String(preset) : r.color;
  const sec = await createItem("section", notebookId, r.text, { color });
  const pg = await createItem("page", sec, "", { layout: "flowing" });
  openPage(pg);
  focusTitle();
}

export async function deleteItem(it: ItemRow) {
  const what = it.kind === "notebook" ? "notebook" : it.kind === "section" ? "section" : it.kind === "note" ? "note" : it.kind === "tile" ? "tile" : it.layout === "board" ? "sticky board" : it.layout === "canvas" ? "canvas page" : "page";
  const kids = it.kind === "page" ? children(it.id, "page").length : 0;
  const inside = it.kind === "notebook" || it.kind === "section" || it.layout === "board" || it.layout === "canvas" ? " and everything in it" : it.kind === "note" || it.kind === "tile" ? "" : kids ? ` and its ${kids} sub-page${kids > 1 ? "s" : ""}` : "";
  const name = it.kind === "note" ? (docTitle(it.id).slice(0, 40) || "Untitled note") : it.kind === "tile" ? (it.title || docTitle(it.id).slice(0, 40) || "Untitled tile") : it.title || "Untitled page";
  // Always ask first, so nothing is deleted by a stray click.
  if (!(await confirmBox(`Delete “${name}”?`, `The ${what}${inside} will move to the Trash. You can restore it from there for ${TRASH_DAYS} days.`))) return;
  await trashItem(it.id);
  showToast(`Moved “${name}” to the Trash`, { label: "Undo", run: () => void restoreItem(it.id) });
}

export function notebookMenu(nb: ItemRow): MenuItem[] {
  return [
    { label: "New section", onSelect: () => void newSection(nb.id) },
    { label: "New notebook inside", onSelect: () => void newNotebook(nb.id) },
    { label: "Rename or change color…", separatorBefore: true, onSelect: async () => { const r = await ask("Notebook", nb.title, "Save", nb.color || NOTEBOOK_COLORS[0]); if (r) await updateItem(nb.id, { title: r.text, color: r.color }); } },
    { label: "Icon or image…", onSelect: () => pickIcon(nb) },
    { label: nb.pinned ? "Unpin" : "Pin", onSelect: () => void updateItem(nb.id, { pinned: !nb.pinned }) },
    { label: "Move to…", separatorBefore: true, onSelect: () => moveTo(nb) },
    { label: "Duplicate", onSelect: () => void duplicate(nb) },
    { label: "Archive", onSelect: () => void archive(nb) },
    { label: "Delete", danger: true, separatorBefore: true, onSelect: () => void deleteItem(nb) }
  ];
}

export function PanelButtons({ side, mode }: { side: "left" | "right"; mode: PanelMode }) {
  const pinned = mode === "pinned";
  return (
    <>
      <button className="ibtn hide-m" aria-pressed={pinned} aria-label={pinned ? "Unpin panel (slides out on hover)" : "Pin panel"} title={pinned ? "Unpin" : "Pin"}
        onClick={() => setPrefs({ [side]: pinned ? "unpinned" : "pinned" })} data-on={pinned}>
        {Icon.pin(pinned)}
      </button>
      <button className="ibtn hide-m" aria-label="Hide panel" title={`Hide (${side === "left" ? "Ctrl+\\" : "Ctrl+]"})`} onClick={() => setPrefs({ [side]: "hidden" })}>
        {side === "left" ? Icon.panelLeft() : Icon.panelRight()}
      </button>
    </>
  );
}

function SyncChip() {
  const { sync } = useApp();
  const label: Record<string, string> = {
    local: "This device only", idle: "Synced", syncing: "Syncing…", offline: "Offline — saved here", auth: "Sign in to sync", error: "Sync problem"
  };
  const clickable = sync.status === "auth";
  return (
    <button className={`sync s-${sync.status}`} onClick={clickable ? () => void reconnect() : undefined} disabled={!clickable}
      title={sync.message || (sync.email ? `Google Drive: ${sync.email}` : undefined)}>
      <i aria-hidden="true" />{label[sync.status]}
    </button>
  );
}

function SmartViews({ onNavigate }: { onNavigate: () => void }) {
  const app = useApp();
  const counts: Partial<Record<View, number>> = {
    todo: todos(app).filter((t) => !t.checked && t.text.trim()).length,
    unsynced: app.sync.status === "local" ? 0 : unsyncedItems(app).length,
    trash: trashed(app).length
  };
  return (
    <section className="smart" aria-label="Views">
      {VIEWS.map((v) => (
        <div key={v.id} className={`row-item${app.view === v.id ? " on" : ""}`}>
          <button className="lbl" aria-current={app.view === v.id ? "page" : undefined} onClick={() => { openView(v.id); onNavigate(); }}>
            <span className="view-ic">{v.icon()}</span><span className="txt">{v.label}</span>
            {!!counts[v.id] && <span className={`n${v.id === "unsynced" ? " warn" : ""}`}>{counts[v.id]}</span>}
          </button>
        </div>
      ))}
    </section>
  );
}

export function Sidebar({ mode, onNavigate, onSettings, onHelp }: { mode: PanelMode; onNavigate: () => void; onSettings: () => void; onHelp?: () => void }) {
  const app = useApp();
  const prefs = usePrefs();
  const pinnedItems = items(app).filter((i) => i.pinned && isShown(i.id, app) && i.kind !== "section" && i.kind !== "note" && i.kind !== "tile").sort((a, b) => a.title.localeCompare(b.title));
  const recent = sharedState(app).recent.filter((r) => isShown(r.pageId, app) && getItem(r.pageId, app)?.kind === "page").slice(0, 5);
  const activePath = new Set(path(app.nav.notebookId, app).map((p) => p.id));
  const go = (fn: () => void) => { fn(); onNavigate(); };

  const Tree = ({ parentId, depth }: { parentId: string | null; depth: number }) => (
    <>
      {children(parentId, "notebook", app).map((nb) => {
        const kids = children(nb.id, "notebook", app);
        const open = !prefs.collapsed.includes(nb.id);
        const on = app.nav.notebookId === nb.id;
        return (
          <div key={nb.id} role="treeitem" aria-expanded={kids.length ? open : undefined} aria-selected={on}>
            <div className={`row-item${on ? " on" : activePath.has(nb.id) ? " trail" : ""}`} style={{ paddingLeft: 6 + depth * 16 }}
              onContextMenu={(e) => openMenu(e, notebookMenu(nb))}>
              <button className="caret" aria-label={open ? "Collapse" : "Expand"} tabIndex={kids.length ? 0 : -1} style={{ visibility: kids.length ? "visible" : "hidden" }}
                onClick={() => setPrefs({ collapsed: open ? [...prefs.collapsed, nb.id] : prefs.collapsed.filter((c) => c !== nb.id) })}>
                <Caret open={open} />
              </button>
              <button className="lbl" onClick={() => go(() => openNotebook(nb.id))}>
                <ItemMark item={nb} fallback={<span className="nb-dot" style={{ background: nb.color || NOTEBOOK_COLORS[0] }} />} />
                <span className="txt">{nb.title}</span>
              </button>
              <button className="ibtn more" aria-label={`More for ${nb.title}`} onClick={(e) => openMenuAt(e.currentTarget, notebookMenu(nb))}>{Icon.more()}</button>
            </div>
            {open && kids.length > 0 && <div role="group"><Tree parentId={nb.id} depth={depth + 1} /></div>}
          </div>
        );
      })}
    </>
  );

  return (
    <nav className={`side panel-${mode}`} aria-label="Notebooks">
      <div className="side-head">
        <Logo />
        <b>My Folio</b>
        <span className="sp" />
        <PanelButtons side="left" mode={mode} />
      </div>
      <div className="side-sync"><SyncChip /></div>
      <button className="side-search" onClick={() => { onNavigate(); dispatchEvent(new Event("folio:search")); }}>{Icon.search()}<span>Search everything</span></button>
      <div className="side-scroll">
        <SmartViews onNavigate={onNavigate} />
        {onHelp && <ExtrasList onPick={onNavigate} />}
        {pinnedItems.length > 0 && (
          <section>
            <h2 className="sec-h">Pinned</h2>
            {pinnedItems.map((p) => (
              <div key={p.id} className={`row-item${app.nav.pageId === p.id || app.nav.notebookId === p.id ? " on" : ""}`}>
                <button className="lbl" onClick={() => go(() => (p.kind === "page" ? openPage(p.id) : openNotebook(p.id)))}>
                  <ItemMark item={p} fallback={p.kind === "page" ? <span className="pg-ic">{Icon.page()}</span> : <span className="nb-dot" style={{ background: p.color || NOTEBOOK_COLORS[0] }} />} />
                  <span className="txt">{p.title || "Untitled page"}</span>
                </button>
              </div>
            ))}
          </section>
        )}
        {recent.length > 0 && (
          <section>
            <h2 className="sec-h">Recent</h2>
            {recent.map((r) => {
              const p = getItem(r.pageId, app)!;
              return (
                <div key={r.pageId} className={`row-item${app.nav.pageId === r.pageId ? " on" : ""}`}>
                  <button className="lbl" onClick={() => go(() => openPage(r.pageId))}>
                    <ItemMark item={p} fallback={<span className="pg-ic">{p.layout === "board" ? <BoardIcon /> : p.layout === "canvas" ? <CanvasIcon /> : Icon.page()}</span>} /><span className="txt">{p.title || "Untitled page"}</span>
                  </button>
                </div>
              );
            })}
          </section>
        )}
        <section role="tree" aria-label="Notebooks">
          <h2 className="sec-h">Notebooks
            <button className="ibtn" aria-label="New notebook" title="New notebook" onClick={() => void newNotebook(null)}>{Icon.plus()}</button>
          </h2>
          <Tree parentId={null} depth={0} />
          {children(null, "notebook", app).length === 0 && <p className="empty">No notebooks yet.</p>}
        </section>
        <button className="add-row" onClick={() => void newNotebook(null)}>{Icon.plus()} New notebook</button>
      </div>
      <div className="side-foot">
        <button className="add-row" onClick={onSettings}>{Icon.gear()} Settings</button>
        {onHelp && <button className="add-row" onClick={onHelp}>{Icon.help()} Help &amp; tips</button>}
      </div>
    </nav>
  );
}
