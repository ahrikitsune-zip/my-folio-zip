// Pictures: pick, paste, smart shrink, gallery, select bar (align, resize, caption, rotate, crop), viewer, notes, phone.
const { chromium, devices } = require("playwright");
const fs = require("fs"), os = require("os"), pathM = require("path");
const OUT = process.env.OUT || os.tmpdir();
const log = (...a) => console.log("•", ...a);
const must = (ok, msg) => { if (!ok) throw new Error(msg); };
const setup = async (p) => {
  await p.goto("http://localhost:4173/");
  await p.getByRole("button", { name: "Use on this device only for now" }).click();
  await p.getByRole("textbox", { name: "Passphrase" }).fill("blue kettle sings");
  await p.getByLabel("Type it again").fill("blue kettle sings");
  await p.getByRole("button", { name: "Create" }).click();
  await p.getByLabel("I saved it somewhere safe").check({ timeout: 20000 });
  await p.getByRole("button", { name: "Open My Folio" }).click();
  await p.locator(".page-body").waitFor();
};
// Make test pictures in the browser: a big noisy "photo" (JPEG) and a small "screenshot" (PNG).
async function makeFiles(p, dir) {
  const [photo, shot, a, b2] = await p.evaluate(async () => {
    const draw = (w, h, kind) => {
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      const x = c.getContext("2d");
      const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, kind === "photo" ? "#B46A72" : "#fff"); g.addColorStop(1, kind === "photo" ? "#99BFD5" : "#eef");
      x.fillStyle = g; x.fillRect(0, 0, w, h);
      if (kind === "photo") for (let i = 0; i < 4000; i++) { x.fillStyle = `hsl(${Math.random() * 360},60%,60%)`; x.fillRect(Math.random() * w, Math.random() * h, 12, 12); }
      x.fillStyle = "#222"; x.font = `${Math.round(h / 8)}px sans-serif`; x.fillText(kind, w / 10, h / 2);
      return c.toDataURL(kind === "photo" ? "image/jpeg" : "image/png", 0.95).split(",")[1];
    };
    return [draw(3000, 2000, "photo"), draw(900, 500, "shot"), draw(800, 600, "one"), draw(600, 800, "two")];
  });
  const files = { photo: ["photo.jpg", photo], shot: ["shot.png", shot], a: ["a.png", a], b: ["b.png", b2] };
  const out = {};
  for (const [k, [name, data]] of Object.entries(files)) { out[k] = pathM.join(dir, name); fs.writeFileSync(out[k], Buffer.from(data, "base64")); }
  return out;
}
const imgInfo = (p, sel) => p.locator(sel).first().evaluate(async (img) => { await img.decode(); return [img.naturalWidth, img.naturalHeight]; });
(async () => {
  const dir = fs.mkdtempSync(pathM.join(os.tmpdir(), "folio-img-"));
  const b = await chromium.launch();
  const errs = [];
  const ctx = await b.newContext({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errs.push(e.message));
  await setup(p);
  const f = await makeFiles(p, dir);
  log("test photo size:", Math.round(fs.statSync(f.photo).size / 1024), "KB");

  // Picture button → a big photo is shrunk to 2048 px
  await p.locator(".page-body p").last().click();
  await p.keyboard.press("End"); await p.keyboard.press("Enter");
  const [fc] = await Promise.all([p.waitForEvent("filechooser"), p.getByRole("button", { name: "Picture" }).click()]);
  await fc.setFiles(f.photo);
  await p.locator(".page-body .fimg img").first().waitFor();
  const dims = await imgInfo(p, ".page-body .fimg img");
  const kb = await p.locator(".page-body .fimg img").first().evaluate(async (img) => Math.round((await (await fetch(img.src)).blob()).size / 1024));
  log("photo stored as:", dims.join("×"), "|", kb, "KB");
  must(Math.max(...dims) === 2048, "photo was not shrunk");

  // Paste a screenshot: kept sharp (PNG, same size)
  await p.keyboard.press("ArrowDown"); await p.keyboard.press("Enter");
  await p.evaluate(async (b64) => {
    const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    const dt = new DataTransfer(); dt.items.add(new File([u], "shot.png", { type: "image/png" }));
    document.querySelector(".page-body").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  }, fs.readFileSync(f.shot).toString("base64"));
  await p.locator(".page-body .fimg img").nth(1).waitFor();
  const shotType = await p.locator(".page-body .fimg img").nth(1).evaluate(async (img) => (await (await fetch(img.src)).blob()).type);
  log("pasted screenshot:", (await imgInfo(p, ".page-body .fimg >> nth=1 >> img")).join("×"), shotType);
  must(shotType === "image/png", "screenshot not kept as PNG");

  // Several at once → a gallery
  await p.keyboard.press("Enter");
  const [fc2] = await Promise.all([p.waitForEvent("filechooser"), p.getByRole("button", { name: "Picture" }).click()]);
  await fc2.setFiles([f.a, f.b, f.shot]);
  await p.locator(".page-body .gallery .g-item img").nth(2).waitFor();
  log("gallery pictures:", await p.locator(".page-body .gallery .g-item").count());

  // Select the photo: bar, align left, resize, caption
  const fig = p.locator(".page-body .fimg").first();
  await fig.locator("img").click();
  await fig.locator(".img-bar").waitFor();
  await fig.getByRole("button", { name: "Align left" }).click();
  const rb = await fig.locator(".img-resize").boundingBox();
  await p.mouse.move(rb.x + 8, rb.y + 8); await p.mouse.down(); await p.mouse.move(rb.x - 250, rb.y + 8, { steps: 8 }); await p.mouse.up();
  log("after resize:", await fig.evaluate((el) => el.style.width), "| align:", await fig.evaluate((el) => el.parentElement.className));
  await fig.locator("img").click();
  await fig.getByRole("button", { name: "Caption" }).click();
  await fig.getByRole("textbox", { name: "Caption" }).fill("Kitchen paint swatch");
  await p.screenshot({ path: OUT + "/images-page.png" });

  // Rotate: width and height swap
  const before = await imgInfo(p, ".page-body .fimg img");
  await fig.locator("img").click();
  await fig.getByRole("button", { name: "Rotate" }).click();
  await p.waitForFunction((w) => { const i = document.querySelector(".page-body .fimg img"); return i && i.naturalHeight === w; }, before[0], { timeout: 10000 });
  log("rotated:", before.join("×"), "→", (await imgInfo(p, ".page-body .fimg img")).join("×"));

  // Crop
  await fig.locator("img").click();
  await fig.getByRole("button", { name: "Crop" }).click();
  const box = await p.locator(".crop-box").boundingBox();
  await p.mouse.move(box.x + box.width - 1, box.y + box.height - 1); await p.mouse.down();
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 6 }); await p.mouse.up();
  await p.getByRole("dialog", { name: "Crop picture" }).getByRole("button", { name: "Crop" }).click();
  await p.waitForTimeout(800);
  log("cropped to:", (await imgInfo(p, ".page-body .fimg img")).join("×"));

  // Viewer: double-click, next, Esc
  await fig.locator("img").dblclick();
  const viewer = p.getByRole("dialog", { name: "Picture viewer" });
  log("viewer:", await viewer.locator(".viewer-count").innerText());
  await p.keyboard.press("ArrowRight");
  log("next:", await viewer.locator(".viewer-count").innerText());
  await p.screenshot({ path: OUT + "/images-viewer.png" });
  await p.keyboard.press("Escape");
  log("viewer closed:", (await viewer.count()) === 0);

  // Kept after switching pages (caption too)
  await p.waitForTimeout(700);
  await p.getByRole("button", { name: "New page", exact: true }).click();
  await p.locator(".page-row", { hasText: "Welcome" }).locator(".lbl").click();
  await p.locator(".page-body .fimg img").first().waitFor();
  log("after reopening: pictures", await p.locator(".page-body .fimg").count(), "| gallery", await p.locator(".page-body .gallery .g-item").count(), "| caption:", await p.locator(".page-body .fimg-cap").first().inputValue().catch(() => "?"));

  // A picture in a sticky note shows on the board
  await p.getByRole("button", { name: "Add a page of another type" }).click();
  await p.getByRole("menuitem", { name: /^Sticky board/ }).click();
  await p.getByRole("button", { name: "New sticky" }).click();
  await p.locator(".note.active .ProseMirror").waitFor();
  await p.keyboard.type("Swatch");
  await p.keyboard.press("Enter");
  await p.evaluate(async (b64) => {
    const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    const dt = new DataTransfer(); dt.items.add(new File([u], "a.png", { type: "image/png" }));
    document.querySelector(".note.active .ProseMirror").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  }, fs.readFileSync(f.a).toString("base64"));
  await p.locator(".note.active .fimg img").waitFor();
  await p.locator(".board-meta").click();
  await p.waitForTimeout(500);
  log("note shows picture when not editing:", await p.locator(".note .note-static img").count());
  await p.screenshot({ path: OUT + "/images-note.png" });

  // Phone
  const ph = await (await b.newContext({ ...devices["Pixel 7"] })).newPage();
  ph.on("pageerror", (e) => errs.push(e.message));
  await setup(ph);
  await ph.locator(".page-body p").last().click();
  await ph.keyboard.press("End"); await ph.keyboard.press("Enter");
  if (!(await ph.getByRole("button", { name: "Picture" }).isVisible())) { await ph.getByRole("button", { name: "More formatting" }).click(); }
  const [fc3] = await Promise.all([ph.waitForEvent("filechooser"), (await ph.getByRole("menuitem", { name: "Picture" }).count()) ? ph.getByRole("menuitem", { name: "Picture" }).click() : ph.getByRole("button", { name: "Picture" }).click()]);
  await fc3.setFiles(f.photo);
  await ph.locator(".page-body .fimg img").waitFor();
  await ph.locator(".page-body .fimg img").click();
  await ph.screenshot({ path: OUT + "/images-phone.png" });
  log("phone bar fits:", await ph.locator(".img-bar").evaluate((el) => el.getBoundingClientRect().right <= innerWidth + 1));
  await b.close();
  if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  console.log("errors: none");
})();
