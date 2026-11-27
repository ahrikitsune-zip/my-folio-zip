// Per-device preferences (not synced): panel layout, theme, collapsed notebooks.
import { useSyncExternalStore } from "react";
import { currentTheme, themeVars } from "./themes";

export type PanelMode = "pinned" | "unpinned" | "hidden";
export interface Prefs {
  left: PanelMode;
  right: PanelMode;
  theme: "system" | "light" | "dark";
  /** Which color theme (see themes.ts). */
  themeId: string;
  /** In dark mode the note page stays white unless this is on. */
  darkPage: boolean;
  /** How wide the writing area is. */
  pageWidth: "comfortable" | "wide" | "full";
  collapsed: string[];
  /** Canvas pages: keep the toolbar fixed under the tabs instead of floating above the tile. */
  fixedToolbar?: boolean;
  /** Your toolbar: button order, and the ones you hid. Empty = the standard toolbar. */
  toolbar?: { order: string[]; hidden: string[] };
  /** Font and text size for pages that don't pick their own. */
  pageFont?: "inter" | "lexend" | "serif" | "hand" | "mono";
  textSize?: "s" | "m" | "l";
  /** Hide handwriting written on top of pages (this device only). */
  hideInk?: boolean;
  /** Extras turned on (Tasks, Calendar, Pomodoro, Scratchpad, World clock, Summary). */
  extras?: string[];
  /** Widths of the pinned side panels, in pixels (drag their edges to change). */
  leftW?: number;
  rightW?: number;
}
const DEFAULTS: Prefs = { left: "pinned", right: "pinned", theme: "system", themeId: "sea-peony-rosewood", darkPage: false, pageWidth: "wide", collapsed: [] };

let prefs: Prefs = (() => {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem("folio.prefs") || "{}") }; } catch { return DEFAULTS; }
})();
const ls = new Set<() => void>();

export function setPrefs(patch: Partial<Prefs>) {
  prefs = { ...prefs, ...patch };
  try { localStorage.setItem("folio.prefs", JSON.stringify(prefs)); } catch { /* private mode */ }
  applyTheme();
  ls.forEach((l) => l());
}
export const usePrefs = () => useSyncExternalStore((l) => { ls.add(l); return () => ls.delete(l); }, () => prefs);
export const getPrefs = () => prefs;

export function applyTheme() {
  const dark = prefs.theme === "dark" || (prefs.theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.documentElement.dataset.page = dark && prefs.darkPage ? "dark" : "light";
  const t = currentTheme();
  const vars = themeVars(t, dark, prefs.darkPage);
  for (const [k, v] of Object.entries(vars)) document.documentElement.style.setProperty(k, v);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? t.dark.bg : t.light.bg);
}
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyTheme);
