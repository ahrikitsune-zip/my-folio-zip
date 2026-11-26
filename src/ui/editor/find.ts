// Find text in an editor (for opening a search result): returns the range of the first match.
import type { Editor } from "@tiptap/react";

const fold = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function findRange(editor: Editor, query: string): { from: number; to: number } | null {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  // Try the whole phrase first, then the first word that appears.
  for (const w of [words.join(" "), ...words]) {
    let hit: { from: number; to: number } | null = null;
    editor.state.doc.descendants((node, pos) => {
      if (hit) return false;
      if (!node.isText || !node.text) return;
      const i = fold(node.text).indexOf(w);
      if (i >= 0) hit = { from: pos + i, to: pos + i + w.length };
    });
    if (hit) return hit;
  }
  return null;
}

/** Briefly highlight an element (a note or tile found by search) and bring it into view. */
export function flash(el: Element | null) {
  if (!el) return;
  el.scrollIntoView({ block: "center", behavior: "smooth" });
  el.classList.add("found");
  setTimeout(() => el.classList.remove("found"), 1800);
}
