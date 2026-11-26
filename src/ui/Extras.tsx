// Extras: a slim strip on the right with Tasks, Calendar, Pomodoro, Scratchpad, World clock and Summary.
// All off until you turn them on in Settings. One opens at a time as a side panel (a full sheet on a phone).
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  addTask, changes, createItem, editedAt, getItem, isShown, items, openPage, saveShared, setPageDoc, setTodoChecked, sharedState, todos, useApp, type Todo
} from "../lib/store";
import { setPrefs, usePrefs } from "../lib/prefs";
import { dateLabel, toISO } from "./editor/dates";
import { confirmBox, showToast } from "./overlays";
import { Icon } from "./icons";

const S = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
export const EXTRAS = [
  { id: "tasks", label: "Tasks", note: "Every checklist item, by date. Add tasks quickly.", d: "M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2" },
  { id: "calendar", label: "Calendar", note: "Tasks with dates, and pages you made or changed, by day.", d: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4" },
  { id: "pomodoro", label: "Pomodoro", note: "A focus timer: 25 minutes of work, then a short break.", d: "M12 21a8 8 0 100-16 8 8 0 000 16zM12 9v4l2.5 2M10 2h4" },
  { id: "scratch", label: "Scratchpad", note: "Quick notes that sync; turn them into a page when they grow.", d: "M5 4h10l4 4v12H5zM15 4v4h4M8 12h8M8 16h5" },
  { id: "clock", label: "World clock", note: "The time in the places you pick.", d: "M12 21a9 9 0 100-18 9 9 0 000 18zM3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18" },
  { id: "summary", label: "Summary", note: "Pages changed today, yesterday and this week; today's tasks and pomodoros.", d: "M4 19V9M10 19V5M16 19v-7M21 19H3" }
] as const;
export type ExtraId = (typeof EXTRAS)[number]["id"];

/* ---------------- which panel is open (shared by the strip and the phone drawer) ---------------- */
let openId: ExtraId | null = null;
const subs = new Set<() => void>();
export const openExtra = (id: ExtraId | null) => { openId = id; subs.forEach((f) => f()); };
const useOpenExtra = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => openId);

/* ---------------- pomodoro (runs even while its panel is closed; kept per device) ---------------- */
interface Pomo { mode: "focus" | "break"; endAt: number | null; left: number; focus: number; brk: number; log: Record<string, number> }
const PKEY = "folio.pomodoro";
const loadPomo = (): Pomo => {
  const d: Pomo = { mode: "focus", endAt: null, left: 25 * 60000, focus: 25, brk: 5, log: {} };
  try { return { ...d, ...JSON.parse(localStorage.getItem(PKEY) || "{}") }; } catch { return d; }
};
let pomo = loadPomo();
const psubs = new Set<() => void>();
const setPomo = (p: Partial<Pomo>) => { pomo = { ...pomo, ...p }; try { localStorage.setItem(PKEY, JSON.stringify(pomo)); } catch { /* private window */ } psubs.forEach((f) => f()); };
const usePomo = () => useSyncExternalStore((f) => { psubs.add(f); return () => psubs.delete(f); }, () => pomo);
export const pomodorosToday = () => pomo.log[toISO(new Date())] ?? 0;
const remaining = (p: Pomo) => (p.endAt ? Math.max(0, p.endAt - Date.now()) : p.left);
const mmss = (ms: number) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
function chime() {
  try {
    const ctx = new AudioContext();
    [0, 0.25, 0.5].forEach((t, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = [660, 880, 990][i];
      g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.22);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.25);
    });
  } catch { /* no sound */ }
}
/** Checks the timer every second, wherever you are in the app. */
function usePomoClock() {
  const [, tick] = useState(0);
  const p = usePomo();
  useEffect(() => {
    if (!p.endAt) return;
    const t = setInterval(() => {
      if (pomo.endAt && Date.now() >= pomo.endAt) {
        const wasFocus = pomo.mode === "focus";
        const day = toISO(new Date());
        setPomo({
          mode: wasFocus ? "break" : "focus", endAt: null, left: (wasFocus ? pomo.brk : pomo.focus) * 60000,
          log: wasFocus ? { ...pomo.log, [day]: (pomo.log[day] ?? 0) + 1 } : pomo.log
        });
        chime();
        showToast(wasFocus ? `Focus done. Time for a ${pomo.brk}-minute break.` : "Break's over. Ready to focus again?");
      }
      tick((n) => n + 1);
    }, 500);
    return () => clearInterval(t);
  }, [p.endAt]);
  return p;
}

