// Pictures in the editor: a single image (resize, align, caption, rotate, crop, full screen) and a gallery.
// Images are saved as their own encrypted records; the page only holds their ids.
import { useRef, useState } from "react";
import { Extension, Node, mergeAttributes } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps, type Editor } from "@tiptap/react";
import { Plugin } from "@tiptap/pm/state";
import { imageInfo, imageUrl, useApp } from "../../lib/store";
import { storeImages, transform } from "../../lib/images";
import { confirmBox, openDialog, showToast } from "../overlays";
import { openViewer } from "../ImageViewer";
import { openMarkup } from "../Markup";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    folioImages: { insertImages: (ids: string[], at?: number) => ReturnType };
  }
}

const S = ({ d, size = 16 }: { d: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);
const ICONS = {
  left: "M4 6h16M4 10h8M4 14h8M4 18h16", center: "M4 6h16M8 10h8M8 14h8M4 18h16", right: "M4 6h16M12 10h8M12 14h8M4 18h16", full: "M3 5h18v14H3z",
  rotate: "M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7", crop: "M6 2v14a2 2 0 0 0 2 2h14M2 6h14a2 2 0 0 1 2 2v14", caption: "M4 6h16M4 12h10M4 18h7",
  expand: "M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7", save: "M12 3v12m0 0-4-4m4 4 4-4M5 21h14", trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
  add: "M12 5v14M5 12h14", markup: "M3 21l3.5-1 11-11-2.5-2.5-11 11zM14 6l2.5 2.5"
};

/** Save a picture to the device (from the full-screen viewer or the image bar). */
export function downloadImage(id: string, name = "My Folio picture") {
  const url = imageUrl(id);
  const info = imageInfo(id);
  if (!url) return;
  const ext = (info?.mime.split("/")[1] ?? "png").replace("jpeg", "jpg").replace("svg+xml", "svg");
  const a = document.createElement("a");
  a.href = url; a.download = `${name}.${ext}`;
  a.click();
}

/* ---------------- crop ---------------- */

function CropBox({ url, done }: { url: string; done: (box: { x: number; y: number; w: number; h: number } | null) => void }) {
  const [box, setBox] = useState({ x: 0.05, y: 0.05, w: 0.9, h: 0.9 });
  const wrap = useRef<HTMLDivElement>(null);
  const drag = (e: React.PointerEvent, part: "move" | "nw" | "ne" | "sw" | "se") => {
    e.preventDefault(); e.stopPropagation();
    const r = wrap.current!.getBoundingClientRect();
    const start = { px: e.clientX, py: e.clientY, ...box };
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - start.px) / r.width, dy = (ev.clientY - start.py) / r.height;
      let { x, y, w, h } = start;
      const min = 0.05;
      if (part === "move") { x = Math.min(1 - w, Math.max(0, x + dx)); y = Math.min(1 - h, Math.max(0, y + dy)); }
      if (part.includes("w")) { const nx = Math.min(x + w - min, Math.max(0, x + dx)); w = w + (x - nx); x = nx; }
      if (part.includes("e")) w = Math.min(1 - x, Math.max(min, w + dx));
      if (part.includes("n")) { const ny = Math.min(y + h - min, Math.max(0, y + dy)); h = h + (y - ny); y = ny; }
      if (part.includes("s")) h = Math.min(1 - y, Math.max(min, h + dy));
      setBox({ x, y, w, h });
    };
    const up = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); };
    addEventListener("pointermove", move); addEventListener("pointerup", up);
  };
  const pct = (v: number) => `${v * 100}%`;
  return (
    <div className="crop">
      <h3>Crop</h3>
      <div ref={wrap} className="crop-area">
        <img src={url} alt="" draggable={false} />
        <div className="crop-box" style={{ left: pct(box.x), top: pct(box.y), width: pct(box.w), height: pct(box.h) }} onPointerDown={(e) => drag(e, "move")}>
          {(["nw", "ne", "sw", "se"] as const).map((c) => <span key={c} className={`crop-h ${c}`} onPointerDown={(e) => drag(e, c)} />)}
        </div>
      </div>
      <p className="muted">Drag the corners, or drag the box to move it. The original picture is kept in your page history.</p>
      <div className="row end">
        <button className="btn" onClick={() => done(null)}>Cancel</button>
        <button className="btn primary" onClick={() => done(box)}>Crop</button>
      </div>
    </div>
  );
}
function cropImage(id: string, apply: (newId: string) => void) {
  const url = imageUrl(id), info = imageInfo(id);
  if (!url || !info) return;
  openDialog("Crop picture", (close) => (
    <CropBox url={url} done={async (box) => { close(); if (box) apply(await transform(url, info.mime, { crop: box })); }} />
  ));
}

