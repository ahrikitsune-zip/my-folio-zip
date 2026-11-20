// Emoji or small picture in place of the color square, for notebooks, sections and pages (as in the old Folio).
import { useEffect, useRef, useState, type ReactNode } from "react";
import "emoji-picker-element";
import emojiData from "emoji-picker-element-data/en/emojibase/data.json?url";
import { usePrefs } from "../lib/prefs";
import { updateItem, type ItemRow } from "../lib/store";
import { openDialog, showToast } from "./overlays";

/** Quick picks shown above the full emoji list. */
const SOFT = "🌸 🌷 🌼 🍓 🍑 🧁 🍰 🎀 💖 💗 🦋 🐰 🐻 🧸 🌈 ☁️".split(" ");

declare module "react" {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    interface IntrinsicElements {
      "emoji-picker": React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> & { "data-source"?: string; class?: string };
    }
  }
}

/** The full emoji picker (search, categories, skin tones, recently used). Data ships with the app, so it works offline. */
function FullEmojiPicker({ onPick }: { onPick: (emoji: string) => void }) {
  const ref = useRef<HTMLElement>(null);
  const prefs = usePrefs();
  const dark = prefs.theme === "dark" || (prefs.theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const on = (e: Event) => { const u = (e as CustomEvent<{ unicode?: string }>).detail?.unicode; if (u) onPick(u); };
    el.addEventListener("emoji-click", on);
    return () => el.removeEventListener("emoji-click", on);
  }, [onPick]);
  return <emoji-picker ref={ref} data-source={emojiData} class={dark ? "dark" : "light"} />;
}

/** First visible character of what was typed or pasted (keeps multi-part emoji like 🏳️‍🌈 whole). */
function firstGrapheme(text: string) {
  const t = text.trim();
  if (!t) return "";
  const Seg = (Intl as unknown as { Segmenter?: new () => { segment(s: string): Iterable<{ segment: string }> } }).Segmenter;
  return Seg ? [...new Seg().segment(t)][0]?.segment ?? "" : [...t][0];
}

/** Crop to a centered square and shrink to 96px, so the picture stays tiny inside the synced note data. */
function squareThumb(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const S = 96, c = document.createElement("canvas");
      c.width = c.height = S;
      const k = Math.min(img.width, img.height);
      c.getContext("2d")!.drawImage(img, (img.width - k) / 2, (img.height - k) / 2, k, k, 0, 0, S, S);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Couldn't read that image.")); };
    img.src = url;
  });
}

/** The little mark before a name: picture, emoji, or the colored square/dot. */
export function ItemMark({ item, fallback }: { item: ItemRow; fallback: ReactNode }) {
  if (item.image) return <img className="mark-img" src={item.image} alt="" />;
  if (item.emoji) return <span className="mark-emo" aria-hidden="true">{item.emoji}</span>;
  return <>{fallback}</>;
}

function Picker({ item, close }: { item: ItemRow; close: () => void }) {
  const [typed, setTyped] = useState(item.emoji ?? "");
  const kind = item.kind === "notebook" ? "notebook" : item.kind === "section" ? "section" : "page";
  const save = async (patch: { emoji?: string; image?: string }) => {
    await updateItem(item.id, { emoji: patch.emoji || undefined, image: patch.image || undefined });
    close();
  };
  const upload = () => {
    const inp = document.createElement("input");
    inp.type = "file";
    inp.accept = "image/*";
    inp.onchange = async () => {
      const f = inp.files?.[0];
      if (!f) return;
      try { await save({ image: await squareThumb(f) }); } catch (e) { showToast((e as Error).message); }
    };
    inp.click();
  };
  return (
    <div className="emo">
      <h3>Icon for “{item.title || "Untitled page"}”</h3>
      <form className="emo-in" onSubmit={(e) => { e.preventDefault(); const g = firstGrapheme(typed); if (g) void save({ emoji: g }); }}>
        <input aria-label="Type or paste an emoji" placeholder="Paste an emoji" value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus />
        <button className="btn" type="submit" disabled={!firstGrapheme(typed)}>Use</button>
        <button className="btn" type="button" onClick={upload}>Image…</button>
      </form>
      <h4 className="emo-cat">Soft &amp; cute</h4>
      <div className="emo-grid">
        {SOFT.map((x) => (
          <button key={x} type="button" aria-label={`Use ${x}`} className={x === item.emoji ? "on" : ""} onClick={() => void save({ emoji: x })}>{x}</button>
        ))}
      </div>
      <h4 className="emo-cat">All emoji</h4>
      <FullEmojiPicker onPick={(x) => void save({ emoji: x })} />
      <div className="row end">
        {(item.emoji || item.image) && <button className="btn" onClick={() => void save({})}>Use the {kind === "page" ? "page icon" : "color"} again</button>}
        <button className="btn" onClick={close}>Cancel</button>
      </div>
    </div>
  );
}

export const pickIcon = (item: ItemRow) => openDialog("Choose an icon", (close) => <Picker item={item} close={close} />);
