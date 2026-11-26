// Data model. Everything the user creates is a record; records sync one file each.

export type ItemKind = "notebook" | "section" | "page" | "note" | "tile" | "template";

export interface Item {
  kind: ItemKind;
  /** notebook: parent notebook or null · section: its notebook · page: its section, or a page for a sub-page · note: its sticky board (a page) */
  parentId: string | null;
  title: string;
  color?: string;
  /** Shown instead of the color square: one emoji, or a tiny square picture (data URL, ~96px). */
  emoji?: string;
  image?: string;
  order: number;
  pinned?: boolean;
  /** Pages only: picked when the page is created, never changed. */
  layout?: "flowing" | "canvas" | "board";
  /** Sticky notes only: width in board columns, and a height (px) you dragged it to (null = fits its text). */
  w?: number;
  h?: number | null;
  /** Canvas tiles only: position (px from the top-left of the canvas; w above is the width in px), look and parts. */
  x?: number;
  y?: number;
  tstyle?: "stripe" | "header" | "tint" | "plain";
  showTitle?: boolean;
  progress?: boolean;
  collapsible?: boolean;
  collapsed?: boolean;
  /** Sections (and sticky boards): how pages or notes are ordered. Default "manual" = your own drag order. */
  pageSort?: "manual" | "edited" | "created" | "title";
  trashedAt?: number | null;
  /** Pages (and sections, as the default for their pages): the font and text size to write in. */
  font?: "inter" | "lexend" | "serif" | "hand" | "mono";
  /** Pages (and sections, as the default): a cover across the top, and a background color. "none" turns the section's off. */
  cover?: { kind: "color" | "pattern" | "image" | "none"; value: string } | null;
  pageBg?: string | null;
  textSize?: "s" | "m" | "l";
  /** Put away in the Archive: hidden from lists, kept, and easy to bring back. */
  archivedAt?: number | null;
  /** Sections only: the template new pages start from. */
  templateId?: string | null;
  /** Starred: shows in the Favorites view. */
  favorite?: boolean;
  /** Deleted for good from the Trash. Kept as a tiny empty marker so other devices delete it too. */
  purged?: boolean;
  createdAt: number;
}

/** Page body: a rich-text document (TipTap/ProseMirror JSON). `text` is the phase 1 plain-text body, read once and converted. */
export interface Content { text?: string; doc?: DocJSON; /** Handwriting on top of the page (write-on-the-page / canvas pen layer). */ ink?: unknown[] }
export interface DocJSON { type: string; content?: DocJSON[]; attrs?: Record<string, unknown>; text?: string; marks?: { type: string; attrs?: Record<string, unknown> }[] }

/** Shared across devices: where you were, and what you opened recently. */
export interface SharedState {
  lastOpened: { pageId: string; at: number } | null;
  recent: { pageId: string; at: number }[];
  /** Colors saved in the color picker, shared by every device. */
  swatches?: string[];
  /** The look new canvas tiles start with ("Make this the default for new tiles"). */
  tileDefaults?: { tstyle?: string; color?: string; showTitle?: boolean; progress?: boolean; collapsible?: boolean };
  /** Extras: the scratchpad's text, and the world clock's time zones (IANA names). */
  scratch?: string;
  clocks?: string[];
}

export type RecordData =
  | { type: "item"; item: Item }
  | { type: "content"; content: Content }
  | { type: "state"; state: SharedState }
  /** A picture used in a page, note or tile (already shrunk). `data` is base64; the whole record is encrypted like everything else. */
  | { type: "image"; image: { mime: string; data: string; w: number; h: number } }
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

/** Rosé palette: love, pine, iris, gold, foam, rose, subtle. */
export const NOTEBOOK_COLORS = ["#B4637A", "#286983", "#907AA9", "#EA9D34", "#56949F", "#D7827E", "#797593"];
