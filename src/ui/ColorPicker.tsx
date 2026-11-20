// Folio's color picker: shade area, hue bar, hex + RGB fields, presets and saved swatches (synced).
import { useEffect, useState, type PointerEvent as RPE } from "react";
import { hexToRgb, hsvToRgb, rgbToHex, rgbToHsv, type HSV } from "../lib/color";
import { saveSwatches, sharedState, useApp } from "../lib/store";

export const PRESETS = ["#EA9D34", "#D7827E", "#B4637A", "#907AA9", "#286983", "#56949F", "#F6C177", "#EBBCBA", "#C4A7E7", "#9CCFD8"];

export function ColorPicker({ value, onChange }: { value: string; onChange: (hex: string) => void }) {
  const app = useApp();
  const saved = sharedState(app).swatches ?? [];
  const [hsv, setHsv] = useState<HSV>(() => rgbToHsv(hexToRgb(value) ?? { r: 232, g: 162, b: 59 }));
  const [hexText, setHexText] = useState(value.toUpperCase());
  const [editing, setEditing] = useState(false);
  const rgb = hsvToRgb(hsv);
  const hex = rgbToHex(rgb);

  // Keep the field and the parent in step with drags.
  useEffect(() => { setHexText(hex); onChange(hex); }, [hex]); // eslint-disable-line react-hooks/exhaustive-deps

  const setFromHex = (h: string) => { const c = hexToRgb(h); if (c) setHsv(rgbToHsv(c)); };
  const drag = (fn: (x: number, y: number) => void) => (e: RPE) => {
    const el = e.currentTarget as HTMLDivElement;
    e.preventDefault();
    el.focus();
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent | RPE) => {
      const r = el.getBoundingClientRect();
      fn(Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height)));
    };
    move(e);
    const up = () => { el.removeEventListener("pointermove", move as EventListener); el.removeEventListener("pointerup", up); };
    el.addEventListener("pointermove", move as EventListener);
    el.addEventListener("pointerup", up);
  };
  const channel = (k: "r" | "g" | "b", v: string) => {
    const n = Math.min(255, Math.max(0, parseInt(v || "0", 10) || 0));
    setHsv(rgbToHsv({ ...rgb, [k]: n }));
  };
  const nudge = (axis: "s" | "v" | "h", d: number) =>
    setHsv((p) => ({ ...p, [axis]: axis === "h" ? (p.h + d * 360 + 360) % 360 : Math.min(1, Math.max(0, p[axis] + d)) }));

  return (
    <div className="cp">
      <div className="cp-sv" style={{ background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(${hsv.h} 100% 50%))` }}
        onPointerDown={drag((x, y) => setHsv((p) => ({ ...p, s: x, v: 1 - y })))}
        role="slider" tabIndex={0} aria-label="Shade" aria-valuetext={hex} aria-valuenow={Math.round(hsv.s * 100)}
        onKeyDown={(e) => {
          const d = e.shiftKey ? 0.1 : 0.02;
          if (e.key === "ArrowRight") nudge("s", d); else if (e.key === "ArrowLeft") nudge("s", -d);
          else if (e.key === "ArrowUp") nudge("v", d); else if (e.key === "ArrowDown") nudge("v", -d); else return;
          e.preventDefault();
        }}>
        <span className="cp-knob" style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: hex }} />
      </div>
      <div className="cp-hue" onPointerDown={drag((x) => setHsv((p) => ({ ...p, h: Math.min(359.9, x * 360) })))}
        role="slider" tabIndex={0} aria-label="Hue" aria-valuemin={0} aria-valuemax={360} aria-valuenow={Math.round(hsv.h)}
        onKeyDown={(e) => { if (e.key === "ArrowRight") nudge("h", 1 / 72); else if (e.key === "ArrowLeft") nudge("h", -1 / 72); else return; e.preventDefault(); }}>
        <span className="cp-knob" style={{ left: `${(hsv.h / 360) * 100}%`, top: "50%", background: `hsl(${hsv.h} 100% 50%)` }} />
      </div>
      <div className="cp-row">
        <span className="cp-prev" style={{ background: hex }} />
        <label className="cp-f hex">Hex<input value={hexText} spellCheck={false} onChange={(e) => { setHexText(e.target.value); setFromHex(e.target.value); }} /></label>
        {(["r", "g", "b"] as const).map((k) => (
          <label key={k} className="cp-f">{k.toUpperCase()}<input inputMode="numeric" value={Math.round(rgb[k])} onChange={(e) => channel(k, e.target.value)} /></label>
        ))}
      </div>
      <div className="cp-h"><span>Presets</span></div>
      <div className="cp-sw">
        {PRESETS.map((c) => <button type="button" key={c} aria-label={`Use ${c}`} className={c === hex ? "on" : ""} style={{ background: c }} onClick={() => setFromHex(c)} />)}
      </div>
      <div className="cp-h">
        <span>Saved</span>
        <span className="sp" />
        {!saved.includes(hex) && <button type="button" className="cp-link" onClick={() => void saveSwatches([...saved, hex].slice(-24))}>Save this color</button>}
        {saved.length > 0 && <button type="button" className="cp-link" onClick={() => setEditing(!editing)}>{editing ? "Done" : "Edit"}</button>}
      </div>
      <div className={`cp-sw${editing ? " editing" : ""}`}>
        {saved.length === 0 && <span className="cp-empty">Colors you save show up here on all your devices.</span>}
        {saved.map((c) => (
          <button type="button" key={c} aria-label={editing ? `Remove ${c}` : `Use ${c}`} className={c === hex ? "on" : ""} style={{ background: c }}
            onClick={() => (editing ? void saveSwatches(sharedState().swatches!.filter((x) => x !== c)) : setFromHex(c))}>
            {editing && <span className="cp-x" aria-hidden="true">×</span>}
          </button>
        ))}
      </div>
    </div>
  );
}
