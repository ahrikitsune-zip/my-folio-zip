// Page covers (a color, a pattern or your photo across the top) and page background colors.
// Set them on a page, or for every page in a section (a page's own choice wins).
import { getItem, imageUrl, sectionOf, updateItem, useApp, type ItemRow } from "../lib/store";
import type { Item } from "../lib/model";
import { storeImages } from "../lib/images";
import { ColorPicker } from "./ColorPicker";
import { openDialog } from "./overlays";

type Cover = NonNullable<Item["cover"]>;
export const COVER_COLORS = ["#F7C8D3", "#FBE2D3", "#FBEFC4", "#DCEAD5", "#CFEDE4", "#D8E9F3", "#DCE7FA", "#E6DEF3"];
const PATTERNS = ["dots", "stripes", "grid", "waves"] as const;
export const PAGE_BGS = ["#FFFDF8", "#FDF6F7", "#F6FAF7", "#F5F8FC", "#FBF8F2", "#F8F5FC"];

/** The cover and background a page shows: its own, else its section's. "none" switches the section's off for one page. */
export function pageDecor(page: ItemRow | undefined) {
  const sec = sectionOf(page);
  const cover = page?.cover ?? sec?.cover ?? null;
  const bg = page?.pageBg ?? sec?.pageBg ?? null;
  return { cover: cover && cover.kind !== "none" ? cover : null, bg: bg && bg !== "none" ? bg : null };
}

export function coverStyle(c: Cover): React.CSSProperties {
  if (c.kind === "image") { const url = imageUrl(c.value); return url ? { backgroundImage: `url(${url})`, backgroundSize: "cover", backgroundPosition: "center" } : { background: "#E6E6EA" }; }
  if (c.kind === "pattern") {
    const [p, col] = c.value.split(":");
    const fg = "rgba(255,255,255,.55)";
    const bgs: Record<string, string> = {
      dots: `radial-gradient(${fg} 2px, transparent 2.5px) 0 0 / 18px 18px, ${col}`,
      stripes: `repeating-linear-gradient(45deg, ${fg} 0 8px, transparent 8px 20px), ${col}`,
      grid: `linear-gradient(${fg} 1.5px, transparent 1.5px) 0 0 / 22px 22px, linear-gradient(90deg, ${fg} 1.5px, transparent 1.5px) 0 0 / 22px 22px, ${col}`,
      waves: `radial-gradient(circle at 50% 0, transparent 14px, ${fg} 15px, ${fg} 18px, transparent 19px) 0 0 / 40px 22px, ${col}`
    };
    return { background: bgs[p] ?? col };
  }
  return { background: `linear-gradient(120deg, ${c.value}, color-mix(in srgb, ${c.value} 55%, #ffffff))` };
}

export function CoverBanner({ page }: { page: ItemRow }) {
  useApp();
  const { cover } = pageDecor(page);
  if (!cover) return null;
  return (
    <div className="page-cover" style={coverStyle(cover)}>
      <button className="cover-edit" onClick={() => openDecor(page.id)}>Change cover</button>
    </div>
  );
}

function Decor({ id, close }: { id: string; close: () => void }) {
  const app = useApp();
  const page = getItem(id, app);
  if (!page) return null;
  const sec = sectionOf(page, app);
  const { cover, bg } = pageDecor(page);
  const setCover = (c: Cover | null) => void updateItem(id, { cover: c ?? { kind: "none", value: "" } });
  const pickPhoto = () => {
    const input = document.createElement("input");
    input.type = "file"; input.accept = "image/*";
    input.onchange = async () => { const [img] = await storeImages([...(input.files ?? [])]); if (img) setCover({ kind: "image", value: img }); };
    input.click();
  };
  const same = (c: Cover) => cover?.kind === c.kind && cover.value === c.value;
  return (
    <div className="decor">
      <h3>Cover and background</h3>
      <div className="lbl-sm">Cover</div>
      <div className="cover-grid">
        <button className={`cover-opt none${!cover ? " on" : ""}`} onClick={() => setCover(null)}>None</button>
        {COVER_COLORS.map((c) => { const v: Cover = { kind: "color", value: c }; return <button key={c} aria-label={`Color cover ${c}`} className={`cover-opt${same(v) ? " on" : ""}`} style={coverStyle(v)} onClick={() => setCover(v)} />; })}
        {PATTERNS.map((p, i) => { const v: Cover = { kind: "pattern", value: `${p}:${COVER_COLORS[(i * 2 + 1) % COVER_COLORS.length]}` }; return <button key={p} aria-label={`${p} pattern cover`} className={`cover-opt${cover?.kind === "pattern" && cover.value.startsWith(p) ? " on" : ""}`} style={coverStyle(v)} onClick={() => setCover(v)} />; })}
        <button className={`cover-opt photo${cover?.kind === "image" ? " on" : ""}`} style={cover?.kind === "image" ? coverStyle(cover) : undefined} onClick={pickPhoto}>{cover?.kind === "image" ? "" : "Your photo…"}</button>
      </div>
      <div className="lbl-sm">Page background</div>
      <div className="swatches">
        <button className={`swatch-auto${!bg ? " on" : ""}`} onClick={() => void updateItem(id, { pageBg: "none" })}>White</button>
        {PAGE_BGS.map((c) => <button key={c} aria-label={`Background ${c}`} className={bg === c ? "on" : ""} style={{ background: c }} onClick={() => void updateItem(id, { pageBg: c })} />)}
        <button className="swatch-more" aria-label="Any background color" onClick={() => {
          let picked = bg ?? "#FFFDF8";
          close();
          openDialog("Page background", (c2) => (
            <div>
              <h3>Page background</h3>
              <ColorPicker value={picked} onChange={(h) => (picked = h)} />
              <p className="muted small">Light colors keep your writing easy to read.</p>
              <div className="row end"><button className="btn" onClick={c2}>Cancel</button><button className="btn primary" onClick={() => { c2(); void updateItem(id, { pageBg: picked }); }}>Apply</button></div>
            </div>
          ));
        }}>+</button>
      </div>
      {sec && (
        <button className="btn wide ghost" onClick={() => {
          void updateItem(sec.id, { cover: cover ?? null, pageBg: bg ?? null });
          void updateItem(id, { cover: undefined, pageBg: undefined });
          close();
        }}>Use for every page in “{sec.title}”</button>
      )}
      <div className="row end"><button className="btn primary" onClick={close}>Done</button></div>
    </div>
  );
}
export const openDecor = (id: string) => openDialog("Cover and background", (close) => <Decor id={id} close={close} />);