/* ---------------- the strip and the panel ---------------- */

export function ExtrasHost({ narrow }: { narrow: boolean }) {
  const prefs = usePrefs();
  const open = useOpenExtra();
  const p = usePomoClock();
  const on = EXTRAS.filter((x) => prefs.extras?.includes(x.id));
  useEffect(() => { if (open && !prefs.extras?.includes(open)) openExtra(null); }, [open, prefs.extras]);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !(e.target as HTMLElement).closest?.(".modal")) openExtra(null); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [open]);
  if (!on.length) return null;
  const cur = EXTRAS.find((x) => x.id === open);
  return (
    <>
      {!narrow && (
        <nav className="extras-strip" aria-label="Extras">
          {on.map((x) => (
            <button key={x.id} type="button" className={`ibtn ex-btn${open === x.id ? " on" : ""}`} aria-pressed={open === x.id} aria-label={x.label} title={x.label}
              onClick={() => openExtra(open === x.id ? null : x.id)}>
              <S d={x.d} />
              {x.id === "pomodoro" && p.endAt && <span className="ex-badge">{Math.ceil(remaining(p) / 60000)}</span>}
            </button>
          ))}
        </nav>
      )}
      {cur && (
        <aside className={`extra-panel${narrow ? " sheet" : ""}`} aria-label={cur.label}>
          <div className="ex-head">
            <h3>{cur.label}</h3>
            <span className="sp" />
            <button className="ibtn" aria-label={`Close ${cur.label}`} onClick={() => openExtra(null)}>{Icon.close()}</button>
          </div>
          <div className="ex-body">
            {cur.id === "tasks" && <TasksPanel />}
            {cur.id === "calendar" && <CalendarPanel />}
            {cur.id === "pomodoro" && <PomodoroPanel />}
            {cur.id === "scratch" && <ScratchPanel />}
            {cur.id === "clock" && <ClockPanel />}
            {cur.id === "summary" && <SummaryPanel />}
          </div>
        </aside>
      )}
    </>
  );
}

/** The extras list for the phone's menu drawer. */
export function ExtrasList({ onPick }: { onPick: () => void }) {
  const prefs = usePrefs();
  const on = EXTRAS.filter((x) => prefs.extras?.includes(x.id));
  if (!on.length) return null;
  return (
    <section className="smart extras-list" aria-label="Extras">
      {on.map((x) => (
        <div key={x.id} className="row-item">
          <button className="lbl" onClick={() => { onPick(); openExtra(x.id); }}><span className="view-ic"><S d={x.d} /></span><span className="txt">{x.label}</span></button>
        </div>
      ))}
    </section>
  );
}

/** Settings: turn each extra on or off. */
export function ExtrasSettings() {
  const prefs = usePrefs();
  const on = new Set(prefs.extras ?? []);
  return (
    <>
      {EXTRAS.map((x) => (
        <label key={x.id} className="chk">
          <input type="checkbox" checked={on.has(x.id)} onChange={(e) => { const n = new Set(on); if (e.target.checked) n.add(x.id); else n.delete(x.id); setPrefs({ extras: EXTRAS.map((y) => y.id).filter((y) => n.has(y)) }); }} />
          <b>{x.label}</b>
          <span>{x.note}</span>
        </label>
      ))}
    </>
  );
}

/* ---------------- tasks ---------------- */

const tkey = (t: Todo) => `${t.pageId}:${t.index}`;
const pageName = (id: string) => { const it = getItem(id); const page = it?.kind === "page" ? it : getItem(it?.parentId ?? null); return page?.title || "Untitled"; };
const openFor = (id: string) => { const it = getItem(id); const page = it?.kind === "page" ? it : getItem(it?.parentId ?? null); if (page) openPage(page.id); };

