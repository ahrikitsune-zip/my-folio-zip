// The main layout: sidebar · breadcrumb + section tabs + page · pages panel.
import { useEffect, useState } from "react";
import { getState, isShown, unarchiveItem, useApp, canGo, children, getItem, goHistory, openSection, path, updateItem, type ItemRow } from "../lib/store";
import { sectionPalette, solid } from "../lib/themes";
import { setPrefs, usePrefs, getPrefs, type PanelMode } from "../lib/prefs";
import { Sidebar, deleteItem, newSection, notebookMenu } from "./Sidebar";
import { PagesPanel } from "./Pages";
import { PageView } from "./PageView";
import { Settings } from "./Settings";
import { Help } from "./Help";
import { VIEWS, ViewScreen } from "./Views";
import { SearchDialog } from "./Search";
import { ImageViewerHost } from "./ImageViewer";
import { MarkupHost } from "./Markup";
import { PenHost } from "./ink/PenHost";
import { ExtrasHost } from "./Extras";
import { pageLook, pageMenu } from "./PageMenu";
import { pageDecor } from "./Cover";
import { archive, chooseSectionTemplate, duplicate, moveTo } from "./Organize";
import { newPage } from "./Pages";
import { Icon } from "./icons";
import { ItemMark, pickIcon } from "./IconPicker";
import { Sortable, SortableList, moveBy } from "./sortable";
import { ask, openMenu, openMenuAt, type MenuItem } from "./overlays";

