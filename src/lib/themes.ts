// My Folio's themes. Each has a light and a dark mode and its own section colors.
// The note page stays white in every theme unless "dark note page" is on.
import { BLACK, WHITE, contrast, hexToRgb, mix, paletteFrom, rgbToHex, type RGB, type TabPalette } from "./color";
import { getPrefs } from "./prefs";

interface Core { bg: string; pane: string; line: string; fg: string; accent: string }
export interface Theme {
  id: string;
  name: string;
  light: Core;
  dark: Core;
  /** Section colors, same order in both modes (dark ones are lighter so tab text stays readable). */
  sections: { light: string[]; dark: string[] };
}

const NIGHT: Core = { bg: "#1C1D24", pane: "#23242D", line: "#33353F", fg: "#ECEDF2", accent: "#A8C8F0" };
const PEONY_NIGHT: Core = { ...NIGHT, bg: "#1C2027", pane: "#232A33", line: "#333C47", accent: "#F7C8D3" };
const SEA_DAY = (accent: string): Core => ({ bg: "#F5F9FC", pane: "#E6EFF5", line: "#D2E0EA", fg: "#27456C", accent });

export const THEMES: Theme[] = [
  { id: "sea-peony-rosewood", name: "Sea & peony", light: SEA_DAY("#B46A72"), dark: PEONY_NIGHT,
    sections: { light: ["#99BFD5", "#F7C8D3", "#A8B58A", "#B46A72"], dark: ["#99BFD5", "#F7C8D3", "#C2CEA6", "#DB98A0"] } },
  { id: "sea-peony", name: "Sea & peony, coral", light: SEA_DAY("#C84A5A"), dark: PEONY_NIGHT,
    sections: { light: ["#99BFD5", "#F7C8D3", "#A8B58A", "#E95C6C"], dark: ["#99BFD5", "#F7C8D3", "#C2CEA6", "#F28A96"] } },
  { id: "parisian", name: "Parisian café",
    light: { bg: "#F9F7F5", pane: "#EEE9EC", line: "#DDD5DD", fg: "#3A3348", accent: "#7A6890" },
    dark: { ...NIGHT, bg: "#1E1C26", pane: "#25232F", line: "#36333F", accent: "#EBA3B5" },
    sections: { light: ["#E18299", "#679F9F", "#877499", "#7BA9DA"], dark: ["#EBA3B5", "#8CC4C4", "#B3A2C6", "#9EC3EA"] } },
  { id: "sea-coral", name: "Sea & coral", light: SEA_DAY("#C84A5A"),
    dark: { ...NIGHT, bg: "#1A2030", pane: "#212839", line: "#313A50", accent: "#99BFD5" },
    sections: { light: ["#99BFD5", "#ECCCA6", "#F7A088", "#E95C6C"], dark: ["#99BFD5", "#ECCCA6", "#F7A088", "#F28A96"] } },
  { id: "peony-sage", name: "Peony & sage",
    light: { bg: "#FFFAF2", pane: "#F7EEEC", line: "#EADBD8", fg: "#2D3A47", accent: "#B46A72" }, dark: PEONY_NIGHT,
    sections: { light: ["#F7C8D3", "#A8B58A", "#A9B7C6", "#B46A72"], dark: ["#F7C8D3", "#C2CEA6", "#BCC9D6", "#DB98A0"] } },
  { id: "neutral", name: "Neutral pastels",
    light: { bg: "#F6F3ED", pane: "#EEEAE3", line: "#DFD9CF", fg: "#3A3A40", accent: "#557C96" },
    dark: { ...NIGHT, accent: "#CCE6F0" },
    sections: { light: ["#BFDDEA", "#EFC7C6", "#D6CDEB", "#D3EBC6"], dark: ["#CCE6F0", "#EFC7C6", "#DAD3ED", "#DFF0D4"] } },
  { id: "lilac-dusk", name: "Lilac dusk",
    light: { bg: "#F7F5FB", pane: "#ECE8F5", line: "#DCD6EA", fg: "#3B3552", accent: "#7458AE" },
    dark: { ...NIGHT, bg: "#1D1B27", pane: "#24212F", line: "#352F45", accent: "#C9B8F2" },
    sections: { light: ["#C9B8F2", "#A7DCC8", "#F5B8C9", "#A8C4EC"], dark: ["#D3C5F5", "#A7DCC8", "#F5B8C9", "#B5CDF0"] } },
  { id: "cloud-night", name: "Cloud & night",
    light: { bg: "#F5F6F8", pane: "#EAECF1", line: "#DADDE5", fg: "#2F3240", accent: "#3F6FB0" }, dark: NIGHT,
    sections: { light: ["#A8C8F0", "#E6DCBC", "#F4B6C2", "#B8DFC4"], dark: ["#A8C8F0", "#E6DCBC", "#F4B6C2", "#B8DFC4"] } }
];
export const DEFAULT_THEME = THEMES[0].id;

