// Picture markup: pen, box, arrow, text, blur, undo/redo, save makes a new picture; cancel asks first; works on a phone.
const { chromium, devices } = require("playwright");
const OUT = process.env.OUT || require("os").tmpdir();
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
const paste = (p) => p.evaluate(() => {
  const c = document.createElement("canvas"); c.width = 800; c.height = 500;
  const x = c.getContext("2d"); x.fillStyle = "#EEF3F8"; x.fillRect(0, 0, 800, 500);
  x.fillStyle = "#222"; x.font = "bold 48px sans-serif"; x.fillText("Card 4242 4242 4242", 60, 260);
  const b64 = c.toDataURL("image/png").split(",")[1];
  const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  const dt = new DataTransfer(); dt.items.add(new File([u], "card.png", { type: "image/png" }));
  document.querySelector(".page-body").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
});
(async () => {
  const b = await chromium.launch();
  const errs = [];
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })).newPage();
  p.on("pageerror", (e) => errs.push(e.message));
  await setup(p);
  await p.locator(".page-body p").last().click(); await p.keyboard.press("End"); await p.keyboard.press("Enter");
  await paste(p);
  const img = p.locator(".page-body .fimg img").first();
  await img.waitFor();
  const before = await img.getAttribute("src");
  await img.click();
  await p.getByRole("button", { name: /Mark up/ }).click();
  const mk = p.getByRole("dialog", { name: "Mark up picture" });
  await mk.waitFor();
  const cv = mk.locator("canvas");
  await p.waitForTimeout(300);
  const box = await cv.boundingBox();
  const P = (fx, fy) => [box.x + box.width * fx, box.y + box.height * fy];
  // Pen stroke
  let [x, y] = P(0.1, 0.15); await p.mouse.move(x, y); await p.mouse.down();
  for (let i = 1; i <= 10; i++) await p.mouse.move(x + i * 20, y + (i % 2) * 10);
  await p.mouse.up();
  // Box around something
  await mk.getByRole("button", { name: "Box" }).click();
  [x, y] = P(0.6, 0.1); await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(...P(0.9, 0.3), { steps: 5 }); await p.mouse.up();
  // Arrow
  await mk.getByRole("button", { name: "Arrow" }).click();
  await mk.getByRole("button", { name: "Color #2F6FE4" }).click();
  [x, y] = P(0.4, 0.85); await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(...P(0.2, 0.6), { steps: 5 }); await p.mouse.up();
  // Blur the card number
  await mk.getByRole("button", { name: /Blur/ }).click();
  [x, y] = P(0.07, 0.4); await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(...P(0.95, 0.6), { steps: 5 }); await p.mouse.up();
  // Text
  await mk.getByRole("button", { name: "Text" }).click();
  await p.mouse.click(...P(0.1, 0.75));
  await p.getByRole("dialog", { name: /Text on the picture/ }).locator("input").fill("Hidden on purpose");
  await p.getByRole("button", { name: "Add", exact: true }).click();
  await p.waitForTimeout(200);
  // Undo, redo
  await mk.getByRole("button", { name: /Undo/ }).click();
  await mk.getByRole("button", { name: /Redo/ }).click();
  await p.screenshot({ path: OUT + "/markup.png" });
  // The blurred area is pixelated: few distinct colors left where the text was
  const blurred = await cv.evaluate((c) => {
    const d = c.getContext("2d").getImageData(Math.round(c.width * 0.1), Math.round(c.height * 0.45), 300, 40).data;
    const set = new Set(); for (let i = 0; i < d.length; i += 4) set.add(`${d[i] >> 3},${d[i + 1] >> 3},${d[i + 2] >> 3}`);
    return set.size;
  });
  log("distinct colors in blurred area (low = unreadable):", blurred);
  await mk.getByRole("button", { name: "Save" }).click();
  await p.waitForFunction((s) => document.querySelector(".page-body .fimg img")?.getAttribute("src") !== s, before);
  const red = await img.evaluate(async (el) => {
    await el.decode();
    const c = document.createElement("canvas"); c.width = el.naturalWidth; c.height = el.naturalHeight;
    const x = c.getContext("2d"); x.drawImage(el, 0, 0);
    const d = x.getImageData(0, 0, c.width, Math.round(c.height * 0.3)).data;
    let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] < 110 && d[i + 2] < 110) n++;
    return [el.naturalWidth, el.naturalHeight, n];
  });
  log("saved picture:", red[0] + "×" + red[1], "| red pen pixels:", red[2]);
  must(red[2] > 50, "markup not saved into the picture");

  // Cancel asks first
  await img.click();
  await p.getByRole("button", { name: /Mark up/ }).click();
  await p.waitForTimeout(200);
  const b2 = await mk.locator("canvas").boundingBox();
  await p.mouse.move(b2.x + 40, b2.y + 40); await p.mouse.down(); await p.mouse.move(b2.x + 140, b2.y + 80, { steps: 4 }); await p.mouse.up();
  await mk.getByRole("button", { name: "Cancel" }).click();
  log("cancel asks:", await p.getByRole("dialog", { name: /Leave without saving/ }).isVisible());
  await p.getByRole("button", { name: "Leave" }).click();
  log("closed:", (await mk.count()) === 0);

  // Phone
  const ph = await (await b.newContext({ ...devices["Pixel 7"] })).newPage();
  ph.on("pageerror", (e) => errs.push(e.message));
  await setup(ph);
  await ph.locator(".page-body p").last().click(); await ph.keyboard.press("End"); await ph.keyboard.press("Enter");
  await paste(ph);
  await ph.locator(".page-body .fimg img").first().click();
  await ph.getByRole("button", { name: /Mark up/ }).click();
  await ph.waitForTimeout(300);
  await ph.screenshot({ path: OUT + "/markup-phone.png" });
  log("phone markup open:", await ph.getByRole("dialog", { name: "Mark up picture" }).isVisible());
  await b.close();
  if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  console.log("errors: none");
})();