/* ---------------- one picture ---------------- */

function ImageView({ node, updateAttributes, selected, deleteNode, editor, getPos }: NodeViewProps) {
  useApp(); // re-render when the picture arrives from another device
  const { src, width, align, caption } = node.attrs as { src: string; width: number; align: string; caption: string };
  const url = imageUrl(src);
  const fig = useRef<HTMLElement>(null);
  const [showCaption, setShowCaption] = useState(!!caption);
  const editable = editor.isEditable;

  const resize = (e: React.PointerEvent) => {
    e.preventDefault(); e.stopPropagation();
    const box = fig.current!.parentElement!.getBoundingClientRect();
    const startW = fig.current!.getBoundingClientRect().width, sx = e.clientX;
    const centered = align === "center";
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - sx) * (centered ? 2 : align === "right" ? -1 : 1);
      updateAttributes({ width: Math.round(Math.min(100, Math.max(10, ((startW + dx) / box.width) * 100))) });
    };
    const up = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); };
    addEventListener("pointermove", move); addEventListener("pointerup", up);
  };
  const viewAll = () => {
    const ids: string[] = [];
    editor.state.doc.descendants((n) => { if (n.type.name === "folioImage") ids.push(n.attrs.src); if (n.type.name === "gallery") ids.push(...(n.attrs.images as string[])); });
    openViewer(ids, Math.max(0, ids.indexOf(src)));
  };
  const btn = (label: string, d: string, run: () => void, on = false) => (
    <button type="button" className={`img-btn${on ? " on" : ""}`} aria-label={label} title={label} onMouseDown={(e) => e.preventDefault()} onClick={run}><S d={d} /></button>
  );

  return (
    <NodeViewWrapper className={`fimg-wrap a-${align}`} data-drag-handle="">
      <figure ref={fig} className={`fimg${selected ? " selected" : ""}`} style={{ width: align === "full" ? "100%" : `${width}%` }}>
        {url ? <img src={url} alt={caption || ""} draggable={false} onDoubleClick={viewAll}
          onMouseDown={(e) => { if (!editable || e.button !== 0) return; const pos = getPos(); if (typeof pos === "number") { e.preventDefault(); editor.chain().focus().setNodeSelection(pos).run(); } }} /> : <div className="fimg-wait">Picture is still syncing…</div>}
        {selected && editable && (
          <div className="img-bar" role="toolbar" aria-label="Picture">
            {btn("Align left", ICONS.left, () => updateAttributes({ align: "left" }), align === "left")}
            {btn("Center", ICONS.center, () => updateAttributes({ align: "center" }), align === "center")}
            {btn("Align right", ICONS.right, () => updateAttributes({ align: "right" }), align === "right")}
            {btn("Full width", ICONS.full, () => updateAttributes({ align: "full" }), align === "full")}
            <span className="img-sep" />
            {btn("Rotate", ICONS.rotate, async () => { const i = imageInfo(src); if (url && i) updateAttributes({ src: await transform(url, i.mime, { rotate: 90 }) }); })}
            {btn("Crop", ICONS.crop, () => cropImage(src, (id) => updateAttributes({ src: id })))}
            {btn("Mark up (draw, arrows, text, blur)", ICONS.markup, async () => { const id = await openMarkup(src); if (id) updateAttributes({ src: id }); })}
            {btn("Caption", ICONS.caption, () => setShowCaption((v) => !v), showCaption || !!caption)}
            <span className="img-sep" />
            {btn("Full screen", ICONS.expand, viewAll)}
            {btn("Save picture", ICONS.save, () => downloadImage(src, caption || "My Folio picture"))}
            {btn("Delete picture", ICONS.trash, async () => { if (await confirmBox("Delete this picture?", "It will be removed from the page. You can undo with Ctrl+Z.")) deleteNode(); })}
          </div>
        )}
        {selected && editable && align !== "full" && <span className="img-resize" aria-label="Drag to resize" title="Drag to resize" onPointerDown={resize} />}
        {(showCaption || caption) && (
          editable
            ? <input className="fimg-cap" value={caption} placeholder="Add a caption" aria-label="Caption" onChange={(e) => updateAttributes({ caption: e.target.value })}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); editor.commands.focus(); } }} />
            : caption ? <figcaption className="fimg-cap">{caption}</figcaption> : null
        )}
      </figure>
    </NodeViewWrapper>
  );
}

