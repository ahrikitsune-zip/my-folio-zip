// Right panel: the pages of the open section, with one level of sub-pages.
import { useApp, children, createItem, getItem, openPage, updateItem, type ItemRow } from "../lib/store";
import type { PanelMode } from "../lib/prefs";
import { Icon } from "./icons";
import { ItemMark, pickIcon } from "./IconPicker";
import { PanelButtons, deleteItem, focusTitle } from "./Sidebar";
import { ask, openMenu, openMenuAt, type MenuItem } from "./overlays";

export async function newPage(sectionId: string, parentPageId?: string) {
  const id = await createItem("page", parentPageId ?? sectionId, "", { layout: "flowing" });
  openPage(id);
  focusTitle();
}

function pageMenu(p: ItemRow, sectionId: string): MenuItem[] {
  const isSub = getItem(p.parentId)?.kind === "page";
  return [
    ...(!isSub ? [{ label: "Add sub-page", onSelect: () => void newPage(sectionId, p.id) }] : []),
    { label: "Rename…", onSelect: async () => { const r = await ask("Rename page", p.title || "Untitled page"); if (r) await updateItem(p.id, { title: r.text }); } },
    { label: "Icon or image…", onSelect: () => pickIcon(p) },
    { label: p.pinned ? "Unpin" : "Pin", onSelect: () => void updateItem(p.id, { pinned: !p.pinned }) },
    { label: "Delete", danger: true, separatorBefore: true, onSelect: () => void deleteItem(p) }
  ];
}

export function PagesPanel({ mode, onNavigate }: { mode: PanelMode; onNavigate: () => void }) {
  const app = useApp();
  const sectionId = app.nav.sectionId;
  const pages = sectionId ? children(sectionId, "page", app) : [];
  const Row = ({ p, sub }: { p: ItemRow; sub?: boolean }) => (
    <div className={`row-item page-row${sub ? " sub" : ""}${app.nav.pageId === p.id ? " on" : ""}`} onContextMenu={(e) => openMenu(e, pageMenu(p, sectionId!))}>
      <button className="lbl" onClick={() => { openPage(p.id); onNavigate(); }} aria-current={app.nav.pageId === p.id ? "page" : undefined}>
        {(p.emoji || p.image) && <ItemMark item={p} fallback={null} />}
        <span className="txt">{p.title || "Untitled page"}</span>
        {p.pinned && <span className="pin-mark" aria-label="Pinned">{Icon.pin(true)}</span>}
      </button>
      <button className="ibtn more" aria-label={`More for ${p.title || "Untitled page"}`} onClick={(e) => openMenuAt(e.currentTarget, pageMenu(p, sectionId!))}>{Icon.more()}</button>
    </div>
  );
  return (
    <aside className={`pages panel-${mode}`} aria-label="Pages">
      <div className="pages-head">
        <h2 className="sec-h">Pages</h2>
        <span className="sp" />
        <PanelButtons side="right" mode={mode} />
      </div>
      {sectionId ? (
        <div className="pages-scroll">
          <button className="add-row accent" onClick={() => void newPage(sectionId)}>{Icon.plus()} Add page</button>
          {pages.map((p) => (
            <div key={p.id}>
              <Row p={p} />
              {children(p.id, "page", app).map((sp) => <Row key={sp.id} p={sp} sub />)}
            </div>
          ))}
          {pages.length === 0 && <p className="empty">No pages in this section yet.</p>}
        </div>
      ) : (
        <p className="empty">Pick or create a section to see its pages.</p>
      )}
    </aside>
  );
}
