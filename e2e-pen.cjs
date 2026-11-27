// Pen: drawing blocks (pen with pressure, highlighter, eraser, lasso, undo, ruler), writing on the page, and the canvas pen layer.
const { chromium } = require("playwright");
const OUT = process.env.OUT || require("os").tmpdir();
const log = (...a) => console.log("•", ...a);
const must = (ok, msg) => { if (!ok) throw new Error(msg); };
(async () => {
  const b = await chromium.launch();
  const errs = [];
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errs.push(e.message));
  await p.goto("http://localhost:4173/");
  await p.getByRole("button", { name: "Use on this device only for now" }).click();
  await p.getByRole("textbox", { name: "Passphrase" }).fill("blue kettle sings");
  await p.getByLabel("Type it again").fill("blue kettle sings");
  await p.getByRole("button", { name: "Create" }).click();
  await p.getByLabel("I saved it somewhere safe").check({ timeout: 20000 });
  await p.getByRole("button", { name: "Open My Folio" }).click();
  await p.getByRole("button", { name: "New page", exact: true }).click();
  await p.waitForFunction(() => document.activeElement?.classList.contains("page-title"));
  await p.keyboard.type("Sketches"); await p.keyboard.press("Enter");
  await p.keyboard.type("Ideas from the meeting");

  const cdp = await ctx.newCDPSession(p);
  /** Draw with a real pen (pressure goes from light to firm), through Chrome's own input. */
  const penLine = async (pts, opts = {}) => {
    const send = (type, [x, y], force) => cdp.send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1, pointerType: "pen", force, ...opts });
    await send("mousePressed", pts[0], 0.2);
    for (let i = 1; i < pts.length; i++) await send("mouseMoved", pts[i], 0.2 + 0.8 * (i / pts.length));
    await send("mouseReleased", pts[pts.length - 1], 0);
  };
  const mouseLine = async (pts) => {
    await p.mouse.move(...pts[0]); await p.mouse.down();
    for (const q of pts.slice(1)) await p.mouse.move(...q, { steps: 3 });
    await p.mouse.up();
  };
  const wave = (x, y, w, amp = 14, n = 24) => Array.from({ length: n + 1 }, (_, i) => [x + (w * i) / n, y + Math.sin(i / 2) * amp]);

  // 1) Insert a drawing: the pen toolbar shows straight away
  await p.getByRole("button", { name: "Insert", exact: true }).click();
  await p.getByRole("menuitem", { name: /^Drawing/ }).click();
  const block = p.locator(".page-body .ink-block").first();
  await block.waitFor();
  const bar = p.getByRole("toolbar", { name: "Pen" });
  await bar.waitFor();
  log("drawing inserted; pen toolbar shown");
  const bb = await block.boundingBox();
  const paths = block.locator("svg.ink-svg > path:not(.ink-live)");

  // 2) Pen with pressure
  await penLine(wave(bb.x + 60, bb.y + 80, 300));
  await penLine(wave(bb.x + 60, bb.y + 160, 300));
  must(await paths.count() === 2, "pen strokes not drawn: " + await paths.count());
  const d = await paths.first().getAttribute("d");
  log("pen strokes:", await paths.count(), "· outline path length", d.length);

  // 3) Highlighter over the first line
  await bar.getByRole("button", { name: "Highlighter" }).click();
  await mouseLine([[bb.x + 60, bb.y + 80], [bb.x + 360, bb.y + 80]]);
  must(await block.locator("path.ink-hl").count() === 1, "highlighter missing");

  // 4) Eraser through the second line, then undo
  await bar.getByRole("button", { name: /^Eraser/ }).click();
  await mouseLine([[bb.x + 200, bb.y + 130], [bb.x + 200, bb.y + 200]]);
  log("after erasing:", await paths.count());
  must(await paths.count() === 2, "eraser didn't remove a stroke");
  await bar.getByRole("button", { name: "Undo" }).click();
  must(await paths.count() === 3, "undo didn't bring it back");

  // 5) Lasso the second line → Delete from the selection bar, then Ctrl+Z
  await bar.getByRole("button", { name: /^Lasso/ }).click();
  await mouseLine([[bb.x + 40, bb.y + 130], [bb.x + 400, bb.y + 130], [bb.x + 400, bb.y + 200], [bb.x + 40, bb.y + 200], [bb.x + 40, bb.y + 132]]);
  const selbar = p.getByRole("toolbar", { name: "Selected ink" });
  await selbar.waitFor();
  await p.screenshot({ path: OUT + "/pen-lasso.png" });
  await selbar.getByRole("button", { name: "Delete" }).click();
  must(await paths.count() === 2, "lasso delete failed");
  await p.keyboard.press("Control+z");
  must(await paths.count() === 3, "Ctrl+Z after lasso delete failed");
  log("lasso + delete + Ctrl+Z ok");

  // 6) Ruler: a wobbly line along its edge comes out straight
  log("bar visible after Ctrl+Z:", await bar.isVisible());
  await p.screenshot({ path: OUT + "/pen-dbg.png" });
  await bar.getByRole("button", { name: "Pen", exact: true }).click();
  log("bar visible after Pen:", await bar.isVisible(), await p.evaluate(() => [...document.querySelectorAll(".pen-bar button")].map((b) => b.getAttribute("aria-label")).join(" | ")));
  await bar.getByRole("button", { name: "Ruler" }).click();
  const ruler = p.getByRole("slider", { name: "Ruler angle" });
  await ruler.waitFor();
  // move the ruler over the drawing
  const rb = await ruler.boundingBox();
  await p.mouse.move(rb.x + rb.width / 2, rb.y + rb.height / 2); await p.mouse.down();
  await p.mouse.move(bb.x + bb.width / 2, bb.y + 260, { steps: 6 }); await p.mouse.up();
  const rb2 = await ruler.boundingBox();
  log("ruler before", JSON.stringify(rb), "after", JSON.stringify(rb2), "block", JSON.stringify(bb));
  const edgeY = rb2.y - 8;
  await penLine(Array.from({ length: 20 }, (_, i) => [rb2.x + 80 + i * 15, edgeY + (i % 2 ? 9 : -3)]));
  await p.screenshot({ path: OUT + "/pen-ruler.png" });
  await bar.getByRole("button", { name: "Ruler" }).click();
  log("ruler line drawn");

  // 7) Done; the drawing stays in the page; it saves
  await bar.getByRole("button", { name: "Done" }).click();
  must(!(await bar.isVisible()), "pen toolbar still showing after Done");
  await p.waitForTimeout(900);
  await p.reload();
  await p.getByRole("textbox", { name: "Passphrase" }).fill("blue kettle sings").catch(() => {});
  if (await p.getByRole("button", { name: "Unlock" }).isVisible().catch(() => false)) await p.getByRole("button", { name: "Unlock" }).click();
  await p.locator(".page-body .ink-block").first().waitFor();
  const after = await p.locator(".page-body .ink-block svg.ink-svg > path:not(.ink-live)").count();
  log("strokes after reload:", after);
  must(after === 4, "drawing not saved (" + after + ")");
  // straight ruler line: the last pen stroke's points share one y (check via the saved doc)
  const spread = await p.evaluate(() => {
    const el = document.querySelector(".page-body .ink-block");
    const paths = [...el.querySelectorAll("svg.ink-svg > path:not(.ink-live)")];
    const bb = paths[paths.length - 1].getBBox();
    return bb.height;
  });
  log("ruler stroke height (should be just the line width):", spread.toFixed(1));
  must(spread < 12, "ruler line isn't straight");

  // 8) Write on the page: pen button, write over the text, Done; text still editable after
  await p.getByRole("button", { name: "Write on the page" }).click();
  await bar.waitFor();
  const title = await p.locator(".page-title").boundingBox();
  await penLine(wave(title.x + 20, title.y + title.height + 10, 260, 8));
  const layer = p.locator(".ink-layer svg.ink-svg > path:not(.ink-live)");
  must(await layer.count() === 1, "page ink layer didn't draw");
  await p.screenshot({ path: OUT + "/pen-page.png" });
  await p.keyboard.press("Escape");
  must(!(await bar.isVisible()), "Esc didn't put the pen away");
  await p.locator(".page-body p", { hasText: "Ideas from the meeting" }).click();
  await p.keyboard.press("End"); await p.keyboard.type(" (with sketches)");
  must((await p.locator(".page-body").innerText()).includes("(with sketches)"), "text not editable with ink on the page");
  log("write on the page ok; text still editable");

  // 9) Canvas: write on the canvas, lasso it, Make a tile
  await p.getByRole("button", { name: "Add a page of another type" }).click();
  await p.getByRole("menuitem", { name: /^Canvas page/ }).click();
  await p.waitForFunction(() => document.activeElement?.classList.contains("board-title"));
  await p.keyboard.type("Board sketch");
  await p.getByRole("button", { name: "Write on the page" }).click();
  const area = await p.locator(".canvas-area").boundingBox();
  await penLine(wave(area.x + 120, area.y + 120, 220, 18));
  await penLine(wave(area.x + 120, area.y + 170, 220, 18));
  await bar.getByRole("button", { name: /^Lasso/ }).click();
  await mouseLine([[area.x + 90, area.y + 80], [area.x + 380, area.y + 80], [area.x + 380, area.y + 210], [area.x + 90, area.y + 210], [area.x + 90, area.y + 82]]);
  await selbar.getByRole("button", { name: "Make a tile" }).click();
  await p.locator(".tile .ink-block").first().waitFor();
  const inTile = await p.locator(".tile .ink-block svg path").count();
  log("tile made from handwriting, strokes in it:", inTile);
  must(inTile === 2, "make a tile failed");
  await bar.getByRole("button", { name: "Done" }).click();
  await p.screenshot({ path: OUT + "/pen-canvas.png" });

  // 10) Phone: pen toolbar fits
  const ph = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 })).newPage();
  ph.on("pageerror", (e) => errs.push(e.message));
  await ph.goto("http://localhost:4173/");
  await ph.getByRole("button", { name: "Use on this device only for now" }).click();
  await ph.getByRole("textbox", { name: "Passphrase" }).fill("blue kettle sings");
  await ph.getByLabel("Type it again").fill("blue kettle sings");
  await ph.getByRole("button", { name: "Create" }).click();
  await ph.getByLabel("I saved it somewhere safe").check({ timeout: 20000 });
  await ph.getByRole("button", { name: "Open My Folio" }).click();
  await ph.getByRole("button", { name: "Write on the page" }).click();
  const pbar = ph.getByRole("toolbar", { name: "Pen" });
  await pbar.waitFor();
  const pb = await pbar.boundingBox();
  log("phone pen bar:", Math.round(pb.x), Math.round(pb.width));
  must(pb.x >= 0 && pb.x + pb.width <= 390, "pen bar overflows the phone screen");
  await ph.screenshot({ path: OUT + "/pen-phone.png" });

  must(errs.length === 0, "page errors: " + errs.join("; "));
  log("OK");
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