const useNarrow = () => {
  const [narrow, setNarrow] = useState(() => matchMedia("(max-width: 820px)").matches);
  useEffect(() => {
    const m = matchMedia("(max-width: 820px)");
    const on = () => setNarrow(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return narrow;
};

function sectionMenu(sec: ItemRow, siblings: string[] = []): MenuItem[] {
  const i = siblings.indexOf(sec.id);
  return [
    ...(i > 0 ? [{ label: "Move left", onSelect: () => moveBy(siblings, sec.id, -1) }] : []),
    ...(i >= 0 && i < siblings.length - 1 ? [{ label: "Move right", onSelect: () => moveBy(siblings, sec.id, 1) }] : []),
    { label: "Rename or change color…", separatorBefore: i >= 0 && siblings.length > 1, onSelect: async () => { const r = await ask("Section", sec.title, "Save", solid(sec.color)); if (r) await updateItem(sec.id, { title: r.text, color: r.color }); } },
    { label: "Icon or image…", onSelect: () => pickIcon(sec) },
    { label: "New pages start from…", onSelect: () => chooseSectionTemplate(sec.id) },
    { label: "Move to…", separatorBefore: true, onSelect: () => moveTo(sec) },
    { label: "Duplicate", onSelect: () => void duplicate(sec) },
    { label: "Archive", onSelect: () => void archive(sec) },
    { label: "Delete", danger: true, separatorBefore: true, onSelect: () => void deleteItem(sec) }
  ];
}

function Tabs({ notebookId }: { notebookId: string }) {
  const app = useApp();
  const secs = children(notebookId, "section", app);
  const ids = secs.map((x) => x.id);
  return (
    <div className="tabs" role="tablist" aria-label="Sections">
      <SortableList ids={ids} axis="x">
        {secs.map((sec) => {
          const c = sectionPalette(sec.color);
          const on = app.nav.sectionId === sec.id;
          return (
            <Sortable key={sec.id} id={sec.id}>
              {({ ref, style, dragProps, dragging }) => (
                <button ref={ref} {...dragProps} role="tab" aria-selected={on} className={`tab${on ? " on" : ""}${dragging ? " dragging" : ""}`}
                  title="Drag to reorder"
                  style={{ ...style, "--c-bg": c.bg, "--c-fg": c.fg, "--c-dbg": c.dbg, "--c-dfg": c.dfg, "--c-bar": c.bar, "--c-dbar": c.dbar } as React.CSSProperties}
                  onClick={() => openSection(sec.id)} onDoubleClick={() => { const m = sectionMenu(sec); m.find((x) => x.label.startsWith("Rename"))!.onSelect(); }}
                  onContextMenu={(e) => openMenu(e, sectionMenu(sec, ids))}>
                  {sec.emoji || sec.image ? <ItemMark item={sec} fallback={null} /> : on && <span className="tab-dot" aria-hidden="true" />}
                  {sec.title}
                </button>
              )}
            </Sortable>
          );
        })}
      </SortableList>
      <button className="tab add" aria-label="New section" title="New section" onClick={() => void newSection(notebookId)}>{Icon.plus()}</button>
    </div>
  );
}

function Strip({ side, mode, onPeek }: { side: "left" | "right"; mode: PanelMode; onPeek: () => void }) {
  return (
    <div className={`strip strip-${side}`} onMouseEnter={mode === "unpinned" ? onPeek : undefined}>
      <button className="ibtn boxed" aria-label={side === "left" ? "Show notebooks" : "Show pages"} title={side === "left" ? "Show notebooks (Ctrl+\\)" : "Show pages (Ctrl+])"}
        onClick={() => setPrefs({ [side]: "pinned" })}>
        {side === "left" ? Icon.panelLeft() : Icon.panelRight()}
      </button>
    </div>
  );
}

/** New flowing page in the section you're in (Ctrl+Alt+N). */
function addNewPage() {
  const sec = getItem(getState().nav.sectionId);
  if (sec) void newPage(sec.id);
}

const STD = { left: 260, right: 250 };
const LIMIT = { left: [200, 480], right: [200, 440] } as const;
const MAIN_MIN = 420;

/** The grab edge of a pinned side panel. Drag it, use ←/→ when it has focus, or double-click for the standard width. */
function Resizer({ side, width, offset }: { side: "left" | "right"; width: number; offset: number }) {
  const [on, setOn] = useState(false);
  const key = side === "left" ? "leftW" : "rightW";
  const clamp = (w: number) => {
    const other = side === "left" ? (getPrefs().right === "pinned" ? getPrefs().rightW ?? STD.right : 48) : (getPrefs().left === "pinned" ? getPrefs().leftW ?? STD.left : 52);
    const room = innerWidth - other - offset - MAIN_MIN;
    return Math.round(Math.max(LIMIT[side][0], Math.min(LIMIT[side][1], room, w)));
  };
  const down = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const x0 = e.clientX, w0 = width;
    setOn(true);
    document.body.classList.add("resizing");
    const mv = (ev: PointerEvent) => setPrefs({ [key]: clamp(w0 + (side === "left" ? ev.clientX - x0 : x0 - ev.clientX)) });
    const up = () => { setOn(false); document.body.classList.remove("resizing"); removeEventListener("pointermove", mv); removeEventListener("pointerup", up); removeEventListener("pointercancel", up); };
    addEventListener("pointermove", mv); addEventListener("pointerup", up); addEventListener("pointercancel", up);
  };
  const label = side === "left" ? "Resize the notebooks panel" : "Resize the pages panel";
  return (
    <div className={`resizer${on ? " on" : ""}`} role="separator" aria-orientation="vertical" aria-label={label} title={`${label} (double-click for the standard width)`}
      aria-valuenow={width} aria-valuemin={LIMIT[side][0]} aria-valuemax={LIMIT[side][1]} tabIndex={0}
      style={side === "left" ? { left: width - 5 } : { right: width + offset - 4 }}
      onPointerDown={down} onDoubleClick={() => setPrefs({ [key]: undefined })}
      onKeyDown={(e) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        const step = (e.shiftKey ? 40 : 10) * (e.key === "ArrowRight" ? 1 : -1) * (side === "left" ? 1 : -1);
        setPrefs({ [key]: clamp(width + step) });
      }} />
  );
}

export function Shell() {
  const app = useApp();
  const prefs = usePrefs();
  const narrow = useNarrow();
  const [peek, setPeek] = useState<null | "left" | "right">(null);
  const [drawer, setDrawer] = useState<null | "left" | "right">(null);
  const [settings, setSettings] = useState(false);
  const [help, setHelp] = useState(false);
  const [searching, setSearching] = useState(false);
  const [focus, setFocus] = useState(false);
  useEffect(() => {
    if (!focus) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector(".scrim, .menu, .viewer")) setFocus(false); };
    addEventListener("keydown", esc);
    return () => removeEventListener("keydown", esc);
  }, [focus]);
  useEffect(() => {
    const open = () => setSearching(true);
    addEventListener("folio:search", open);
    return () => removeEventListener("folio:search", open);
  }, []);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      // Alt+← / Alt+→: back and forward through the pages you opened.
      if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        const t = e.target as HTMLElement;
        // Leave word-jumping alone in text fields (and in the page on a Mac, where Option+← moves by word).
        if (t.closest?.("input, textarea") || (/Mac|iPhone|iPad/.test(navigator.platform) && t.isContentEditable)) return;
        e.preventDefault(); goHistory(e.key === "ArrowLeft" ? -1 : 1); return;
      }
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.shiftKey && e.key.toLowerCase() === "f") { e.preventDefault(); setFocus((f) => !f); return; }
      if (e.key === "/") { e.preventDefault(); setHelp((h) => !h); return; }
      if (e.key.toLowerCase() === "k" && !e.altKey) { e.preventDefault(); setSearching((v) => !v); return; }
      if (e.altKey && (e.key.toLowerCase() === "n" || e.code === "KeyN")) { e.preventDefault(); addNewPage(); return; }
      if (e.key === "\\" || e.key === "]") {
        e.preventDefault();
        const side = e.key === "\\" ? "left" : "right";
        if (matchMedia("(max-width: 820px)").matches) return setDrawer((d) => (d === side ? null : side));
        setPrefs({ [side]: getPrefs()[side] === "pinned" ? "hidden" : "pinned" });
      }
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, []);
  useEffect(() => { if (!narrow) setDrawer(null); }, [narrow]);

  const nbPath = path(app.nav.notebookId, app);
  const nb = getItem(app.nav.notebookId, app);
  const page = getItem(app.nav.pageId, app);
  const look = pageLook(page);
  const decor = pageDecor(page);
  const left = narrow ? "hidden" : prefs.left;
  const right = narrow ? "hidden" : prefs.right;
  const extrasPad = !narrow && !focus && prefs.extras?.length ? 46 : 0;
  const lw = prefs.leftW ?? STD.left, rw = prefs.rightW ?? STD.right;

  return (
    <div className={`shell${focus ? " focus" : ""}${extrasPad ? " has-extras" : ""}`} data-left={focus ? "hidden" : left} data-right={focus ? "hidden" : right}
      style={{ "--lw": `${lw}px`, "--rw": `${rw}px` } as React.CSSProperties}>
      {!narrow && !focus && left === "pinned" && <Resizer side="left" width={lw} offset={extrasPad} />}
      {!narrow && !focus && right === "pinned" && <Resizer side="right" width={rw} offset={extrasPad} />}
      {!narrow && (left === "pinned" ? <Sidebar mode="pinned" onNavigate={() => {}} onSettings={() => setSettings(true)} /> : <Strip side="left" mode={left} onPeek={() => setPeek("left")} />)}

      <main className="main">
        <header className="topbar">
          {narrow && <button className="ibtn big" aria-label="Open notebooks" onClick={() => setDrawer("left")}>{Icon.menu()}</button>}
          <button className={`ibtn nav-btn${narrow ? " big" : ""}`} aria-label="Back" title="Back (Alt+←)" disabled={!canGo(-1, app)} onClick={() => goHistory(-1)}>{Icon.back()}</button>
          {!narrow && <button className="ibtn nav-btn" aria-label="Forward" title="Forward (Alt+→)" disabled={!canGo(1, app)} onClick={() => goHistory(1)}>{Icon.forward()}</button>}
          <nav className="crumbs" aria-label="Where you are">
            {app.view ? <span className="cur">{VIEWS.find((v) => v.id === app.view)!.label}</span> : nbPath.map((p, i) => (
              <span key={p.id} className={i === nbPath.length - 1 ? "cur" : ""}>
                {i > 0 && <span className="slash" aria-hidden="true">/</span>}
                {i === nbPath.length - 1 && nb ? (
                  <button className="crumb-btn" onClick={(e) => openMenuAt(e.currentTarget, notebookMenu(nb))}><ItemMark item={p} fallback={null} />{p.title}</button>
                ) : p.title}
              </span>
            ))}
          </nav>
          <span className="sp" />
          {narrow
            ? <button className="ibtn big" aria-label="Search everything" onClick={() => setSearching(true)}>{Icon.search()}</button>
            : <button className="search-btn" aria-label="Search everything" onClick={() => setSearching(true)}>{Icon.search()}<span>Search</span><kbd>{/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘K" : "Ctrl K"}</kbd></button>}
          {!narrow && app.nav.sectionId && <button className="ibtn" aria-label="New page" title="New page (Ctrl+Alt+N)" onClick={addNewPage}>{Icon.newPage()}</button>}
          {!app.view && page && (
            <button className={`ibtn${narrow ? " big" : ""}`} aria-label="Page menu" title="Page font, info, focus mode, print…"
              onClick={(e) => openMenuAt(e.currentTarget, pageMenu(page, () => setFocus(true)))}>{Icon.more()}</button>
          )}
          {!app.view && page && !narrow && (
            <button className={`ibtn star-btn${page.favorite ? " on" : ""}${narrow ? " big" : ""}`} aria-pressed={!!page.favorite}
              aria-label={page.favorite ? "Remove from favorites" : "Add to favorites"} title={page.favorite ? "Remove from favorites" : "Add to favorites"}
              onClick={() => void updateItem(page.id, { favorite: !page.favorite })}>{Icon.star(!!page.favorite)}</button>
          )}
          {!narrow && <button className={`ibtn help-btn`} aria-label="Help and tips" title="Help & tips (Ctrl+/)" onClick={() => setHelp(true)}>{Icon.help()}</button>}
          {narrow && <button className="ibtn big" aria-label="Open pages" onClick={() => setDrawer("right")}>{Icon.page()}</button>}
        </header>
        {app.view ? <ViewScreen view={app.view} /> : (
          <>
            {app.nav.notebookId ? <Tabs notebookId={app.nav.notebookId} /> : <div className="tabs" />}
            {page && !isShown(page.id, app) && (
              <div className="archived-note">This page is in the Archive. <button onClick={() => { let cur = getItem(page.id); while (cur) { if (cur.archivedAt) void unarchiveItem(cur.id); cur = getItem(cur.parentId); } }}>Unarchive</button></div>
            )}
            <div className={`page-wrap font-${look.font} size-${look.size}${decor.bg ? " has-bg" : ""}`} style={decor.bg ? ({ "--page-bg": decor.bg, "--page-fg": "#26303C", "--page-muted": "#5E6B7A" } as React.CSSProperties) : undefined}><PageView /></div>
          </>
        )}
      </main>

      {!narrow && (right === "pinned" ? <PagesPanel mode="pinned" onNavigate={() => {}} /> : <Strip side="right" mode={right} onPeek={() => setPeek("right")} />)}

      {/* Unpinned panels slide over the page while the pointer is on them. */}
      {!narrow && peek === "left" && left === "unpinned" && (
        <div className="peek peek-left" onMouseLeave={() => setPeek(null)}>
          <Sidebar mode="unpinned" onNavigate={() => setPeek(null)} onSettings={() => { setPeek(null); setSettings(true); }} />
        </div>
      )}
      {!narrow && peek === "right" && right === "unpinned" && (
        <div className="peek peek-right" onMouseLeave={() => setPeek(null)}>
          <PagesPanel mode="unpinned" onNavigate={() => setPeek(null)} />
        </div>
      )}

      {/* Phone: panels open as drawers. */}
      {narrow && drawer && (
        <div className="drawer-scrim" onPointerDown={(e) => { if (e.target === e.currentTarget) setDrawer(null); }}>
          <div className={`drawer drawer-${drawer}`}>
            <button className="ibtn drawer-x" aria-label="Close" onClick={() => setDrawer(null)}>{Icon.close()}</button>
            {drawer === "left"
              ? <Sidebar mode="pinned" onNavigate={() => setDrawer(null)} onSettings={() => { setDrawer(null); setSettings(true); }} onHelp={() => { setDrawer(null); setHelp(true); }} />
              : <PagesPanel mode="pinned" onNavigate={() => setDrawer(null)} />}
          </div>
        </div>
      )}

      {settings && <Settings onClose={() => setSettings(false)} />}
      {help && <Help onClose={() => setHelp(false)} />}
      {focus && <button className="focus-exit" onClick={() => setFocus(false)}>Exit focus <kbd>Esc</kbd></button>}
      {searching && <SearchDialog onClose={() => setSearching(false)} />}
      <ImageViewerHost />
      <MarkupHost />
      <PenHost />
      <ExtrasHost narrow={narrow} />
    </div>
  );
}
