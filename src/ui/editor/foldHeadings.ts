// Collapsible headings: an arrow before each heading folds everything under it,
// down to the next heading of the same or a bigger size. The folded state is
// saved in the heading itself, so it syncs and stays folded on every device.
import { Extension } from "@tiptap/react";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { Node as PMNode } from "@tiptap/pm/model";

declare module "@tiptap/react" {
  interface Commands<ReturnType> {
    foldHeadings: {
      /** Fold or unfold every heading on the page. */
      setAllFolded: (folded: boolean) => ReturnType;
    };
  }
}

const key = new PluginKey("foldHeadings");

function build(doc: PMNode) {
  const decos: Decoration[] = [];
  let hideUntil = 0; // fold level currently hiding blocks (0 = nothing hidden)
  let hiddenCount = 0;
  let foldedAt = -1;
  const flushCount = () => {
    if (foldedAt >= 0) decos.push(Decoration.widget(foldedAt, () => countChip(hiddenCount), { side: 1, key: `n${foldedAt}-${hiddenCount}` }));
  };
  doc.forEach((node, pos) => {
    const isHeading = node.type.name === "heading";
    const level = isHeading ? (node.attrs.level as number) : 99;
    if (hideUntil && level > hideUntil) {
      decos.push(Decoration.node(pos, pos + node.nodeSize, { class: "fold-hidden" }));
      hiddenCount++;
      return;
    }
    if (hideUntil) { flushCount(); hideUntil = 0; foldedAt = -1; }
    if (isHeading) {
      const folded = !!node.attrs.folded;
      decos.push(Decoration.widget(pos + 1, (view) => caret(view, pos, folded), { side: -1, key: `c${pos}-${folded}`, ignoreSelection: true }));
      if (folded) { hideUntil = level; hiddenCount = 0; foldedAt = pos + node.nodeSize - 1; decos.push(Decoration.node(pos, pos + node.nodeSize, { class: "is-folded" })); }
    }
  });
  if (hideUntil) flushCount();
  return DecorationSet.create(doc, decos);
}

function caret(view: import("@tiptap/pm/view").EditorView, pos: number, folded: boolean) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "fold-caret";
  b.contentEditable = "false";
  b.setAttribute("aria-label", folded ? "Expand section" : "Collapse section");
  b.setAttribute("aria-expanded", String(!folded));
  b.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
  b.addEventListener("mousedown", (e) => e.preventDefault());
  b.addEventListener("click", (e) => {
    e.preventDefault();
    const node = view.state.doc.nodeAt(pos);
    if (!node || node.type.name !== "heading") return;
    view.dispatch(view.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, folded: !node.attrs.folded }));
  });
  return b;
}

function countChip(n: number) {
  const s = document.createElement("span");
  s.className = "fold-count";
  s.contentEditable = "false";
  s.textContent = `${n} ${n === 1 ? "block" : "blocks"} folded`;
  return s;
}

export const FoldHeadings = Extension.create({
  name: "foldHeadings",
  addGlobalAttributes() {
    return [{
      types: ["heading"],
      attributes: {
        folded: {
          default: false,
          parseHTML: (el) => el.getAttribute("data-folded") === "true",
          renderHTML: (attrs) => (attrs.folded ? { "data-folded": "true" } : {})
        }
      }
    }];
  },
  addCommands() {
    return {
      setAllFolded: (folded) => ({ tr, state, dispatch }) => {
        state.doc.forEach((node, pos) => {
          if (node.type.name === "heading" && !!node.attrs.folded !== folded) tr.setNodeMarkup(pos, undefined, { ...node.attrs, folded });
        });
        if (dispatch) dispatch(tr);
        return true;
      }
    };
  },
  addProseMirrorPlugins() {
    return [new Plugin({
      key,
      state: {
        init: (_, { doc }) => build(doc),
        apply: (tr, old) => (tr.docChanged ? build(tr.doc) : old)
      },
      props: { decorations: (state) => key.getState(state) }
    })];
  }
});
