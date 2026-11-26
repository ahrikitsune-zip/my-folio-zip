// Right panel: the pages of the open section, with one level of sub-pages.
// Pinned pages sit in a collapsible group on top; the rest follow the section's sort
// (your own drag order by default).
import { useApp, createItem, getItem, openPage, sortedPages, updateItem, type ItemRow } from "../lib/store";
import type { Item } from "../lib/model";
import { getPrefs, setPrefs, usePrefs, type PanelMode } from "../lib/prefs";
import { Caret, Icon } from "./icons";
import { ItemMark, pickIcon } from "./IconPicker";
import { PanelButtons, deleteItem, focusTitle } from "./Sidebar";
import { ask, openMenu, openMenuAt, type MenuItem } from "./overlays";
import { Sortable, SortableList, moveBy } from "./sortable";
import { BoardIcon } from "./Board";
import { archive, copyTo, duplicate, moveTo, openHistory, openTemplates, pageFromTemplate, saveTemplate, sectionTemplate } from "./Organize";
import { CanvasIcon } from "./Canvas";

type Sort = NonNullable<Item["pageSort"]>;
const SORTS: { id: Sort; label: string }[] = [
  { id: "manual", label: "My order (drag to arrange)" },
  { id: "edited", label: "Last edited" },
  { id: "created", label: "Date created" },
  { id: "title", label: "Title A–Z" }
];

export async function newPage(sectionId: string, parentPageId?: string, layout: "flowing" | "board" | "canvas" = "flowing", blank = false) {
  // A section can have a template its new pages start from.
  const tpl = layout === "flowing" && !parentPageId && !blank ? sectionTemplate(sectionId) : null;
  if (tpl) { await pageFromTemplate(sectionId, tpl); return; }
  const id = await createItem("page", parentPageId ?? sectionId, layout === "board" ? "Sticky board" : layout === "canvas" ? "Canvas" : "", { layout });
  openPage(id);
  if (layout !== "flowing") setTimeout(() => { const t = document.querySelector(".board-title") as HTMLInputElement | null; t?.focus(); t?.select(); }, 40);
  else focusTitle();
}

/** The page types you can add. The type is picked once, when the page is made. */
const pageTypes = (sectionId: string, parentPageId: string | undefined, then: () => void): MenuItem[] => [
  { label: "Flowing page", hint: "text", onSelect: () => { then(); void newPage(sectionId, parentPageId, "flowing", true); } },
  { label: "Sticky board", hint: "notes", onSelect: () => { then(); void newPage(sectionId, parentPageId, "board"); } },
  { label: "Canvas page", hint: "tiles", onSelect: () => { then(); void newPage(sectionId, parentPageId, "canvas"); } },
  ...(!parentPageId ? [{ label: "From a template…", separatorBefore: true, onSelect: () => { then(); openTemplates(sectionId); } }] : [])
];

function pageMenu(p: ItemRow, sectionId: string, siblings: string[], manual: boolean, onNavigate: () => void): MenuItem[] {
  const isSub = getItem(p.parentId)?.kind === "page";
  const i = siblings.indexOf(p.id);
  const moves: MenuItem[] = manual ? [
    ...(i > 0 ? [{ label: "Move up", onSelect: () => moveBy(siblings, p.id, -1) }] : []),
    ...(i >= 0 && i < siblings.length - 1 ? [{ label: "Move down", onSelect: () => moveBy(siblings, p.id, 1) }] : [])
  ] : [];
  return [
    ...(!isSub ? [{ label: "Add sub-page", onSelect: () => { onNavigate(); void newPage(sectionId, p.id); } },
      { label: "Add sub-page of type", onSelect: () => {}, sub: pageTypes(sectionId, p.id, onNavigate) }] : []),
    { label: "Rename…", onSelect: async () => { const r = await ask("Rename page", p.title || "Untitled page"); if (r) await updateItem(p.id, { title: r.text }); } },
    { label: "Icon or image…", onSelect: () => pickIcon(p) },
    { label: p.pinned ? "Unpin" : "Pin to top", onSelect: () => void updateItem(p.id, { pinned: !p.pinned }) },
    { label: p.favorite ? "Remove from favorites" : "Add to favorites", onSelect: () => void updateItem(p.id, { favorite: !p.favorite }) },
    ...moves.map((m, k) => (k === 0 ? { ...m, separatorBefore: true } : m)),
    { label: "Move to…", separatorBefore: true, onSelect: () => moveTo(p) },
    { label: "Copy to…", onSelect: () => copyTo(p) },
    { label: "Duplicate", onSelect: () => void duplicate(p) },
    { label: "Page history…", onSelect: () => openHistory(p.id) },
    ...(!p.layout || p.layout === "flowing" ? [{ label: "Save as template…", onSelect: () => void saveTemplate(p) }] : []),
    { label: "Archive", onSelect: () => void archive(p) },
    { label: "Delete", danger: true, separatorBefore: true, onSelect: () => void deleteItem(p) }
  ];
}

