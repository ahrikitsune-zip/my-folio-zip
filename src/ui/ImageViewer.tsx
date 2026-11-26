// Full-screen picture viewer: arrows or swipe between the page's pictures, zoom with a click or the wheel, save.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { imageUrl, useApp } from "../lib/store";
import { downloadImage } from "./editor/image";
import { Icon } from "./icons";

let current: { ids: string[]; index: number } | null = null;
const ls = new Set<() => void>();
const emit = () => ls.forEach((l) => l());
export function openViewer(ids: string[], index = 0) {
  if (!ids.length) return;
  current = { ids, index: Math.min(Math.max(0, index), ids.length - 1) };
  emit();
}
const close = () => { current = null; emit(); };

export function ImageViewerHost() {
  const v = useSyncExternalStore((l) => { ls.add(l); return () => ls.delete(l); }, () => current);
  return v ? <Viewer ids={v.ids} start={v.index} /> : null;
}

function Viewer({ ids, start }: { ids: string[]; start: number }) {
  useApp();
  const [i, setI] = useState(start);
  const [zoom, setZoom] = useState(1);
  const touch = useRef<number | null>(null);
  const go = (step: number) => { setI((x) => (x + step + ids.length) % ids.length); setZoom(1); };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      else if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
      else if (e.key === "+" || e.key === "=") setZoom((z) => Math.min(4, z * 1.25));
      else if (e.key === "-") setZoom((z) => Math.max(1, z / 1.25));
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const url = imageUrl(ids[i]);
  return (
    <div className="viewer" role="dialog" aria-modal="true" aria-label="Picture viewer"
      onPointerDown={(e) => { if (e.target === e.currentTarget) close(); }}
      onWheel={(e) => setZoom((z) => Math.min(4, Math.max(1, z * (e.deltaY < 0 ? 1.1 : 0.9))))}
      onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
      onTouchEnd={(e) => { if (touch.current === null || zoom > 1) return; const dx = e.changedTouches[0].clientX - touch.current; if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1); touch.current = null; }}>
      <div className="viewer-top">
        <span className="viewer-count">{ids.length > 1 ? `${i + 1} of ${ids.length}` : ""}</span>
        <span className="sp" />
        <button className="v-btn" aria-label="Zoom out" disabled={zoom <= 1} onClick={() => setZoom((z) => Math.max(1, z / 1.25))}>−</button>
        <button className="v-btn" aria-label="Zoom in" disabled={zoom >= 4} onClick={() => setZoom((z) => Math.min(4, z * 1.25))}>+</button>
        <button className="v-btn" aria-label="Save picture" title="Save picture" onClick={() => downloadImage(ids[i])}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12m0 0-4-4m4 4 4-4M5 21h14" /></svg>
        </button>
        <button className="v-btn" aria-label="Close viewer" title="Close (Esc)" onClick={close}>{Icon.close()}</button>
      </div>
      <div className="viewer-stage" onPointerDown={(e) => { if (e.target === e.currentTarget) close(); }}>
        {url ? <img src={url} alt="" style={{ transform: `scale(${zoom})`, cursor: zoom > 1 ? "zoom-out" : "zoom-in" }} onClick={() => setZoom((z) => (z > 1 ? 1 : 2))} draggable={false} />
          : <p className="viewer-wait">This picture is still syncing.</p>}
      </div>
      {ids.length > 1 && (
        <>
          <button className="v-nav prev" aria-label="Previous picture" onClick={() => go(-1)}>{Icon.back()}</button>
          <button className="v-nav next" aria-label="Next picture" onClick={() => go(1)}>{Icon.forward()}</button>
        </>
      )}
    </div>
  );
}
