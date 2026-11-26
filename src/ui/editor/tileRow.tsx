// Rows of tiles inside a flowing page: up to four tiles side by side, each with its own style and color,
// and a handle between tiles to change their widths. On a phone the row stacks.
import { Node, mergeAttributes } from "@tiptap/core";
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps, type Editor } from "@tiptap/react";
import { Fragment } from "@tiptap/pm/model";
import { textOn } from "./tables";
import { confirmBox, openMenuAt } from "../overlays";

const COLORS = ["#FCE3B6", "#CFEDE4", "#DCE7FA", "#E9E1F8", "#F9DCE5", "#DEE4EF"];
const STYLES = [{ id: "stripe", label: "Stripe" }, { id: "header", label: "Header band" }, { id: "tint", label: "Tinted" }, { id: "plain", label: "Plain" }] as const;
const MAX = 4;

function CellView({ node, updateAttributes, editor, getPos }: NodeViewProps) {
  const { color, tstyle, flex } = node.attrs as { color: string; tstyle: string; flex: number };
  const pos = () => (typeof getPos === "function" ? getPos() : undefined);
  /** The row this tile is in, and which tile it is. */
  const where = () => {
    const p = pos();
    if (typeof p !== "number") return null;
    const $p = editor.state.doc.resolve(p);
    return { row: $p.parent, rowPos: $p.before(), index: $p.index() };
  };
  const addTile = () => {
    const w = where();
    if (!w || w.row.childCount >= MAX) return;
    const at = (pos() ?? 0) + node.nodeSize;
    editor.chain().focus().insertContentAt(at, { type: "tileCell", attrs: { color: COLORS[(w.index + 1) % COLORS.length], tstyle }, content: [{ type: "paragraph" }] }).run();
  };
  const removeTile = async () => {
    const w = where();
    if (!w) return;
    if (node.textContent.trim() && !(await confirmBox("Delete this tile?", "The tile and what's written in it will be removed. You can undo with Ctrl+Z."))) return;
    const p = pos()!;
    if (w.row.childCount === 1) editor.chain().focus().deleteRange({ from: w.rowPos, to: w.rowPos + w.row.nodeSize }).run();
    else editor.chain().focus().deleteRange({ from: p, to: p + node.nodeSize }).run();
  };
  /** Drag the handle on a tile's right edge: it and its right-hand neighbour share their width differently. */
  const resize = (e: React.PointerEvent) => {
    e.preventDefault(); e.stopPropagation();
    const w = where();
    const p = pos();
    if (!w || typeof p !== "number" || w.index >= w.row.childCount - 1) return;
    const rowEl = (e.currentTarget as HTMLElement).closest(".tile-row") as HTMLElement;
    const total = rowEl.getBoundingClientRect().width;
    const next = w.row.child(w.index + 1);
    const sum = flex + (next.attrs.flex as number);
    const startX = e.clientX, start = flex;
    const nextPos = p + node.nodeSize;
    const flexTotal = (() => { let t = 0; w.row.forEach((c) => (t += c.attrs.flex as number)); return t; })();
    const move = (ev: PointerEvent) => {
      const delta = ((ev.clientX - startX) / total) * flexTotal;
      const a = Math.max(0.35, Math.min(sum - 0.35, start + delta));
      const tr = editor.state.tr.setNodeMarkup(p, undefined, { ...node.attrs, flex: Math.round(a * 100) / 100 })
        .setNodeMarkup(nextPos, undefined, { ...next.attrs, flex: Math.round((sum - a) * 100) / 100 });
      editor.view.dispatch(tr);
    };
    const up = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); };
    addEventListener("pointermove", move); addEventListener("pointerup", up);
  };
  const w = where();
  const last = !w || w.index >= w.row.childCount - 1;
  const full = !!w && w.row.childCount >= MAX;
  return (
    <NodeViewWrapper className={`row-tile s-${tstyle}`} style={{ "--tc": color, "--tc-fg": textOn(color) } as React.CSSProperties}>
      <div className="rt-tools" contentEditable={false}>
        <button type="button" className="rt-btn" aria-label="Tile style and color" title="Style and color" onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => openMenuAt(e.currentTarget, [
            ...STYLES.map((s) => ({ label: (tstyle === s.id ? "✓ " : "    ") + s.label, onSelect: () => updateAttributes({ tstyle: s.id }) })),
            { label: "Color", separatorBefore: true, onSelect: () => {}, sub: COLORS.map((c, i) => ({ label: (color === c ? "✓ " : "    ") + ["Amber", "Teal", "Blue", "Purple", "Rose", "Slate"][i], onSelect: () => updateAttributes({ color: c }) })) }
          ])}><span className="rt-dot" /></button>
        {!full && <button type="button" className="rt-btn" aria-label="Add a tile to this row" title="Add a tile (up to 4)" onMouseDown={(e) => e.preventDefault()} onClick={addTile}>+</button>}
        <button type="button" className="rt-btn" aria-label="Delete this tile" title="Delete tile" onMouseDown={(e) => e.preventDefault()} onClick={() => void removeTile()}>×</button>
      </div>
      <NodeViewContent className="rt-body" />
      {!last && <span className="rt-resize" contentEditable={false} role="separator" aria-label="Drag to change the widths" title="Drag to change the widths" onPointerDown={resize} />}
    </NodeViewWrapper>
  );
}

