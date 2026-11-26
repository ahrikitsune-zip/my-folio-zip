// A drawing block: write or draw with the S Pen (or mouse, or a finger) right in a page, sticky note or tile.
// The strokes are part of the page, so they sync, undo and show in page history like the text does.
import { Node, mergeAttributes } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps, type Editor } from "@tiptap/react";
import type { DOMOutputSpec } from "@tiptap/pm/model";
import { useRef } from "react";
import { InkSurface } from "../ink/InkSurface";
import { maxY, strokeAttrs, type Stroke } from "../ink/geom";
import { startPen, stopPen, usePen } from "../ink/session";
import { confirmBox, openMenuAt } from "../overlays";

const W = 1000, MIN_H = 160;
const SVG = "http://www.w3.org/2000/svg";
const PAPERS = [{ id: "plain", label: "Plain" }, { id: "lines", label: "Lines" }, { id: "grid", label: "Grid" }, { id: "dots", label: "Dots" }] as const;

let n = 0;
function InkView({ node, updateAttributes, editor, getPos, deleteNode }: NodeViewProps) {
  const id = useRef(`ink-${++n}`).current;
  const pen = usePen();
  const active = pen.active === id;
  const { strokes, h, paper } = node.attrs as { strokes: Stroke[]; h: number; paper: string };

  // Writing near the bottom makes the block taller, so there's always room to keep going.
  const change = (next: Stroke[]) => {
    const bottom = maxY(next);
    updateAttributes({ strokes: next, h: bottom > h - 60 ? Math.ceil((bottom + 200) / 20) * 20 : h });
  };
  const grow = (e: React.PointerEvent) => {
    e.preventDefault(); e.stopPropagation();
    const el = (e.currentTarget as HTMLElement).parentElement!;
    const k = el.clientWidth / W, y0 = e.clientY, h0 = h;
    const min = Math.max(MIN_H, Math.ceil(maxY(strokes) + 10));
    const mv = (ev: PointerEvent) => updateAttributes({ h: Math.max(min, Math.round((h0 + (ev.clientY - y0) / k) / 10) * 10) });
    const up = () => { removeEventListener("pointermove", mv); removeEventListener("pointerup", up); };
    addEventListener("pointermove", mv); addEventListener("pointerup", up);
  };
  const remove = async () => {
    if (strokes.length && !(await confirmBox("Delete this drawing?", "The drawing will be removed from the page. You can undo with Ctrl+Z."))) return;
    stopPen();
    deleteNode();
  };
  void editor; void getPos;
  return (
    <NodeViewWrapper className={`ink-block paper-${paper}${active ? " on" : ""}`} style={{ aspectRatio: `${W} / ${h}` }} data-drag-handle="">
      <InkSurface id={id} strokes={strokes} onChange={change} logicalWidth={W} />
      {!strokes.length && !active && <span className="ink-hint" aria-hidden="true">Write or draw here</span>}
      <div className="ink-tools" contentEditable={false}>
        {!active && <button type="button" className="btn sm" onClick={() => startPen(id)}>Draw</button>}
        <button type="button" className="ink-more" aria-label="Drawing options" title="Drawing options" onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => openMenuAt(e.currentTarget, [
            ...PAPERS.map((p) => ({ label: (paper === p.id ? "✓ " : "    ") + p.label + " paper", onSelect: () => updateAttributes({ paper: p.id }) })),
            { label: "Clear the drawing", separatorBefore: true, disabled: !strokes.length, onSelect: async () => { if (await confirmBox("Clear this drawing?", "Every stroke in it will be erased. You can undo with Ctrl+Z.")) updateAttributes({ strokes: [] }); } },
            { label: "Delete drawing", danger: true, onSelect: () => void remove() }
          ])}>•••</button>
      </div>
      {active && <span className="ink-grow" role="separator" aria-label="Drag to make the drawing taller or shorter" title="Drag to make it taller or shorter" onPointerDown={grow} />}
    </NodeViewWrapper>
  );
}

export const InkBlock = Node.create({
  name: "ink",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes() {
    return {
      strokes: {
        default: [],
        parseHTML: (el) => { try { return JSON.parse((el as HTMLElement).dataset.strokes || "[]"); } catch { return []; } },
        renderHTML: () => ({})
      },
      h: { default: 360, parseHTML: (el) => Number((el as HTMLElement).dataset.h) || 360, renderHTML: () => ({}) },
      paper: { default: "plain", parseHTML: (el) => (el as HTMLElement).dataset.paper || "plain", renderHTML: () => ({}) }
    };
  },
  parseHTML() { return [{ tag: "div[data-ink]" }]; },
  // Saved and shown (sticky notes, tiles you aren't editing, print) as a plain picture of the strokes.
  renderHTML({ node, HTMLAttributes }) {
    const { strokes, h, paper } = node.attrs as { strokes: Stroke[]; h: number; paper: string };
    const paths: DOMOutputSpec[] = strokes.map((s) => [`${SVG} path`, strokeAttrs(s)]);
    return ["div", mergeAttributes(HTMLAttributes, { "data-ink": "", "data-h": h, "data-paper": paper, "data-strokes": JSON.stringify(strokes), class: `ink-block paper-${paper}`, style: `aspect-ratio:${W} / ${h}` }),
      [`${SVG} svg`, { viewBox: `0 0 ${W} ${h}`, width: "100%", height: "100%", class: "ink-svg" }, ...paths]];
  },
  addNodeView() {
    return ReactNodeViewRenderer(InkView, {
      stopEvent: ({ event }) => !!(event.target as Element | null)?.closest?.(".ink-surface, .ink-tools, .ink-grow, .ink-selbar"),
      ignoreMutation: () => true
    });
  }
});

/** Insert a drawing after the cursor's block and start writing in it. */
export function insertDrawing(editor: Editor) {
  editor.chain().focus().insertContent([{ type: "ink", attrs: { strokes: [], h: 360 } }, { type: "paragraph" }]).run();
  requestAnimationFrame(() => {
    const { state, view } = editor;
    const at = state.selection.$from.before();
    const prev = state.doc.resolve(at).nodeBefore;
    if (prev?.type.name !== "ink") return;
    const dom = view.nodeDOM(at - prev.nodeSize) as HTMLElement | null;
    dom?.querySelector<HTMLButtonElement>(".ink-tools .btn")?.click();
  });
}
