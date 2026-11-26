// Folio's text toolbar (icons only). On flowing pages it sits fixed under the section tabs;
// buttons that don't fit move into the "…" menu. On a phone it sits above the keyboard.
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { confirmBox, openDialog, openMenuAt, type MenuItem } from "../overlays";
import { ColorPicker } from "../ColorPicker";
import { openTableStyle } from "./TableBar";
import { pickImages } from "./image";

const S = ({ children }: { children: ReactNode }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);

interface Tool {
  id: string;
  label: string;
  icon: ReactNode;
  run: (e: Editor, anchor: HTMLElement) => void;
  active?: (e: Editor) => boolean;
  can?: (e: Editor) => boolean;
  sepBefore?: boolean;
}

// The last colors you applied: shown on the A and highlighter buttons, and offered first in the picker.
const last: Record<"color" | "highlight", string | undefined> = { color: undefined, highlight: undefined };
try { last.color = localStorage.getItem("folio.lastColor") || undefined; last.highlight = localStorage.getItem("folio.lastHighlight") || undefined; } catch { /* storage blocked */ }
const remember = (kind: "color" | "highlight", hex: string) => {
  last[kind] = hex;
  try { localStorage.setItem(kind === "color" ? "folio.lastColor" : "folio.lastHighlight", hex); } catch { /* storage blocked */ }
};
const currentOf = (e: Editor, kind: "color" | "highlight") =>
  (kind === "color" ? e.getAttributes("textStyle").color : e.getAttributes("highlight").color) as string | undefined;

/** Apply (or with null, remove) a text color or highlight, remembering it as the last one used. */
export function applyColor(editor: Editor, kind: "color" | "highlight", hex: string | null) {
  const c = editor.chain().focus();
  if (!hex) { (kind === "color" ? c.unsetColor() : c.unsetHighlight()).run(); return; }
  remember(kind, hex);
  (kind === "color" ? c.setColor(hex) : c.setHighlight({ color: hex })).run();
}

export function pickColor(editor: Editor, kind: "color" | "highlight") {
  let picked = currentOf(editor, kind) || last[kind] || (kind === "color" ? "#B46A72" : "#F7E3A1");
  openDialog(kind === "color" ? "Text color" : "Highlight", (close) => (
    <div>
      <h3>{kind === "color" ? "Text color" : "Highlight"}</h3>
      <ColorPicker value={picked} onChange={(h) => (picked = h)} />
      <div className="row end">
        <button className="btn" onClick={() => { close(); const c = editor.chain().focus(); (kind === "color" ? c.unsetColor() : c.unsetHighlight()).run(); }}>Remove</button>
        <button className="btn primary" onClick={() => { close(); const c = editor.chain().focus(); remember(kind, picked); (kind === "color" ? c.setColor(picked) : c.setHighlight({ color: picked })).run(); }}>Apply</button>
      </div>
    </div>
  ));
}

function blockMenu(editor: Editor): MenuItem[] {
  const c = () => editor.chain().focus();
  return [
    { label: "Normal text", onSelect: () => c().setParagraph().run() },
    { label: "Heading 1", onSelect: () => c().toggleHeading({ level: 1 }).run() },
    { label: "Heading 2", onSelect: () => c().toggleHeading({ level: 2 }).run() },
    { label: "Heading 3", onSelect: () => c().toggleHeading({ level: 3 }).run() },
    { label: "Expand all sections", separatorBefore: true, onSelect: () => c().setAllFolded(false).run() },
    { label: "Collapse all sections", onSelect: () => c().setAllFolded(true).run() }
  ];
}

function tableMenu(editor: Editor): MenuItem[] {
  const c = () => editor.chain().focus();
  return [
    { label: "Add row above", onSelect: () => c().addRowBefore().run() },
    { label: "Add row below", onSelect: () => c().addRowAfter().run() },
    { label: "Add column left", onSelect: () => c().addColumnBefore().run() },
    { label: "Add column right", onSelect: () => c().addColumnAfter().run() },
    { label: "Header row on/off", separatorBefore: true, onSelect: () => c().toggleHeaderRow().run() },
    { label: "Merge or split cells", onSelect: () => c().mergeOrSplit().run() },
    { label: "Table style and options…", separatorBefore: true, onSelect: () => openTableStyle(editor) },
    { label: "Delete row", separatorBefore: true, danger: true, onSelect: () => c().deleteRow().run() },
    { label: "Delete column", danger: true, onSelect: () => c().deleteColumn().run() },
    { label: "Delete table…", danger: true, onSelect: async () => { if (await confirmBox("Delete this table?", "The whole table and everything in it will be removed. You can undo with Ctrl+Z.")) c().deleteTable().run(); } }
  ];
}

