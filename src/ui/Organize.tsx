// Organizing: Move to / Copy to, Duplicate, Archive, Page history, and templates.
import { useMemo, useState } from "react";
import { generateHTML } from "@tiptap/core";
import {
  archiveItem, canMoveInto, children, copyItem, createItem, deviceName, duplicateItem, getItem, history, moveItem, openPage,
  pageDoc, path, restoreVersion, saveAsTemplate, setPageDoc, templates, trashItem, unarchiveItem, updateItem, useApp, type ItemRow
} from "../lib/store";
import type { DocJSON } from "../lib/model";
import { extensions } from "./editor/extensions";
import { ask, confirmBox, openDialog, openMenuAt, showToast } from "./overlays";
import { Caret, Icon } from "./icons";
import { focusTitle } from "./Sidebar";

const KIND: Record<string, string> = { notebook: "notebook", section: "section", page: "page" };
const name = (it: ItemRow) => it.title || (it.kind === "page" ? "Untitled page" : "Untitled");

/* ---------------- Move to / Copy to ---------------- */

/** Where something can go: a page into a section (or under a top-level page), a section into a notebook, a notebook into a notebook or the top. */
function fits(it: ItemRow, target: ItemRow | null) {
  if (it.kind === "notebook") return (target === null || target.kind === "notebook") && canMoveInto(it.id, target?.id ?? null);
  if (it.kind === "section") return target?.kind === "notebook";
  if (it.kind === "page") {
    if (target?.kind === "section") return true;
    // As a sub-page: only under a top-level page, and only if it has no sub-pages itself (one level deep).
    return target?.kind === "page" && target.id !== it.id && getItem(target.parentId)?.kind === "section" && children(it.id, "page").length === 0;
  }
  return false;
}

function Picker({ it, mode, close }: { it: ItemRow; mode: "move" | "copy"; close: () => void }) {
  const app = useApp();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<Set<string>>(() => new Set(path(it.parentId, app).map((p) => p.id)));
  const f = q.trim().toLowerCase();
  const go = async (target: ItemRow | null) => {
    close();
    const label = target ? name(target) : "the top level";
    if (mode === "move") {
      const from = it.parentId;
      await moveItem(it.id, target?.id ?? null);
      showToast(`Moved “${name(it)}” to ${label}`, { label: "Undo", run: () => void moveItem(it.id, from) });
    } else {
      const id = await copyItem(it.id, target?.id ?? null, false);
      showToast(`Copied “${name(it)}” to ${label}`, it.kind === "page" && id ? { label: "Open", run: () => openPage(id) } : undefined);
    }
  };
  // The tree: notebooks → sections → pages, shown as far down as this kind of thing can go.
  const depth = it.kind === "page" ? 3 : it.kind === "section" ? 1 : 1;
  const matches = (x: ItemRow): boolean => !f || name(x).toLowerCase().includes(f) || items(x).some(matches);
  const items = (x: ItemRow | null): ItemRow[] => {
    if (x === null) return children(null, "notebook", app);
    if (x.kind === "notebook") return [...children(x.id, "notebook", app), ...(depth >= 2 || it.kind === "page" ? children(x.id, "section", app) : [])];
    if (x.kind === "section" && it.kind === "page") return children(x.id, "page", app);
    return [];
  };
  const Row = ({ x, level }: { x: ItemRow; level: number }) => {
    if (!matches(x)) return null;
    const kids = items(x);
    const expanded = open.has(x.id) || !!f;
    const ok = fits(it, x);
    const here = x.id === it.parentId;
    return (
      <>
        <div className="mv-row" style={{ paddingLeft: 6 + level * 16 }}>
          <button className="caret" aria-label={expanded ? "Collapse" : "Expand"} style={{ visibility: kids.length ? "visible" : "hidden" }}
            onClick={() => setOpen((s) => { const n = new Set(s); if (n.has(x.id)) n.delete(x.id); else n.add(x.id); return n; })}><Caret open={expanded} /></button>
          <button className={`mv-pick${ok ? "" : " no"}`} disabled={!ok || (mode === "move" && here)} onClick={() => void go(x)}>
            <span className="mv-kind">{x.kind === "notebook" ? Icon.book() : x.kind === "section" ? Icon.tab() : Icon.page()}</span>
            <span className="mv-name">{name(x)}</span>
            {here && <em>here now</em>}
            {ok && x.kind === "page" && <em>as a sub-page</em>}
          </button>
        </div>
        {expanded && kids.map((k) => <Row key={k.id} x={k} level={level + 1} />)}
      </>
    );
  };
  return (
    <div className="mover">
      <h3>{mode === "move" ? "Move" : "Copy"} “{name(it)}” to…</h3>
      <input autoFocus placeholder="Find a notebook, section or page" aria-label="Find a place" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="mv-tree">
        {it.kind === "notebook" && (
          <div className="mv-row"><button className="mv-pick" disabled={mode === "move" && it.parentId === null} onClick={() => void go(null)}><span className="mv-kind">{Icon.home()}</span><span className="mv-name">Top level (no parent notebook)</span></button></div>
        )}
        {children(null, "notebook", app).map((nb) => <Row key={nb.id} x={nb} level={0} />)}
      </div>
      <div className="row end"><button className="btn" onClick={close}>Cancel</button></div>
    </div>
  );
}
export const moveTo = (it: ItemRow) => openDialog(`Move ${KIND[it.kind] ?? ""}`, (close) => <Picker it={it} mode="move" close={close} />);
export const copyTo = (it: ItemRow) => openDialog(`Copy ${KIND[it.kind] ?? ""}`, (close) => <Picker it={it} mode="copy" close={close} />);

