// The open page. Phase 1 keeps the body as plain text; phase 2 brings the full editor.
import { useEffect, useRef, useState } from "react";
import { useApp, getItem, pageText, setPageText, updateItem } from "../lib/store";
import { Icon } from "./icons";
import { newPage } from "./Pages";

function useAutosize(ref: React.RefObject<HTMLTextAreaElement>, value: string) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = el.scrollHeight + "px";
  }, [ref, value]);
}

export function PageView() {
  const app = useApp();
  const page = getItem(app.nav.pageId, app);
  const remoteTitle = page?.title ?? "";
  const remoteText = page ? pageText(page.id, app) : "";
  const [title, setTitle] = useState(remoteTitle);
  const [text, setText] = useState(remoteText);
  const editing = useRef<{ title: boolean; text: boolean }>({ title: false, text: false });
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const timers = useRef<{ title?: number; text?: number }>({});
  useAutosize(titleRef, title);
  useAutosize(bodyRef, text);

  // Switch page: load its title and text.
  useEffect(() => { setTitle(remoteTitle); setText(remoteText); }, [page?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Changes from another device: apply them unless you're typing in that field right now.
  useEffect(() => { if (!editing.current.title) setTitle(remoteTitle); }, [remoteTitle]);
  useEffect(() => { if (!editing.current.text) setText(remoteText); }, [remoteText]);

  if (!app.nav.sectionId) {
    return <div className="page-empty"><h2>Nothing open</h2><p>Create a notebook or pick one on the left.</p></div>;
  }
  if (!page) {
    return (
      <div className="page-empty">
        <h2>This section is empty</h2>
        <button className="btn primary" onClick={() => void newPage(app.nav.sectionId!)}>{Icon.plus()} Add a page</button>
      </div>
    );
  }

  const saveTitle = (v: string) => { clearTimeout(timers.current.title); timers.current.title = window.setTimeout(() => void updateItem(page.id, { title: v }), 400); };
  const saveText = (v: string) => { clearTimeout(timers.current.text); timers.current.text = window.setTimeout(() => void setPageText(page.id, v), 400); };
  const created = new Date(page.createdAt).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });

  return (
    <article className="page" aria-label={title || "Untitled page"}>
      <textarea ref={titleRef} className="page-title" rows={1} placeholder="Untitled page" value={title} aria-label="Page title"
        onFocus={() => (editing.current.title = true)} onBlur={() => { editing.current.title = false; clearTimeout(timers.current.title); if (title !== remoteTitle) void updateItem(page.id, { title }); }}
        onChange={(e) => { const v = e.target.value.replace(/\n/g, ""); setTitle(v); saveTitle(v); }}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); bodyRef.current?.focus(); } }} />
      <div className="page-meta">{created}</div>
      <textarea ref={bodyRef} className="page-body" placeholder="Start writing…" value={text} aria-label="Page text"
        onFocus={() => (editing.current.text = true)} onBlur={() => { editing.current.text = false; clearTimeout(timers.current.text); if (text !== remoteText) void setPageText(page.id, text); }}
        onChange={(e) => { setText(e.target.value); saveText(e.target.value); }} />
    </article>
  );
}