function useTicks() {
  const [ticked, setTicked] = useState<Map<string, boolean>>(new Map());
  const tick = (t: Todo, v: boolean) => { setTicked((m) => new Map(m).set(tkey(t), v)); void setTodoChecked(t.pageId, t.index, v); };
  return { checked: (t: Todo) => ticked.get(tkey(t)) ?? t.checked, tick, seen: (t: Todo) => ticked.has(tkey(t)) };
}
function TaskRow({ t, checked, onTick, showPage = true }: { t: Todo; checked: boolean; onTick: (v: boolean) => void; showPage?: boolean }) {
  return (
    <li className={`ex-task${checked ? " done" : ""}`}>
      <label><input type="checkbox" checked={checked} onChange={(e) => onTick(e.target.checked)} /><span>{t.text || "(empty)"}</span></label>
      <span className="ex-sub">
        {t.due && <span className={`ex-due${t.due < toISO(new Date()) && !checked ? " late" : ""}`}>{dateLabel(t.due)}</span>}
        {showPage && <button className="linkish" onClick={() => openFor(t.pageId)}>{pageName(t.pageId)}</button>}
      </span>
    </li>
  );
}

function TasksPanel() {
  const app = useApp();
  const { checked, tick, seen } = useTicks();
  const [text, setText] = useState("");
  const today = toISO(new Date());
  const list = todos(app).filter((t) => !t.checked || seen(t));
  const groups: [string, Todo[]][] = [
    ["Overdue", list.filter((t) => t.due && t.due < today)],
    ["Today", list.filter((t) => t.due === today)],
    ["Coming up", list.filter((t) => t.due && t.due > today).sort((a, b) => a.due!.localeCompare(b.due!))],
    ["No date", list.filter((t) => !t.due)]
  ];
  const section = app.nav.sectionId;
  return (
    <>
      <form className="ex-add" onSubmit={async (e) => {
        e.preventDefault();
        const v = text.trim();
        if (!v || !section) return;
        setText("");
        await addTask(section, v);
        showToast(`Added to "Tasks" in ${getItem(section)?.title || "this section"}`);
      }}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={section ? "Add a task…" : "Open a section to add tasks"} disabled={!section} aria-label="Add a task" />
      </form>
      {groups.every(([, g]) => !g.length) && <p className="muted small">No open tasks. Checklists in any page show up here.</p>}
      {groups.map(([name, g]) => g.length ? (
        <section key={name}>
          <h4 className={name === "Overdue" ? "late" : ""}>{name} <span className="muted">{g.length}</span></h4>
          <ul className="ex-list">{g.map((t) => <TaskRow key={tkey(t)} t={t} checked={checked(t)} onTick={(v) => tick(t, v)} />)}</ul>
        </section>
      ) : null)}
    </>
  );
}

/* ---------------- calendar ---------------- */