/* ---------------- gallery ---------------- */

function GalleryView({ node, updateAttributes, selected, deleteNode, editor, getPos }: NodeViewProps) {
  useApp();
  const images = node.attrs.images as string[];
  const pick = useRef<HTMLInputElement>(null);
  const cols = Math.min(4, Math.max(2, images.length >= 4 ? 3 : images.length));
  return (
    <NodeViewWrapper className="gallery-wrap" data-drag-handle="">
      <div className={`gallery${selected ? " selected" : ""}`} style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
        {images.map((id, i) => {
          const url = imageUrl(id);
          return (
            <div key={id + i} className="g-item">
              {url ? <img src={url} alt="" draggable={false}
                onMouseDown={(e) => { if (!editor.isEditable || selected || e.button !== 0) return; const pos = getPos(); if (typeof pos === "number") { e.preventDefault(); editor.chain().focus().setNodeSelection(pos).run(); } }}
                onClick={() => { if (selected || !editor.isEditable) openViewer(images, i); }} /> : <div className="fimg-wait">Syncing…</div>}
              {selected && editor.isEditable && url && (
                <button type="button" className="g-markup" aria-label="Mark up this picture" title="Mark up"
                  onMouseDown={(e) => e.preventDefault()} onClick={async () => { const nid = await openMarkup(id); if (nid) updateAttributes({ images: images.map((x, j) => (j === i ? nid : x)) }); }}>✎</button>
              )}
              {selected && editor.isEditable && (
                <button type="button" className="g-remove" aria-label="Remove this picture from the gallery" title="Remove from gallery"
                  onMouseDown={(e) => e.preventDefault()} onClick={() => images.length > 1 ? updateAttributes({ images: images.filter((_, j) => j !== i) }) : deleteNode()}>×</button>
              )}
            </div>
          );
        })}
      </div>
      {selected && editor.isEditable && (
        <div className="img-bar g-bar" role="toolbar" aria-label="Gallery">
          <button type="button" className="img-btn wide" onMouseDown={(e) => e.preventDefault()} onClick={() => pick.current?.click()}><S d={ICONS.add} /> Add pictures</button>
          <button type="button" className="img-btn" aria-label="Full screen" title="Full screen" onMouseDown={(e) => e.preventDefault()} onClick={() => openViewer(images, 0)}><S d={ICONS.expand} /></button>
          <button type="button" className="img-btn" aria-label="Delete gallery" title="Delete gallery" onMouseDown={(e) => e.preventDefault()}
            onClick={async () => { if (await confirmBox("Delete this gallery?", `All ${images.length} pictures will be removed from the page. You can undo with Ctrl+Z.`)) deleteNode(); }}><S d={ICONS.trash} /></button>
          <input ref={pick} type="file" accept="image/*" multiple hidden onChange={async (e) => {
            const ids = await storeImages([...(e.target.files ?? [])]);
            e.target.value = "";
            if (ids.length) updateAttributes({ images: [...images, ...ids] });
          }} />
        </div>
      )}
    </NodeViewWrapper>
  );
}

/* ---------------- nodes ---------------- */

