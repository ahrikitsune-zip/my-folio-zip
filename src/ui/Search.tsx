// Search everything (Ctrl+K): titles and text of pages, sticky notes and canvas tiles, plus notebook and section names.
import { useEffect, useMemo, useRef, useState } from "react";
import { getItem, openNotebook, openPage, openSection, path, search, setFind, useApp, type Hit } from "../lib/store";
import { Icon } from "./icons";
import { ItemMark } from "./IconPicker";
import { BoardIcon } from "./Board";
import { CanvasIcon } from "./Canvas";

type Filter = "all" | "pages" | "notes" | "places";
const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "Everything" }, { id: "pages", label: "Pages" }, { id: "notes", label: "Notes & tiles" }, { id: "places", label: "Notebooks & sections" }
];
const KIND: Record<string, string> = { notebook: "Notebook", section: "Section", page: "Page", note: "Sticky note", tile: "Canvas tile" };

function icon(h: Hit) {
  const it = h.item;
  if (it.kind === "note") return <BoardIcon />;
  if (it.kind === "tile") return <CanvasIcon />;
  if (it.kind === "notebook") return Icon.book();
  if (it.kind === "section") return Icon.tab();
  if (it.layout === "board") return <BoardIcon />;
  if (it.layout === "canvas") return <CanvasIcon />;
  return Icon.page();
}

export function openHit(h: Hit, q: string) {
  const it = h.item;
  if (it.kind === "notebook") return openNotebook(it.id);
  if (it.kind === "section") return openSection(it.id);
  setFind({ target: it.id, q });
  openPage(h.open);
}

export function SearchDialog({ onClose }: { onClose: () => void }) {
  const app = useApp();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sel, setSel] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const hits = useMemo(() => search(q, app).filter((h) => {
    const k = h.item.kind;
    return filter === "all" || (filter === "pages" && k === "page") || (filter === "notes" && (k === "note" || k === "tile")) || (filter === "places" && (k === "notebook" || k === "section"));
  }), [q, app, filter]);
  useEffect(() => setSel(0), [q, filter]);
  useEffect(() => { list.current?.querySelector(`[data-i="${sel}"]`)?.scrollIntoView({ block: "nearest" }); }, [sel]);

  const go = (h: Hit | undefined) => { if (!h) return; onClose(); openHit(h, q.trim()); };
  const where = (h: Hit) => {
    const p = path(h.item.kind === "note" || h.item.kind === "tile" ? h.item.parentId : h.item.parentId, app);
    return p.map((x) => x.title || "Untitled").join(" › ");
  };

  return (
    <div className="scrim search-scrim" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); onClose(); } }}>
      <div className="modal search" role="dialog" aria-modal="true" aria-label="Search everything">
        <div className="search-box">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input autoFocus type="text" autoComplete="off" spellCheck={false} placeholder="Search everything" aria-label="Search everything" value={q} onChange={(e) => setQ(e.target.value)}
            role="combobox" aria-expanded={hits.length > 0} aria-controls="search-results" aria-activedescendant={hits.length ? `sr-${sel}` : undefined}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setSel((i) => Math.min(i + 1, hits.length - 1)); }
              else if (e.key === "ArrowUp") { e.preventDefault(); setSel((i) => Math.max(i - 1, 0)); }
              else if (e.key === "Enter") { e.preventDefault(); go(hits[sel]); }
              else if (e.key === "Escape") { e.preventDefault(); onClose(); }
            }} />
          <kbd className="search-kbd">Esc</kbd>
        </div>
        <div className="search-filters" role="group" aria-label="Show">
          {FILTERS.map((f) => <button key={f.id} className={filter === f.id ? "on" : ""} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>{f.label}</button>)}
        </div>
        {q.trim() ? (
          hits.length ? (
            <ul id="search-results" ref={list} className="search-list" role="listbox" aria-label="Results">
              {hits.map((h, i) => {
                const board = h.item.kind === "note" || h.item.kind === "tile" ? getItem(h.item.parentId, app) : undefined;
                return (
                  <li key={h.item.id} id={`sr-${i}`} data-i={i} role="option" aria-selected={i === sel} className={i === sel ? "on" : ""}
                    onMouseMove={() => setSel(i)} onClick={() => go(h)}>
                    <span className="sr-ic">{h.item.emoji || h.item.image ? <ItemMark item={h.item} fallback={null} /> : icon(h)}</span>
                    <span className="sr-main">
                      <span className="sr-title">{board ? `${board.title || "Untitled"} · ` : ""}{h.title}</span>
                      {h.snippet && <span className="sr-snip">{h.snippet[0]}<mark>{h.snippet[1]}</mark>{h.snippet[2]}</span>}
                      <span className="sr-where">{KIND[h.item.kind]}{where(h) ? ` · ${where(h)}` : ""}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : <p className="search-empty">Nothing found for “{q.trim()}”.</p>
        ) : <p className="search-empty">Type to search titles and text in all your notebooks. <kbd>↑</kbd> <kbd>↓</kbd> to choose, <kbd>Enter</kbd> to open.</p>}
      </div>
    </div>
  );
}