function CalendarPanel() {
  const app = useApp();
  const { checked, tick } = useTicks();
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [day, setDay] = useState(() => toISO(new Date()));
  const all = todos(app);
  const pages = useMemo(() => items(app).filter((p) => p.kind === "page" && isShown(p.id, app)), [app]);
  const byDay = useMemo(() => {
    const m = new Map<string, { tasks: number; pages: number }>();
    const bump = (k: string, f: "tasks" | "pages") => { const v = m.get(k) ?? { tasks: 0, pages: 0 }; v[f]++; m.set(k, v); };
    for (const t of all) if (t.due) bump(t.due, "tasks");
    for (const p of pages) { const a = toISO(new Date(p.createdAt)), b = toISO(new Date(editedAt(p.id, app))); bump(a, "pages"); if (b !== a) bump(b, "pages"); }
    return m;
  }, [all, pages, app]);
  const mondayFirst = !/-US$|^en$/.test(navigator.language);
  const first = (month.getDay() - (mondayFirst ? 1 : 0) + 7) % 7;
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1))];
  const names = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, (mondayFirst ? 1 : 7) + i).toLocaleDateString(undefined, { weekday: "narrow" }));
  const today = toISO(new Date());
  const dayTasks = all.filter((t) => t.due === day);
  const dayPages = pages.filter((p) => toISO(new Date(p.createdAt)) === day || toISO(new Date(editedAt(p.id, app))) === day);
  return (
    <>
      <div className="cal-head">
        <button className="ibtn" aria-label="Previous month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>{Icon.back()}</button>
        <b>{month.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</b>
        <button className="ibtn" aria-label="Next month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>{Icon.forward()}</button>
      </div>
      <div className="cal-grid" role="grid" aria-label="Month">
        {names.map((n, i) => <span key={i} className="cal-dow" aria-hidden="true">{n}</span>)}
        {cells.map((d, i) => {
          if (!d) return <span key={i} />;
          const k = toISO(d), info = byDay.get(k);
          return (
            <button key={i} className={`cal-day${k === today ? " today" : ""}${k === day ? " on" : ""}`} aria-pressed={k === day}
              aria-label={`${d.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}${info?.tasks ? `, ${info.tasks} tasks` : ""}`}
              onClick={() => setDay(k)}>
              {d.getDate()}
              <span className="cal-dots">{info?.tasks ? <i className="t" /> : null}{info?.pages ? <i className="p" /> : null}</span>
            </button>
          );
        })}
      </div>
      <div className="row" style={{ justifyContent: "center", gap: 6 }}>
        <button className="btn sm" onClick={() => { const d = new Date(); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); setDay(toISO(d)); }}>Today</button>
      </div>
      <h4>{dateLabel(day)}</h4>
      {!dayTasks.length && !dayPages.length && <p className="muted small">Nothing on this day.</p>}
      {dayTasks.length > 0 && <ul className="ex-list">{dayTasks.map((t) => <TaskRow key={tkey(t)} t={t} checked={checked(t)} onTick={(v) => tick(t, v)} />)}</ul>}
      {dayPages.length > 0 && (
        <ul className="ex-list ex-pages">
          {dayPages.map((p) => (
            <li key={p.id}><button className="linkish" onClick={() => openPage(p.id)}>{p.title || "Untitled"}</button>
              <span className="ex-sub">{toISO(new Date(p.createdAt)) === day ? "Made" : "Changed"}</span></li>
          ))}
        </ul>
      )}
    </>
  );
}

/* ---------------- pomodoro ---------------- */

function PomodoroPanel() {
  const p = usePomo();
  const [, tick] = useState(0);
  useEffect(() => { if (!p.endAt) return; const t = setInterval(() => tick((n) => n + 1), 250); return () => clearInterval(t); }, [p.endAt]);
  const total = (p.mode === "focus" ? p.focus : p.brk) * 60000;
  const left = remaining(p);
  const frac = 1 - left / total;
  const R = 70, C = 2 * Math.PI * R;
  const reset = () => setPomo({ endAt: null, left: total });
  return (
    <div className="pomo">
      <div className="seg" role="radiogroup" aria-label="Timer">
        {(["focus", "break"] as const).map((m) => (
          <button key={m} role="radio" aria-checked={p.mode === m} className={p.mode === m ? "on" : ""}
            onClick={() => setPomo({ mode: m, endAt: null, left: (m === "focus" ? p.focus : p.brk) * 60000 })}>{m === "focus" ? "Focus" : "Break"}</button>
        ))}
      </div>
      <div className={`pomo-ring ${p.mode}`}>
        <svg viewBox="0 0 160 160" width="180" height="180" aria-hidden="true">
          <circle cx="80" cy="80" r={R} className="track" />
          <circle cx="80" cy="80" r={R} className="bar" strokeDasharray={C} strokeDashoffset={C * (1 - frac)} transform="rotate(-90 80 80)" />
        </svg>
        <span className="pomo-time" role="timer" aria-label="Time left">{mmss(left)}</span>
      </div>
      <div className="row" style={{ justifyContent: "center", gap: 8 }}>
        {p.endAt
          ? <button className="btn primary" onClick={() => setPomo({ endAt: null, left })}>Pause</button>
          : <button className="btn primary" onClick={() => setPomo({ endAt: Date.now() + left })}>{left < total ? "Resume" : "Start"}</button>}
        <button className="btn" onClick={reset} disabled={!p.endAt && left === total}>Reset</button>
      </div>
      <div className="pomo-len">
        <label className="fld">Focus
          <select value={p.focus} aria-label="Focus minutes" onChange={(e) => { const v = Number(e.target.value); setPomo({ focus: v, ...(p.mode === "focus" && !p.endAt ? { left: v * 60000 } : {}) }); }}>
            {[15, 20, 25, 30, 45, 50, 60].map((m) => <option key={m} value={m}>{m} min</option>)}
          </select>
        </label>
        <label className="fld">Break
          <select value={p.brk} aria-label="Break minutes" onChange={(e) => { const v = Number(e.target.value); setPomo({ brk: v, ...(p.mode === "break" && !p.endAt ? { left: v * 60000 } : {}) }); }}>
            {[3, 5, 10, 15, 20].map((m) => <option key={m} value={m}>{m} min</option>)}
          </select>
        </label>
      </div>
      <p className="muted small" style={{ textAlign: "center" }}>Today: {pomodorosToday()} {pomodorosToday() === 1 ? "pomodoro" : "pomodoros"} on this device. The timer keeps going while this panel is closed.</p>
    </div>
  );
}

