// Getting pictures ready to store: smart shrink, rotate and crop. Everything happens on this device.
//  - Photos (JPEG, HEIC, WebP…): at most 2048 px on the long side, saved as WebP (or JPEG if the browser can't).
//  - Screenshots and graphics (PNG): kept as PNG so text stays sharp; only very large ones are scaled down.
//  - GIFs and SVGs are kept as they are (so animations and drawings survive), if they're not huge.
import { saveImage } from "./store";

const PHOTO_EDGE = 2048, SHOT_EDGE = 2560, KEEP_MAX = 1.5 * 1024 * 1024;

export interface Prepared { mime: string; data: string; w: number; h: number }

const toBase64 = (b: Blob) => new Promise<string>((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result).split(",")[1] ?? "");
  r.onerror = () => rej(r.error);
  r.readAsDataURL(b);
});

function canvasOf(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  return c;
}
const encode = (c: HTMLCanvasElement, mime: string, q?: number) =>
  new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Could not save the picture"))), mime, q));

async function photoBlob(c: HTMLCanvasElement) {
  const webp = await encode(c, "image/webp", 0.82);
  return webp.type === "image/webp" ? webp : encode(c, "image/jpeg", 0.85);
}

async function load(file: Blob) {
  try { return await createImageBitmap(file, { imageOrientation: "from-image" } as ImageBitmapOptions); }
  catch {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
  }
}
const dims = (b: ImageBitmap | HTMLImageElement) => ({ w: "naturalWidth" in b ? b.naturalWidth : b.width, h: "naturalHeight" in b ? b.naturalHeight : b.height });

/** Shrink a picture the right way for its kind. */
export async function prepare(file: Blob): Promise<Prepared> {
  const type = file.type || "image/png";
  if ((type === "image/gif" || type === "image/svg+xml") && file.size <= 4 * 1024 * 1024) {
    const bmp = await load(file).catch(() => null);
    const d = bmp ? dims(bmp) : { w: 800, h: 600 };
    return { mime: type, data: await toBase64(file), ...d };
  }
  const bmp = await load(file);
  const { w, h } = dims(bmp);
  const screenshot = type === "image/png";
  const edge = screenshot ? SHOT_EDGE : PHOTO_EDGE;
  const scale = Math.min(1, edge / Math.max(w, h));
  // Small enough already: keep the original bytes (no quality lost).
  if (scale === 1 && file.size <= (screenshot ? KEEP_MAX : 400 * 1024) && ["image/png", "image/jpeg", "image/webp"].includes(type)) {
    return { mime: type, data: await toBase64(file), w, h };
  }
  const c = canvasOf(w * scale, h * scale);
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bmp as CanvasImageSource, 0, 0, c.width, c.height);
  let out = screenshot ? await encode(c, "image/png") : await photoBlob(c);
  if (screenshot && out.size > KEEP_MAX) out = await photoBlob(c); // a huge "screenshot" is really a photo
  return { mime: out.type, data: await toBase64(out), w: c.width, h: c.height };
}

/** Prepare and save pictures; returns their ids (skips anything that isn't a readable picture). */
export async function storeImages(files: Blob[]): Promise<string[]> {
  const ids: string[] = [];
  for (const f of files) {
    if (!f.type.startsWith("image/")) continue;
    try { ids.push(await saveImage(await prepare(f))); } catch { /* not a picture we can read */ }
  }
  return ids;
}

/** A new picture from part of another (crop) and/or turned by 90° steps (rotate). Box is in 0–1 of the width/height. */
export async function transform(url: string, mime: string, opts: { rotate?: number; crop?: { x: number; y: number; w: number; h: number } }) {
  const img = new Image();
  img.src = url;
  await img.decode();
  const crop = opts.crop ?? { x: 0, y: 0, w: 1, h: 1 };
  const sx = crop.x * img.naturalWidth, sy = crop.y * img.naturalHeight, sw = crop.w * img.naturalWidth, sh = crop.h * img.naturalHeight;
  const turn = (((opts.rotate ?? 0) % 360) + 360) % 360;
  const sideways = turn === 90 || turn === 270;
  const c = canvasOf(sideways ? sh : sw, sideways ? sw : sh);
  const ctx = c.getContext("2d")!;
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((turn * Math.PI) / 180);
  ctx.drawImage(img, sx, sy, sw, sh, -sw / 2, -sh / 2, sw, sh);
  const blob = mime === "image/png" ? await encode(c, "image/png") : await photoBlob(c);
  return saveImage({ mime: blob.type, data: await toBase64(blob), w: c.width, h: c.height });
}