export const FolioImage = Node.create({
  name: "folioImage",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes() {
    return {
      src: { default: "" },
      width: { default: 100 },
      align: { default: "center" },
      caption: { default: "" }
    };
  },
  parseHTML() {
    return [{
      tag: "figure[data-folio-image]",
      getAttrs: (el) => ({ src: (el as HTMLElement).dataset.folioImage, width: Number((el as HTMLElement).dataset.width) || 100, align: (el as HTMLElement).dataset.align || "center", caption: (el as HTMLElement).querySelector("figcaption")?.textContent ?? "" })
    }];
  },
  renderHTML({ node, HTMLAttributes }) {
    const { src, width, align, caption } = node.attrs;
    const style = `width:${align === "full" ? 100 : width}%`;
    return ["figure", mergeAttributes(HTMLAttributes, { class: `fimg a-${align}`, "data-folio-image": src, "data-width": width, "data-align": align, style }),
      ["img", { src: imageUrl(src) ?? "", alt: caption || "" }],
      ...(caption ? [["figcaption", { class: "fimg-cap" }, caption]] : [])];
  },
  addNodeView() { return ReactNodeViewRenderer(ImageView); }
});

export const Gallery = Node.create({
  name: "gallery",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes() {
    return { images: { default: [], parseHTML: (el) => (el.getAttribute("data-images") ?? "").split(",").filter(Boolean), renderHTML: (a) => ({ "data-images": (a.images as string[]).join(",") }) } };
  },
  parseHTML() { return [{ tag: "div[data-gallery]" }]; },
  renderHTML({ node, HTMLAttributes }) {
    const ids = node.attrs.images as string[];
    const cols = Math.min(4, Math.max(2, ids.length >= 4 ? 3 : ids.length));
    return ["div", mergeAttributes(HTMLAttributes, { "data-gallery": "", class: "gallery", style: `grid-template-columns:repeat(${cols},1fr)` }),
      ...ids.map((id) => ["div", { class: "g-item" }, ["img", { src: imageUrl(id) ?? "", alt: "" }]])];
  },
  addNodeView() { return ReactNodeViewRenderer(GalleryView); }
});

/** Paste or drop pictures: one becomes an image, several become a gallery. */
export const ImageDrop = Extension.create({
  name: "imageDrop",
  addCommands() {
    return {
      insertImages: (ids, at) => ({ chain }) => {
        if (!ids.length) return false;
        const content = ids.length === 1 ? { type: "folioImage", attrs: { src: ids[0] } } : { type: "gallery", attrs: { images: ids } };
        return (at !== undefined ? chain().insertContentAt(at, content) : chain().insertContent(content)).run();
      }
    };
  },
  addProseMirrorPlugins() {
    const editor = this.editor;
    const files = (list: DataTransfer | null) => [...(list?.files ?? [])].filter((f) => f.type.startsWith("image/"));
    const add = async (fs: File[], at?: number) => {
      const note = fs.length > 2 ? showToast(`Adding ${fs.length} pictures…`) : null;
      void note;
      const ids = await storeImages(fs);
      if (!ids.length) { showToast("That file isn't a picture My Folio can read."); return; }
      editor.commands.insertImages(ids, at);
    };
    return [new Plugin({
      props: {
        handlePaste: (_view, event) => {
          const fs = files(event.clipboardData);
          if (!fs.length) return false;
          event.preventDefault();
          void add(fs);
          return true;
        },
        handleDrop: (view, event) => {
          const fs = files((event as DragEvent).dataTransfer);
          if (!fs.length) return false;
          event.preventDefault();
          const pos = view.posAtCoords({ left: (event as DragEvent).clientX, top: (event as DragEvent).clientY })?.pos;
          void add(fs, pos);
          return true;
        }
      }
    })];
  }
});

/** Pick pictures from the device and put them at the cursor (toolbar and right-click menu). */
export function pickImages(editor: Editor) {
  const input = document.createElement("input");
  input.type = "file"; input.accept = "image/*"; input.multiple = true;
  input.onchange = async () => {
    const ids = await storeImages([...(input.files ?? [])]);
    if (ids.length) editor.chain().focus().insertImages(ids).run();
  };
  input.click();
}