/* ---------------- scratchpad ---------------- */

function ScratchPanel() {
  const app = useApp();
  const remote = sharedState(app).scratch ?? "";
  const [text, setText] = useState(remote);
  const typing = useRef(false);
  const timer = useRef<number>();
  useEffect(() => { if (!typing.current) setText(remote); }, [remote]);
  useEffect(() => () => { if (timer.current) { clearTimeout(timer.current); } }, []);
  const save = (v: string) => {
    setText(v);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { timer.current = undefined; void saveShared({ scratch: v }); }, 500);
  };
  const toPage = async () => {
    const section = app.nav.sectionId;
    if (!section || !text.trim()) return;
    const lines = text.split("\n");
    const title = lines[0].trim().slice(0, 80) || "From the scratchpad";
    const id = await createItem("page", section, title, { layout: "flowing" });
    await setPageDoc(id, { type: "doc", content: lines.slice(1).map((l) => (l ? { type: "paragraph", content: [{ type: "text", text: l }] } : { type: "paragraph" })) });
    clearTimeout(timer.current); timer.current = undefined;
    setText(""); await saveShared({ scratch: "" });
    openPage(id);
    showToast("Scratchpad moved into a new page");
  };
  return (
    <div className="scratch">
      <textarea value={text} placeholder="Jot something down… It syncs to your other devices." aria-label="Scratchpad"
        onFocus={() => (typing.current = true)} onBlur={() => { typing.current = false; if (timer.current) { clearTimeout(timer.current); timer.current = undefined; void saveShared({ scratch: text }); } }}
        onChange={(e) => save(e.target.value)} />
      <div className="row" style={{ gap: 8 }}>
        <button className="btn sm" disabled={!text.trim() || !app.nav.sectionId} onClick={() => void toPage()} title="The first line becomes the page title">Turn into a page</button>
        <span className="sp" />
        <button className="btn sm" disabled={!text} onClick={async () => { if (await confirmBox("Clear the scratchpad?", "Everything in the scratchpad will be erased on all your devices.", "Clear")) { setText(""); clearTimeout(timer.current); timer.current = undefined; await saveShared({ scratch: "" }); } }}>Clear…</button>
      </div>
    </div>
  );
}

/* ---------------- world clock ---------------- */