export const currentTheme = () => THEMES.find((t) => t.id === getPrefs().themeId) ?? THEMES[0];
export const isDark = () => document.documentElement.dataset.theme === "dark";

const rgba = (hex: string, a: number) => { const c = hexToRgb(hex)!; return `rgba(${c.r},${c.g},${c.b},${a})`; };
const H = (c: RGB) => rgbToHex(c);
/** Move `from` toward `to` until it reaches the contrast target against `bg`. */
function readable(from: RGB, to: RGB, bg: RGB, target: number, start = 0) {
  let c = mix(from, to, start);
  for (let t = start; t < 1 && contrast(c, bg) < target; t += 0.04) c = mix(from, to, t);
  return c;
}

/** Every CSS color variable for one theme and mode. */
export function themeVars(t: Theme, dark: boolean, darkPage: boolean): Record<string, string> {
  const k = dark ? t.dark : t.light;
  const bg = hexToRgb(k.bg)!, pane = hexToRgb(k.pane)!, fg = hexToRgb(k.fg)!, accent = hexToRgb(k.accent)!;
  const surface = dark ? mix(pane, fg, 0.05) : mix(bg, WHITE, 0.6);
  const muted = readable(mix(fg, pane, 0.35), fg, pane, 4.6);
  const faint = mix(fg, pane, 0.5);
  const accentInk = dark ? readable(accent, WHITE, pane, 7) : readable(accent, BLACK, mix(pane, accent, 0.13), 4.6);
  const dn = t.dark;
  const vars: Record<string, string> = {
    "--bg": k.bg, "--pane": k.pane, "--surface": H(surface), "--fg": k.fg, "--muted": H(muted), "--faint": H(faint),
    "--line": k.line, "--line-soft": H(mix(hexToRgb(k.line)!, bg, 0.45)), "--hover": rgba(k.fg, dark ? 0.06 : 0.07),
    "--accent": k.accent, "--accent-fg": dark ? k.bg : "#FFFFFF", "--accent-soft": rgba(k.accent, dark ? 0.15 : 0.13), "--accent-ink": H(accentInk),
    "--danger": dark ? "#F08A9C" : "#A3364F", "--danger-soft": dark ? "rgba(240,138,156,.14)" : "rgba(163,54,79,.1)",
    "--logo": t.light.accent,
    "--page-bg": "#FFFFFF", "--page-fg": dark ? "#2B2B33" : k.fg, "--page-muted": dark ? "#6B6B73" : H(muted),
    "--page-line": dark ? "#E2E2E6" : k.line
  };
  if (dark && darkPage) Object.assign(vars, { "--page-bg": H(mix(hexToRgb(dn.pane)!, hexToRgb(dn.fg)!, 0.04)), "--page-fg": dn.fg, "--page-muted": H(mix(hexToRgb(dn.fg)!, hexToRgb(dn.pane)!, 0.35)), "--page-line": dn.line });
  return vars;
}

/* ---------- section colors ---------- */

/** Stored section colors are either a preset number (follows the theme) or a hex picked by hand. */
export const sectionPresets = () => currentTheme().sections.light;
export const solid = (color: string | undefined) => {
  const p = sectionPresets();
  return !color ? p[0] : /^\d+$/.test(color) ? p[Number(color) % p.length] : color;
};
export function sectionPalette(color: string | undefined): TabPalette & { dbar: string } {
  const t = currentTheme();
  if (!color || /^\d+$/.test(color)) {
    const i = Number(color ?? 0) % t.sections.light.length;
    const l = paletteFrom(t.sections.light[i], t.dark.pane), d = paletteFrom(t.sections.dark[i], t.dark.pane);
    return { bg: l.bg, fg: l.fg, bar: l.bar, dbg: d.dbg, dfg: d.dfg, dbar: d.bar };
  }
  const p = paletteFrom(color, t.dark.pane);
  return { ...p, dbar: p.dfg };
}
/** Colors offered in the color picker: this theme's section colors, both modes, plus its accents. */
export const pickerPresets = () => {
  const t = currentTheme();
  return [...new Set([...t.sections.light, t.light.accent, ...t.sections.dark, t.dark.accent].map((c) => c.toUpperCase()))].slice(0, 10);
};