const TOOLS: Tool[] = [
  { id: "block", label: "Text style (heading or normal text)", icon: <span className="tb-txt">H</span>, run: (e, a) => openMenuAt(a, blockMenu(e)), active: (e) => e.isActive("heading") },
  { id: "bold", label: "Bold (Ctrl+B)", icon: <span className="tb-txt b">B</span>, run: (e) => e.chain().focus().toggleBold().run(), active: (e) => e.isActive("bold"), sepBefore: true },
  { id: "italic", label: "Italic (Ctrl+I)", icon: <span className="tb-txt i">I</span>, run: (e) => e.chain().focus().toggleItalic().run(), active: (e) => e.isActive("italic") },
  { id: "underline", label: "Underline (Ctrl+U)", icon: <span className="tb-txt u">U</span>, run: (e) => e.chain().focus().toggleUnderline().run(), active: (e) => e.isActive("underline") },
  { id: "strike", label: "Strikethrough", icon: <span className="tb-txt s">S</span>, run: (e) => e.chain().focus().toggleStrike().run(), active: (e) => e.isActive("strike") },
  { id: "color", label: "Text color", icon: <span className="tb-txt color">A</span>, run: (e) => pickColor(e, "color"), active: (e) => !!e.getAttributes("textStyle").color },
  { id: "highlight", label: "Highlight", icon: <S><path d="m9 15 6-6 3 3-6 6H9z" /><path className="swatch-bar" d="M4 20h10" strokeWidth={3} /></S>, run: (e) => pickColor(e, "highlight"), active: (e) => e.isActive("highlight") },
  { id: "task", label: "Checklist", icon: <S><rect x="3" y="4" width="6" height="6" rx="1" /><path d="M13 7h8M13 17h8" /><rect x="3" y="14" width="6" height="6" rx="1" /></S>, run: (e) => e.chain().focus().toggleTaskList().run(), active: (e) => e.isActive("taskList"), sepBefore: true },
  { id: "bullet", label: "Bulleted list", icon: <S><path d="M9 6h11M9 12h11M9 18h11" /><circle cx="4.5" cy="6" r="1" /><circle cx="4.5" cy="12" r="1" /><circle cx="4.5" cy="18" r="1" /></S>, run: (e) => e.chain().focus().toggleBulletList().run(), active: (e) => e.isActive("bulletList") },
  { id: "ordered", label: "Numbered list", icon: <S><path d="M10 6h10M10 12h10M10 18h10M4 5h1v4M4 9h2M4 15h2l-2 3h2" /></S>, run: (e) => e.chain().focus().toggleOrderedList().run(), active: (e) => e.isActive("orderedList") },
  { id: "toggle", label: "Toggle block", icon: <S><path d="m4 5 3 3-3 3" /><path d="M10 8h10" /><path d="M10 14h8M10 19h8" /></S>, run: (e) => e.chain().focus().setDetails().updateAttributes("details", { open: true }).run(), active: (e) => e.isActive("details") },
  { id: "outdent", label: "Outdent (Shift+Tab)", icon: <S><path d="M11 6h9M11 12h9M11 18h9M7 9l-3 3 3 3" /></S>, run: (e) => { e.chain().focus().liftListItem(e.isActive("taskItem") ? "taskItem" : "listItem").run(); }, can: (e) => e.isActive("listItem") || e.isActive("taskItem") },
  { id: "indent", label: "Indent (Tab)", icon: <S><path d="M11 6h9M11 12h9M11 18h9M4 9l3 3-3 3" /></S>, run: (e) => { e.chain().focus().sinkListItem(e.isActive("taskItem") ? "taskItem" : "listItem").run(); }, can: (e) => e.isActive("listItem") || e.isActive("taskItem") },
  { id: "table", label: "Table", icon: <S><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 10h18M3 15h18M10 4v16" /></S>,
    run: (e, a) => (e.isActive("table") ? openMenuAt(a, tableMenu(e)) : e.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()), active: (e) => e.isActive("table") },
  { id: "image", label: "Picture", icon: <S><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="1.6" /><path d="m21 16-5-5-9 9" /></S>, run: (e) => pickImages(e) },
  { id: "quote", label: "Quote", icon: <S><path d="M7 7h4v4c0 3-2 5-4 5M14 7h4v4c0 3-2 5-4 5" /></S>, run: (e) => e.chain().focus().toggleBlockquote().run(), active: (e) => e.isActive("blockquote") },
  { id: "code", label: "Inline code", icon: <span className="tb-txt mono">&lt;/&gt;</span>, run: (e) => e.chain().focus().toggleCode().run(), active: (e) => e.isActive("code"), sepBefore: true },
  { id: "codeblock", label: "Code block", icon: <S><rect x="3" y="4" width="18" height="16" rx="2" /><path d="m9 10-2 2 2 2M15 10l2 2-2 2" /></S>, run: (e) => e.chain().focus().toggleCodeBlock().run(), active: (e) => e.isActive("codeBlock") }
];

