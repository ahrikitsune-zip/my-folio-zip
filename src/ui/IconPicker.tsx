// Emoji or small picture in place of the color square, for notebooks, sections and pages (as in the old Folio).
import { useState, type ReactNode } from "react";
import { updateItem, type ItemRow } from "../lib/store";
import { openDialog, showToast } from "./overlays";

const EMOJI: Record<string, string> = {
  "Soft & cute": "🌸 🌷 🌼 🍓 🍑 🧁 🍰 🎀 💖 💗 🦋 🐰 🐻 🧸 🌈 ☁️ 🌙 ⭐ 🍵 🪴 🌿 🍄 🐚 🕯️",
  Work: "💼 🏢 📁 🗂️ 📋 📌 📎 🗓️ 📅 ✅ ☑️ 📝 🧾 📊 📈 🧮 💡 🎯 🚀 ⏱️ 🔔 📣 🤝 🏷️",
  Tech: "💻 🖥️ ⌨️ 🖱️ 🖨️ 📱 🔌 🔋 💾 🗄️ 🌐 📡 🛰️ 🔐 🔒 🔑 🛡️ 🧰 🔧 🛠️ ⚙️ 🐞 🧪 ☁️",
  Personal: "🏠 ❤️ 💜 🌹 🎮 🎧 🎵 🎬 📚 📖 ✈️ 🧳 🗺️ 🏋️ 🍳 ☕ 🛒 💰 🎁 🐶 🐱 🌱 🧠 ⭐",
  Symbols: "🔴 🟠 🟡 🟢 🔵 🟣 🟤 ⚫ ⚪ 🟥 🟧 🟨 🟩 🟦 🟪 ⬛ 🔥 ✨ ⚡ 🌙 ☀️ 🌊 🍀 💎"
};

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
      <div className="emo-scroll">
        {Object.entries(EMOJI).map(([cat, list]) => (
          <section key={cat}>
            <h4 className="emo-cat">{cat}</h4>
            <div className="emo-grid">
              {list.split(" ").map((x, i) => (
                <button key={cat + i} type="button" aria-label={`Use ${x}`} className={x === item.emoji ? "on" : ""} onClick={() => void save({ emoji: x })}>{x}</button>
              ))}
            </div>
          </section>
        ))}
      </div>
      <p className="emo-hint">Any other emoji: Windows key + . on Windows, Ctrl + Cmd + Space on a Mac, or the emoji key on your phone keyboard.</p>
      <div className="row end">
        {(item.emoji || item.image) && <button className="btn" onClick={() => void save({})}>Use the {kind === "page" ? "page icon" : "color"} again</button>}
        <button className="btn" onClick={close}>Cancel</button>
      </div>
    </div>
  );
}

export const pickIcon = (item: ItemRow) => openDialog("Choose an icon", (close) => <Picker item={item} close={close} />);