export async function duplicate(it: ItemRow) {
  const id = await duplicateItem(it.id);
  if (id && it.kind === "page") openPage(id);
  showToast(`Made a copy of “${name(it)}”`);
}
export async function archive(it: ItemRow) {
  await archiveItem(it.id);
  showToast(`Archived “${name(it)}”`, { label: "Undo", run: () => void unarchiveItem(it.id) });
}

/* ---------------- page history ---------------- */

const html = (doc: DocJSON) => { try { return generateHTML(doc as never, extensions); } catch { return ""; } };
const textLen = (d: DocJSON): number => (d.text?.length ?? 0) + (d.content?.reduce((n, c) => n + textLen(c), 0) ?? 0);

function History({ id, close }: { id: string; close: () => void }) {
  const app = useApp();
  const versions = history(id, app);
  const [sel, setSel] = useState(0);
  const cur = pageDoc(id, app);
  const v = versions[sel];
  const when = (t: number) => new Date(t).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  return (
    <div className="history">
      <h3>Page history</h3>
      {versions.length === 0 ? <p className="muted">No earlier versions yet. My Folio keeps one each time you come back to edit this page after a while (up to 30), and keeps both versions when two devices change it at once.</p> : (
        <div className="hist-body">
          <ul className="hist-list">
            <li className="hist-now"><b>Now</b><span>{textLen(cur).toLocaleString()} characters</span></li>
            {versions.map((x, i) => (
              <li key={x.id}><button className={i === sel ? "on" : ""} onClick={() => setSel(i)}>
                <b>{when(x.at)}</b>
                <span>{deviceName(x.device)}{x.conflict ? " · from a sync conflict" : ""} · {textLen(x.doc).toLocaleString()} characters</span>
              </button></li>
            ))}
          </ul>
          <div className="hist-preview page-body" dangerouslySetInnerHTML={{ __html: html(v.doc) || "<p><em>Empty</em></p>" }} />
        </div>
      )}
      <div className="row end">
        <button className="btn" onClick={close}>Close</button>
        {v && <button className="btn primary" onClick={async () => {
          if (!(await confirmBox("Restore this version?", `The page goes back to how it was on ${when(v.at)}. What it says now is kept in the history, so you can switch back.`, "Restore"))) return;
          await restoreVersion(id, v.doc, v.ink);
          close();
          showToast("Earlier version restored");
        }}>Restore this version</button>}
      </div>
    </div>
  );
}
export const openHistory = (id: string) => openDialog("Page history", (close) => <History id={id} close={close} />);