const zones = (() => { try { return (Intl as unknown as { supportedValuesOf(k: string): string[] }).supportedValuesOf("timeZone"); } catch { return ["UTC", "Europe/London", "America/New_York", "Asia/Tokyo"]; } })();
const city = (z: string) => z.split("/").pop()!.replace(/_/g, " ");
function zoneOffset(z: string, at: Date) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: z, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(at);
  const g = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return (Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute")) - Math.floor(at.getTime() / 60000) * 60000) / 60000;
}
function ClockPanel() {
  const app = useApp();
  const list = sharedState(app).clocks ?? [];
  const [, tick] = useState(0);
  const [q, setQ] = useState("");
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 15000); return () => clearInterval(t); }, []);
  const now = new Date();
  const here = -now.getTimezoneOffset();
  const fmt = (z?: string) => now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", timeZone: z });
  const dayOf = (z?: string) => now.toLocaleDateString("en-CA", { timeZone: z });
  const add = (z: string) => { if (!zones.includes(z) || list.includes(z)) return; void saveShared({ clocks: [...list, z] }); setQ(""); };
  const matches = q.trim() ? zones.filter((z) => z.toLowerCase().replace(/_/g, " ").includes(q.trim().toLowerCase())).slice(0, 8) : [];
  return (
    <>
      <ul className="clock-list">
        <li className="here"><span><b>{fmt()}</b><span className="ex-sub">Here · {Intl.DateTimeFormat().resolvedOptions().timeZone.split("/").pop()!.replace(/_/g, " ")}</span></span></li>
        {list.map((z) => {
          const diff = (zoneOffset(z, now) - here) / 60;
          const dd = dayOf(z) > dayOf() ? " · Tomorrow" : dayOf(z) < dayOf() ? " · Yesterday" : "";
          return (
            <li key={z}>
              <span><b>{fmt(z)}</b><span className="ex-sub">{city(z)} · {diff === 0 ? "same time" : `${diff > 0 ? "+" : "−"}${Math.abs(diff)}h`}{dd}</span></span>
              <button className="ibtn" aria-label={`Remove ${city(z)}`} onClick={async () => { if (await confirmBox(`Remove ${city(z)}?`, "It's removed from the world clock on all your devices.", "Remove")) void saveShared({ clocks: list.filter((x) => x !== z) }); }}>{Icon.close()}</button>
            </li>
          );
        })}
      </ul>
      <label className="fld">Add a place
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="City, e.g. Tokyo or London" aria-label="Add a place"
          onKeyDown={(e) => { if (e.key === "Enter" && matches[0]) { e.preventDefault(); add(matches[0]); } }} />
      </label>
      {matches.length > 0 && (
        <ul className="zone-pick" role="listbox" aria-label="Places">
          {matches.map((z) => <li key={z}><button role="option" aria-selected="false" onClick={() => add(z)}>{city(z)} <span className="ex-sub">{z.split("/")[0]}</span></button></li>)}
        </ul>
      )}
    </>
  );
}

/* ---------------- summary ---------------- */

function SummaryPanel() {
  const app = useApp();
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const t0 = start.getTime(), y0 = t0 - 86400000, w0 = t0 - 6 * 86400000;
  const groups: [string, ReturnType<typeof changes>][] = [["Today", changes(t0, Infinity, app)], ["Yesterday", changes(y0, t0, app)], ["Earlier this week", changes(w0, y0, app)]];
  const today = toISO(new Date());
  const due = todos(app).filter((t) => t.due === today);
  const time = (n: number) => new Date(n).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const day = (n: number) => new Date(n).toLocaleDateString(undefined, { weekday: "short" });
  return (
    <>
      <div className="sum-stats">
        <div><b>{due.filter((t) => t.checked).length}/{due.length}</b><span>tasks due today done</span></div>
        <div><b>{pomodorosToday()}</b><span>{pomodorosToday() === 1 ? "pomodoro" : "pomodoros"} today</span></div>
        <div><b>{groups[0][1].length}</b><span>{groups[0][1].length === 1 ? "page" : "pages"} changed today</span></div>
      </div>
      {groups.map(([name, list]) => (
        <section key={name}>
          <h4>{name} <span className="muted">{list.length}</span></h4>
          {!list.length ? <p className="muted small">No changes.</p> : (
            <ul className="ex-list sum">
              {list.map((c) => (
                <li key={c.page.id}>
                  <button className="linkish" onClick={() => openPage(c.page.id)}>{c.page.title || "Untitled"}</button>
                  <span className="ex-sub">{name === "Earlier this week" ? `${day(c.at)} ` : ""}{time(c.at)} · {c.device} · <span className="sum-what">{c.what}</span></span>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </>
  );
}
