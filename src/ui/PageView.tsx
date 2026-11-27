// The open page: title, date and the rich-text body, with the toolbar fixed above it.
import { useEffect, useRef, useState } from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import { EditorState } from "@tiptap/pm/state";
import { TableBar } from "./editor/TableBar";
import { onEditorContextMenu } from "./editor/contextMenu";
import { useApp, getItem, pageDoc, setFind, setPageDoc, updateItem } from "../lib/store";
import { findRange } from "./editor/find";
import type { DocJSON } from "../lib/model";
import { usePrefs } from "../lib/prefs";
import { extensions } from "./editor/extensions";
import { BoardView } from "./Board";
import { CanvasView } from "./Canvas";
import { CoverBanner } from "./Cover";
import { Toolbar } from "./editor/Toolbar";
import { Icon } from "./icons";
import { newPage } from "./Pages";
import { InkLayer, PenButton, PenToolButton } from "./ink/InkLayer";

const EMPTY: DocJSON = { type: "doc", content: [{ type: "paragraph" }] };

/** Put a page's text into the editor with a fresh undo history, so Ctrl+Z never brings back another page's text. */
function loadDoc(editor: Editor, doc: DocJSON | null) {
  editor.commands.setContent(doc ?? EMPTY, { emitUpdate: false });
  const { state } = editor;
  editor.view.updateState(EditorState.create({ doc: state.doc, plugins: state.plugins, selection: state.selection }));
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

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
  const prefs = usePrefs();
  const page = getItem(app.nav.pageId, app);
  const pageId = page?.id ?? null;
  const remoteTitle = page?.title ?? "";
  const remoteDoc = pageId ? pageDoc(pageId, app) : null;
  const [title, setTitle] = useState(remoteTitle);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const editingTitle = useRef(false);
  const timers = useRef<{ title?: number; body?: number }>({});
  const loadedFor = useRef<string | null>(null);
  const lastSaved = useRef<DocJSON | null>(null);
  useAutosize(titleRef, title);

  const editor = useEditor({
    extensions,
    content: remoteDoc ?? { type: "doc", content: [{ type: "paragraph" }] },
    editorProps: { attributes: { class: "page-body", "aria-label": "Page text" } },
    onUpdate: ({ editor: e }) => {
      const id = loadedFor.current;
      if (!id) return;
      clearTimeout(timers.current.body);
      timers.current.body = window.setTimeout(() => {
        timers.current.body = undefined; // saved: changes from elsewhere (other devices, Restore) may show again
        const doc = e.getJSON() as DocJSON;
        lastSaved.current = doc;
        void setPageDoc(id, doc);
      }, 500);
    }
  });

  // Save straight away when leaving a page or closing the app, so the last words are never lost.
  // My Folio's right-click menu in the page text.
  useEffect(() => {
    if (!editor) return;
    const dom = editor.view.dom;
    const on = (ev: MouseEvent) => onEditorContextMenu(editor, ev);
    dom.addEventListener("contextmenu", on);
    return () => dom.removeEventListener("contextmenu", on);
  }, [editor]);

  const flush = (e: Editor | null) => {
    if (!e || !loadedFor.current || !timers.current.body) return;
    clearTimeout(timers.current.body);
    timers.current.body = undefined;
    void setPageDoc(loadedFor.current, e.getJSON() as DocJSON);
  };
  useEffect(() => {
    const away = () => flush(editor);
    addEventListener("pagehide", away);
    document.addEventListener("visibilitychange", away);
    return () => { removeEventListener("pagehide", away); document.removeEventListener("visibilitychange", away); };
  }, [editor]); // eslint-disable-line react-hooks/exhaustive-deps

  // Switching pages: save the old one, load the new one.
  useEffect(() => {
    if (!editor) return;
    flush(editor);
    setTitle(remoteTitle);
    loadedFor.current = pageId;
    lastSaved.current = remoteDoc;
    loadDoc(editor, remoteDoc);
  }, [pageId, editor]); // eslint-disable-line react-hooks/exhaustive-deps

  // Opened from search: select the first match and scroll to it.
  useEffect(() => {
    const f = app.find;
    if (!editor || !f || f.target !== pageId) return;
    setFind(null);
    const r = findRange(editor, f.q);
    if (r) requestAnimationFrame(() => editor.chain().focus().setTextSelection(r).scrollIntoView().run());
  }, [app.find, pageId, editor]);

  // Changes from another device: apply them unless you're typing in that field right now.
  useEffect(() => { if (!editingTitle.current) setTitle(remoteTitle); }, [remoteTitle]);
  useEffect(() => {
    if (!editor || !remoteDoc || editor.isFocused || timers.current.body) return;
    if (lastSaved.current && same(remoteDoc, lastSaved.current)) return;
    if (!same(remoteDoc, editor.getJSON())) { lastSaved.current = remoteDoc; loadDoc(editor, remoteDoc); }
  }, [remoteDoc, editor]);

  const width = `w-${prefs.pageWidth}`;
  if (!app.nav.sectionId) {
    return <div className="page-scroll"><div className="page-empty"><h2>Nothing open</h2><p>Create a notebook or pick one on the left.</p></div></div>;
  }
  if (!page) {
    return (
      <div className="page-scroll">
        <div className="page-empty">
          <h2>This section is empty</h2>
          <button className="btn primary" onClick={() => void newPage(app.nav.sectionId!)}>{Icon.plus()} Add a page</button>
        </div>
      </div>
    );
  }

  if (page.layout === "board") return <BoardView page={page} />;
  if (page.layout === "canvas") return <CanvasView page={page} />;

  const saveTitle = (v: string) => { clearTimeout(timers.current.title); timers.current.title = window.setTimeout(() => void updateItem(page.id, { title: v }), 400); };
  const created = new Date(page.createdAt).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });

  return (
    <>
      {editor && <Toolbar editor={editor} trailing={<PenToolButton pageId={page.id} />} />}
      <div className="page-scroll">
        <CoverBanner page={page} />
        <article className={`page ${width}`} aria-label={title || "Untitled page"}
          onMouseDown={(e) => { if (e.target === e.currentTarget && editor) { e.preventDefault(); editor.chain().focus("end").run(); } }}>
          <textarea ref={titleRef} className="page-title" rows={1} placeholder="Untitled page" value={title} aria-label="Page title"
            onFocus={() => (editingTitle.current = true)}
            onBlur={() => { editingTitle.current = false; clearTimeout(timers.current.title); if (title !== remoteTitle) void updateItem(page.id, { title }); }}
            onChange={(e) => { const v = e.target.value.replace(/\n/g, ""); setTitle(v); saveTitle(v); }}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || !editor) return;
              e.preventDefault();
              // Move into the page right away (not on the next frame), so the next keystroke lands in the body.
              editor.view.focus();
              editor.commands.setTextSelection(1);
            }} />
          <div className="page-meta">{created}</div>
          <EditorContent editor={editor} className="page-body-wrap" />
          {editor && <TableBar editor={editor} />}
          <InkLayer pageId={page.id} />
        </article>
      </div>
      <PenButton pageId={page.id} />
    </>
  );
}
