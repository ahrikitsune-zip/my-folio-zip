// Color math for the picker, plus turning any picked color into a full section-tab palette.
import { SECTION_COLORS } from "./model";

export interface RGB { r: number; g: number; b: number }
export interface HSV { h: number; s: number; v: number }

const clamp = (n: number, lo = 0, hi = 255) => Math.min(hi, Math.max(lo, n));

export function hexToRgb(hex: string): RGB | null {
  const m = hex.trim().replace(/^#/, "").match(/^([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const n = parseInt(h, 16);
  return { r: n >> 16, g: (n >> 8) & 255, b: n & 255 };
}
export const rgbToHex = ({ r, g, b }: RGB) => "#" + [r, g, b].map((x) => Math.round(clamp(x)).toString(16).padStart(2, "0")).join("").toUpperCase();

export function rgbToHsv({ r, g, b }: RGB): HSV {
  const R = r / 255, G = g / 255, B = b / 255;
  const max = Math.max(R, G, B), min = Math.min(R, G, B), d = max - min;
  let h = 0;
  if (d) h = max === R ? ((G - B) / d) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return { h: (h * 60 + 360) % 360, s: max ? d / max : 0, v: max };
}
export function hsvToRgb({ h, s, v }: HSV): RGB {
  const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return { r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 };
}

const mix = (a: RGB, b: RGB, t: number): RGB => ({ r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t });
const WHITE = { r: 255, g: 255, b: 255 }, BLACK = { r: 0, g: 0, b: 0 };
function luminance({ r, g, b }: RGB) {
  const f = (c: number) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
const contrast = (a: RGB, b: RGB) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

export interface TabPalette { bg: string; fg: string; dbg: string; dfg: string; bar: string }

/** Any color → a soft tab: pastel chip with readable text in light mode, a translucent chip with light text in dark mode. */
export function paletteFrom(hex: string): TabPalette {
  const c = hexToRgb(hex) ?? { r: 232, g: 162, b: 59 };
  const bg = mix(c, WHITE, 0.8);
  // Darken the text until it reads well on the chip (aim for 4.5:1).
  let fg = mix(c, BLACK, 0.45);
  for (let t = 0.45; t < 0.9 && contrast(fg, bg) < 4.5; t += 0.05) fg = mix(c, BLACK, t);
  const darkPane = { r: 27, g: 27, b: 31 };
  let dfg = mix(c, WHITE, 0.45);
  for (let t = 0.45; t < 0.95 && contrast(dfg, darkPane) < 6; t += 0.05) dfg = mix(c, WHITE, t);
  return { bg: rgbToHex(bg), fg: rgbToHex(fg), dbg: `rgba(${Math.round(c.r)},${Math.round(c.g)},${Math.round(c.b)},.22)`, dfg: rgbToHex(dfg), bar: rgbToHex(c) };
}

/** Section colors were first stored as a preset number; now any hex works. */
export function sectionPalette(color: string | undefined): TabPalette {
  if (!color) return SECTION_COLORS[0];
  if (/^\d+$/.test(color)) return SECTION_COLORS[Number(color) % SECTION_COLORS.length];
  return paletteFrom(color);
}
/** The solid color behind any stored value (preset number or hex). */
export const solid = (color: string | undefined) => (color && /^\d+$/.test(color) ? SECTION_COLORS[Number(color) % SECTION_COLORS.length].bar : color || SECTION_COLORS[0].bar);