/* ---------------- templates ---------------- */

const t = (text: string) => ({ type: "text", text });
const h = (level: number, text: string): DocJSON => ({ type: "heading", attrs: { level }, content: [t(text)] });
const p = (text = ""): DocJSON => (text ? { type: "paragraph", content: [t(text)] } : { type: "paragraph" });
const todo = (...items: string[]): DocJSON => ({ type: "taskList", content: items.map((x) => ({ type: "taskItem", attrs: { checked: false }, content: [p(x)] })) });
const bullets = (...items: string[]): DocJSON => ({ type: "bulletList", content: items.map((x) => ({ type: "listItem", content: [p(x)] })) });
const table = (head: string[], rows: number): DocJSON => ({
  type: "table", content: [
    { type: "tableRow", content: head.map((x) => ({ type: "tableHeader", content: [p(x)] })) },
    ...Array.from({ length: rows }, () => ({ type: "tableRow", content: head.map(() => ({ type: "tableCell", content: [p()] })) }))
  ]
});
const doc = (...content: DocJSON[]): DocJSON => ({ type: "doc", content });

export const STARTERS: { id: string; title: string; emoji: string; note: string; doc: DocJSON }[] = [
  { id: "daily", title: "Daily plan", emoji: "🌤️", note: "Top 3, schedule, notes", doc: doc(h(2, "Top 3 today"), todo("", "", ""), h(2, "Schedule"), bullets("Morning: ", "Afternoon: ", "Evening: "), h(2, "Notes"), p(), h(2, "Grateful for"), p()) },
  { id: "meeting", title: "Meeting notes", emoji: "🗓️", note: "Agenda, notes, decisions, actions", doc: doc(p("Date: "), p("With: "), h(2, "Agenda"), bullets(""), h(2, "Notes"), p(), h(2, "Decisions"), bullets(""), h(2, "Action items"), todo("")) },
  { id: "weekly", title: "Weekly review", emoji: "🔁", note: "Wins, lessons, next week", doc: doc(h(2, "Wins this week"), bullets(""), h(2, "What didn't go well"), bullets(""), h(2, "What I learned"), p(), h(2, "Next week's priorities"), todo("", "", ""), h(2, "Habits check"), table(["Habit", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], 3)) },
  { id: "reading", title: "Reading list", emoji: "📚", note: "A table of books with status", doc: doc(p("Books to read, reading now, and finished."), table(["Book", "Author", "Status", "Notes"], 4), h(2, "Favorite quotes"), { type: "blockquote", content: [p()] }) },
  { id: "trip", title: "Trip planner", emoji: "🧳", note: "Dates, packing, plans, budget", doc: doc(p("Dates: "), p("Where to stay: "), h(2, "Before I go"), todo("Book tickets", "Book the place to stay", "Travel insurance"), h(2, "Packing"), todo("Passport", "Chargers", "Rain jacket"), h(2, "Day by day"), { type: "details", attrs: { open: true }, content: [{ type: "detailsSummary", content: [t("Day 1")] }, { type: "detailsContent", content: [p()] }] }, h(2, "Budget"), table(["Item", "Cost"], 4)) }
];

/** Make a page from a starter or one of your templates. */
export async function pageFromTemplate(sectionId: string, tpl: { title: string; doc: DocJSON; emoji?: string; layout?: string; font?: string } | null) {
  const id = await createItem("page", sectionId, "", { layout: "flowing", emoji: tpl?.emoji, font: tpl?.font as never });
  if (tpl) await setPageDoc(id, tpl.doc);
  openPage(id);
  focusTitle();
  return id;
}
/** The template a section's new pages start from, if it has one. */
export function sectionTemplate(sectionId: string) {
  const sec = getItem(sectionId);
  const tid = sec?.templateId;
  if (!tid) return null;
  const starter = STARTERS.find((s) => `starter:${s.id}` === tid);
  if (starter) return { title: starter.title, doc: starter.doc, emoji: starter.emoji };
  const mine = getItem(tid);
  return mine && !mine.trashedAt ? { title: mine.title, doc: pageDoc(tid), emoji: mine.emoji, font: mine.font } : null;
}