function PageRow({ p, sub, sectionId, siblings, manual, current, onOpen, onNavigate }: {
  p: ItemRow; sub?: boolean; sectionId: string; siblings: string[]; manual: boolean; current: boolean; onOpen: () => void; onNavigate: () => void;
}) {
  const menu = () => pageMenu(p, sectionId, siblings, manual, onNavigate);
  return (
    <Sortable id={p.id}>
      {({ ref, style, dragProps, dragging }) => (
        <div ref={ref} style={style} className={`row-item page-row${sub ? " sub" : ""}${current ? " on" : ""}${dragging ? " dragging" : ""}`}
          onContextMenu={(e) => openMenu(e, menu())}>
          <button className="lbl" {...(manual ? dragProps : {})} onClick={onOpen} aria-current={current ? "page" : undefined}
            title={manual ? "Drag to reorder" : undefined}>
            {(p.emoji || p.image) ? <ItemMark item={p} fallback={null} /> : p.layout === "board" ? <span className="pg-ic board-ic" title="Sticky board"><BoardIcon /></span> : p.layout === "canvas" ? <span className="pg-ic board-ic" title="Canvas page"><CanvasIcon /></span> : null}
            <span className="txt">{p.title || "Untitled page"}</span>
            {p.pinned && sub && <span className="pin-mark" aria-label="Pinned">{Icon.pin(true)}</span>}
          </button>
          <button className="ibtn more" aria-label={`More for ${p.title || "Untitled page"}`} onClick={(e) => openMenuAt(e.currentTarget, menu())}>{Icon.more()}</button>
        </div>
      )}
    </Sortable>
  );
}

export function PagesPanel({ mode, onNavigate }: { mode: PanelMode; onNavigate: () => void }) {
  const app = useApp();
  const prefs = usePrefs();
  const sectionId = app.nav.sectionId;
  const section = getItem(sectionId, app);
  const sort: Sort = section?.pageSort ?? "manual";
  const manual = sort === "manual";
  const all = sectionId ? sortedPages(sectionId, sort, app) : [];
  const pinned = all.filter((p) => p.pinned);
  const rest = all.filter((p) => !p.pinned);
  const pinnedOpen = !prefs.collapsed.includes("pinned-pages");
  const open = (id: string) => { openPage(id); onNavigate(); };

  const sortMenu = (el: HTMLElement) => openMenuAt(el, SORTS.map((o) => ({
    label: (o.id === sort ? "✓ " : "    ") + o.label,
    onSelect: () => { if (sectionId) void updateItem(sectionId, { pageSort: o.id }); }
  })));

  const group = (list: ItemRow[]) => {
    const ids = list.map((p) => p.id);
    return (
      <SortableList ids={ids} axis="y" disabled={!manual}>
        {list.map((p) => {
          const subs = sortedPages(p.id, sort, app);
          const subIds = subs.map((x) => x.id);
          return (
            <div key={p.id}>
              <PageRow p={p} sectionId={sectionId!} siblings={ids} manual={manual} current={app.nav.pageId === p.id} onOpen={() => open(p.id)} onNavigate={onNavigate} />
              {subs.length > 0 && (
                <SortableList ids={subIds} axis="y" disabled={!manual}>
                  {subs.map((sp) => <PageRow key={sp.id} p={sp} sub sectionId={sectionId!} siblings={subIds} manual={manual} current={app.nav.pageId === sp.id} onOpen={() => open(sp.id)} onNavigate={onNavigate} />)}
                </SortableList>
              )}
            </div>
          );
        })}
      </SortableList>
    );
  };

  return (
    <aside className={`pages panel-${mode}`} aria-label="Pages">
      <div className="pages-head">
        <h2 className="sec-h">Pages</h2>
        <span className="sp" />
        {sectionId && (
          <button className="ibtn" aria-label="Sort pages" title={`Sorted by: ${SORTS.find((o) => o.id === sort)!.label}`} onClick={(e) => sortMenu(e.currentTarget)}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4" /></svg>
          </button>
        )}
        <PanelButtons side="right" mode={mode} />
      </div>
      {sectionId ? (
        <div className="pages-scroll">
          <div className="add-split">
            <button className="add-row accent" onClick={() => { onNavigate(); void newPage(sectionId); }}>{Icon.plus()} Add page</button>
            <button className="ibtn" aria-label="Add a page of another type" title="Add a sticky board, a canvas page or a flowing page"
              onClick={(e) => openMenuAt(e.currentTarget, pageTypes(sectionId, undefined, onNavigate))}><Caret open={false} /></button>
          </div>
          {pinned.length > 0 && (
            <>
              <button className="pinned-h" aria-expanded={pinnedOpen}
                onClick={() => { const c = getPrefs().collapsed; setPrefs({ collapsed: pinnedOpen ? [...c, "pinned-pages"] : c.filter((x) => x !== "pinned-pages") }); }}>
                <span className="pin-mark">{Icon.pin(true)}</span>Pinned <span className="n">{pinned.length}</span><span className="sp" /><Caret open={pinnedOpen} />
              </button>
              {pinnedOpen && group(pinned)}
              {rest.length > 0 && <div className="pages-div" />}
            </>
          )}
          {group(rest)}
          {!manual && <p className="sort-note">Sorted by {({ edited: "last edited", created: "date created", title: "title (A–Z)" } as Record<string, string>)[sort]}. To drag pages, choose “My order” in the ↑↓ menu.</p>}
          {all.length === 0 && <p className="empty">No pages in this section yet.</p>}
        </div>
      ) : (
        <p className="empty">Pick or create a section to see its pages.</p>
      )}
    </aside>
  );
}
