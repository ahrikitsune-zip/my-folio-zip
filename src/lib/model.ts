// Data model. Everything the user creates is a record; records sync one file each.

export type ItemKind = "notebook" | "section" | "page";

export interface Item {
  kind: ItemKind;
  /** notebook: parent notebook or null · section: its notebook · page: its section, or a page for a sub-page */
  parentId: string | null;
  title: string;
  color?: string;
  order: number;
  pinned?: boolean;
  /** Pages only: picked when the page is created, never changed. */
  layout?: "flowing" | "canvas";
  trashedAt?: number | null;
  createdAt: number;
}

/** Page body. Phase 1 keeps plain text; phase 2 replaces it with blocks and tiles. */
export interface Content { text: string }

/** Shared across devices: where you were, and what you opened recently. */
export interface SharedState {
  lastOpened: { pageId: string; at: number } | null;
  recent: { pageId: string; at: number }[];
  /** Colors saved in the color picker, shared by every device. */
  swatches?: string[];
}

export type RecordData =
  | { type: "item"; item: Item }
  | { type: "content"; content: Content }
  | { type: "state"; state: SharedState }
  /** A version that lost a sync conflict, kept so nothing is ever silently lost (shown in page history later). */
  | { type: "history"; of: string; at: number; device: string; data: RecordData };

export interface Rec {
  id: string;
  updatedAt: number;
  device: string;
  data: RecordData;
}

export const STATE_ID = "state";
export const contentId = (pageId: string) => `c_${pageId}`;

export const newId = () => {
  const b = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(b, (x) => (x % 36).toString(36)).join("");
};

/** Newer wins; on an exact tie the device id decides, so every device picks the same winner. */
export const wins = (a: { updatedAt: number; device: string }, b: { updatedAt: number; device: string }) =>
  a.updatedAt > b.updatedAt || (a.updatedAt === b.updatedAt && a.device > b.device);

/** Section tab colors: light tint + text, dark-mode tint + text, and the solid dot. */
export const SECTION_COLORS = [
  { bg: "#FBEBD3", fg: "#7A4A06", dbg: "rgba(232,162,59,.18)", dfg: "#F2C27A", bar: "#E8A23B" },
  { bg: "#DCE7FA", fg: "#1E4A9A", dbg: "rgba(90,140,230,.22)", dfg: "#AFC8F7", bar: "#3E7BD6" },
  { bg: "#E9E1F8", fg: "#5A3A9E", dbg: "rgba(138,99,210,.24)", dfg: "#C9B3F2", bar: "#8A63D2" },
  { bg: "#CFEDE4", fg: "#0E5444", dbg: "rgba(46,158,131,.22)", dfg: "#8FDCC6", bar: "#2E9E83" },
  { bg: "#F9DCE5", fg: "#8A2848", dbg: "rgba(214,110,145,.22)", dfg: "#F4AFC5", bar: "#C2577A" },
  { bg: "#DEE4EF", fg: "#26344F", dbg: "rgba(127,143,174,.24)", dfg: "#C3CCDD", bar: "#7F8FAE" }
];
export const NOTEBOOK_COLORS = ["#2F5BEA", "#2E9E83", "#E8A23B", "#C2577A", "#8A63D2", "#7F9BEA", "#5E5E63"];