function TemplatePicker({ sectionId, close, chooseDefault }: { sectionId: string; close: () => void; chooseDefault?: boolean }) {
  const app = useApp();
  const mine = templates(app);
  const sec = getItem(sectionId, app);
  const current = sec?.templateId ?? null;
  const snippet = (d: DocJSON) => {
    const parts: string[] = [];
    const walk = (n: DocJSON) => { if (n.type === "heading") parts.push((n.content ?? []).map((c) => c.text ?? "").join("")); n.content?.forEach(walk); };
    walk(d);
    return parts.slice(0, 4).join(" · ");
  };
  const pick = (id: string | null, tpl: Parameters<typeof pageFromTemplate>[1]) => {
    close();
    if (chooseDefault) { void updateItem(sectionId, { templateId: id }); showToast(id ? "New pages in this section start from this template" : "New pages in this section start blank"); }
    else void pageFromTemplate(sectionId, tpl);
  };
  const Card = ({ id, title, emoji, note, d, own }: { id: string | null; title: string; emoji?: string; note: string; d: DocJSON | null; own?: ItemRow }) => (
    <div className={`tpl-card${chooseDefault && current === id ? " on" : ""}`}>
      <button className="tpl-main" onClick={() => pick(id, d ? { title, doc: d, emoji } : null)}>
        <span className="tpl-emoji">{emoji ?? "📄"}</span>
        <b>{title}</b>
        <span className="tpl-note">{note}</span>
      </button>
      {own && (
        <button className="ibtn tpl-more" aria-label={`More for ${title}`} onClick={(e) => openMenuAt(e.currentTarget, [
          { label: "Rename…", onSelect: async () => { const r = await ask("Rename template", own.title); if (r) void updateItem(own.id, { title: r.text }); } },
          { label: "Delete…", danger: true, onSelect: async () => { if (await confirmBox(`Delete the template “${own.title}”?`, "It moves to the Trash. Pages already made from it don't change.")) void trashItem(own.id); } }
        ])}>{Icon.more()}</button>
      )}
    </div>
  );
  return (
    <div className="tpl-picker">
      <h3>{chooseDefault ? `New pages in “${sec?.title ?? ""}” start from…` : "New page from a template"}</h3>
      <div className="tpl-grid">
        <Card id={null} title="Blank page" emoji="📄" note="Start from nothing" d={null} />
        {STARTERS.map((s) => <Card key={s.id} id={`starter:${s.id}`} title={s.title} emoji={s.emoji} note={s.note} d={s.doc} />)}
      </div>
      {mine.length > 0 && <><div className="lbl-sm">Your templates</div>
        <div className="tpl-grid">{mine.map((m) => { const d = pageDoc(m.id, app); return <Card key={m.id} id={m.id} title={m.title} emoji={m.emoji} note={snippet(d) || "Your template"} d={d} own={m} />; })}</div></>}
      <p className="muted small">Make your own: open a page, then ••• → Save as template.</p>
      <div className="row end"><button className="btn" onClick={close}>Cancel</button></div>
    </div>
  );
}
export const openTemplates = (sectionId: string) => openDialog("Templates", (close) => <TemplatePicker sectionId={sectionId} close={close} />);
export const chooseSectionTemplate = (sectionId: string) => openDialog("Templates", (close) => <TemplatePicker sectionId={sectionId} close={close} chooseDefault />);

export async function saveTemplate(page: ItemRow) {
  const r = await ask("Save as template", page.title || "My template", "Save");
  if (!r) return;
  await saveAsTemplate(page.id, r.text || "My template");
  showToast(`Saved “${r.text}” as a template`);
}
void useMemo;