export const TileCell = Node.create({
  name: "tileCell",
  content: "block+",
  isolating: true,
  defining: true,
  addAttributes() {
    return {
      color: { default: COLORS[0], parseHTML: (el) => (el as HTMLElement).dataset.color },
      tstyle: { default: "stripe", parseHTML: (el) => (el as HTMLElement).dataset.tstyle },
      flex: { default: 1, parseHTML: (el) => Number((el as HTMLElement).dataset.flex) || 1 }
    };
  },
  parseHTML() { return [{ tag: "div[data-tile-cell]" }]; },
  renderHTML({ node, HTMLAttributes }) {
    const { color, tstyle, flex } = node.attrs;
    return ["div", mergeAttributes(HTMLAttributes, { "data-tile-cell": "", "data-color": color, "data-tstyle": tstyle, "data-flex": flex, class: `row-tile s-${tstyle}`, style: `flex:${flex} 1 0;--tc:${color};--tc-fg:${textOn(color)}` }), ["div", { class: "rt-body" }, 0]];
  },
  // The editor wraps each tile in an outer box: that box is the flex item, so its share of the row goes there.
  addNodeView() { return ReactNodeViewRenderer(CellView, { className: "rt-outer", attrs: ({ node }) => ({ style: `flex:${node.attrs.flex} 1 0` }) }); }
});

export const TileRow = Node.create({
  name: "tileRow",
  group: "block",
  content: "tileCell{1,4}",
  isolating: true,
  parseHTML() { return [{ tag: "div[data-tile-row]" }]; },
  renderHTML({ HTMLAttributes }) { return ["div", mergeAttributes(HTMLAttributes, { "data-tile-row": "", class: "tile-row" }), 0]; }
});

/** Insert a row of tiles (two to start) after the cursor's block. */
export function insertTileRow(editor: Editor, count = 2) {
  const cells = Array.from({ length: count }, (_, i) => ({ type: "tileCell", attrs: { color: COLORS[i % COLORS.length] }, content: [{ type: "paragraph" }] }));
  const from = editor.state.selection.from;
  editor.chain().focus().insertContent([{ type: "tileRow", content: cells }, { type: "paragraph" }]).run();
  // Put the cursor in the first tile so you can start typing there.
  let target = -1;
  editor.state.doc.nodesBetween(Math.max(0, from - 2), editor.state.doc.content.size, (n, pos) => {
    if (target < 0 && n.type.name === "tileCell") { target = pos + 2; return false; }
    return target < 0;
  });
  if (target > 0) editor.commands.setTextSelection(target);
}
void Fragment;