const BTN = 34, SEP = 13, MORE = 38;

/** The formatting bar. `floating` draws it as a card (above a canvas tile); `trailing` adds buttons at the end (e.g. Tile). */
export function Toolbar({ editor, floating, trailing, reserve = 0 }: { editor: Editor; floating?: boolean; trailing?: ReactNode; reserve?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(TOOLS.length);
  // Re-render on selection changes so active states stay right.
  const st = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      tools: Object.fromEntries(TOOLS.map((t) => [t.id, { on: !!t.active?.(e), ok: t.can ? t.can(e) : true }])) as Record<string, { on: boolean; ok: boolean }>,
      // The color bar under A / the highlighter: the selected text's color, else the one you used last.
      swatch: { color: currentOf(e, "color") || last.color, highlight: currentOf(e, "highlight") || last.highlight }
    })
  });
  const state = st.tools;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth - 16 - reserve;
      let used = 0, n = 0;
      for (const t of TOOLS) {
        const add = BTN + (t.sepBefore && n > 0 ? SEP : 0);
        const reserve = n < TOOLS.length - 1 ? MORE : 0;
        if (used + add + reserve > w) break;
        used += add; n++;
      }
      setFit(n);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const swatchStyle = (id: string) => {
    const c = id === "color" ? st.swatch.color : id === "highlight" ? st.swatch.highlight : undefined;
    return c ? ({ "--swatch": c } as React.CSSProperties) : undefined;
  };
  const shown = TOOLS.slice(0, fit), hidden = TOOLS.slice(fit);
  return (
    <div className={`toolbar${floating ? " floating" : ""}`} role="toolbar" aria-label="Formatting" ref={ref} onMouseDown={(e) => { if ((e.target as HTMLElement).closest("button")) e.preventDefault(); }}>
      {shown.map((t, i) => (
        <span key={t.id} className="tb-item">
          {t.sepBefore && i > 0 && <span className="tb-sep" aria-hidden="true" />}
          <button type="button" className={`tb-btn${state[t.id]?.on ? " on" : ""}`} aria-label={t.label} title={t.label} aria-pressed={t.active ? !!state[t.id]?.on : undefined}
            style={swatchStyle(t.id)} disabled={!state[t.id]?.ok} onClick={(e) => t.run(editor, e.currentTarget)}>
            {t.icon}
          </button>
        </span>
      ))}
      {hidden.length > 0 && (
        <button type="button" className="tb-btn" aria-label="More formatting" title="More formatting"
          onClick={(e) => { const a = e.currentTarget; openMenuAt(a, hidden.filter((t) => state[t.id]?.ok).map((t) => ({ label: t.label.replace(/ \(.*\)$/, ""), onSelect: () => t.run(editor, a) }))); }}>
          <S><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></S>
        </button>
      )}
      {trailing}
    </div>
  );
}
