// Canvas pages: add tiles by clicking, write, floating toolbar, tile settings (style, color, parts), move with snapping,
// resize, fold, copy, delete to Trash, To-do, fixed-toolbar setting, phone stacking.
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
const newCanvas = async (p, name) => {
  if (await p.getByRole("button", { name: "Open pages" }).isVisible()) await p.getByRole("button", { name: "Open pages" }).click();
  await p.getByRole("button", { name: "Add a page of another type" }).click();
  await p.getByRole("menuitem", { name: /^Canvas page/ }).click();
  await p.waitForFunction(() => document.activeElement?.classList.contains("board-title"));
  await p.keyboard.type(name);
};
const tile = (p, text) => p.locator(".tile", { hasText: text });
(async () => {
  const b = await chromium.launch();
  const errs = [];
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })).newPage();
  p.on("pageerror", (e) => errs.push(e.message));
  await setup(p);
  await newCanvas(p, "Weekly sync");
  const area = p.locator(".canvas-area");
  const box = await area.boundingBox();

  // Click empty space → a tile appears there, ready to type in
  await p.mouse.click(box.x + 30, box.y + 4);
  await p.locator(".tile.active .ProseMirror").waitFor();
  await p.keyboard.type("Homepage hero options\nTest timeline");
  await p.locator(".tile.active .tile-title").fill("Agenda");
  await p.locator(".tile.active .tile-title").press("Enter");
  await p.waitForTimeout(200);
  log("tile at the top: y =", await p.locator(".tile.active").evaluate((el) => el.style.top), "| toolbar below it:", await p.evaluate(() => document.querySelector(".tile-toolbar").getBoundingClientRect().top > document.querySelector(".tile.active").getBoundingClientRect().bottom));
  log("floating toolbar above tile:", await p.locator(".tile-toolbar .toolbar.floating").isVisible());
  must(await p.locator(".tile-toolbar .toolbar.floating").isVisible(), "no floating toolbar");
  await p.screenshot({ path: OUT + "/canvas-editing.png" });

  // A second tile to the right with a checklist
  await p.mouse.click(box.x + 600, box.y + 40); // first click stops editing
  await p.mouse.click(box.x + 600, box.y + 40);
  await p.locator(".tile.active .ProseMirror").waitFor();
  await p.keyboard.type("[ ] Send Maria the sitemap\nBook participants");
  await p.locator(".tile.active .tile-title").fill("Action items");
  // Tile settings from the toolbar's Tile button
  await p.locator(".tile-toolbar").getByRole("button", { name: "Tile settings" }).click();
  const dlg = p.getByRole("dialog", { name: "Tile settings" });
  await dlg.getByRole("button", { name: "Header", exact: true }).click();
  await dlg.getByRole("button", { name: "Tile color #CFEDE4" }).click();
  await dlg.getByRole("switch", { name: /Progress/ }).click();
  await dlg.getByRole("switch", { name: /Collapsible/ }).click();
  await p.screenshot({ path: OUT + "/canvas-settings.png" });
  await dlg.getByRole("button", { name: "Done" }).click();
  const actId = await tile(p, "Send Maria").getAttribute("data-tile");
  const act = p.locator(`[data-tile="${actId}"]`);
  log("header style:", await act.evaluate((el) => el.className), "| band color:", await act.locator(".tile-head").evaluate((el) => getComputedStyle(el).backgroundColor));
  log("progress chip:", await act.locator(".tile-progress").innerText());

  // Tick a box without opening the tile → progress updates
  await p.mouse.click(box.x + 300, box.y + 500); // stop editing
  await p.waitForTimeout(500);
  await act.locator('li:has-text("Send Maria") input').check();
  await p.waitForTimeout(400);
  log("progress after tick:", await act.locator(".tile-progress").innerText());
  must((await act.locator(".tile-progress").innerText()) === "1 of 2", "progress wrong");

  // Move: drag tile 2 by its top so its left edge lines up under tile 1
  const a1 = await tile(p, "Homepage").boundingBox();
  const h2 = await act.locator(".tile-head").boundingBox();
  await p.mouse.move(h2.x + 120, h2.y + 10); await p.mouse.down();
  await p.mouse.move(a1.x + 120 + 5, a1.y + a1.height + 60, { steps: 14 });
  log("guide while dragging:", await p.locator(".canvas-guide").count());
  await p.screenshot({ path: OUT + "/canvas-moving.png" });
  await p.mouse.up();
  await p.waitForTimeout(300);
  const x1 = await tile(p, "Homepage").evaluate((el) => el.style.left), x2 = await act.evaluate((el) => el.style.left);
  log("lined up:", x1, x2);
  must(x1 === x2, "did not snap to the other tile's edge");

  // Resize wider
  const w0 = await act.evaluate((el) => el.offsetWidth);
  const r = await act.locator(".tile-resize.rx").boundingBox();
  await act.hover();
  await p.mouse.move(r.x + 4, r.y + r.height / 2); await p.mouse.down();
  await p.mouse.move(r.x + 160, r.y + r.height / 2, { steps: 8 }); await p.mouse.up();
  await p.waitForTimeout(300);
  log("width:", w0, "→", await act.evaluate((el) => el.offsetWidth));
  // Taller from the bottom edge, then both from the corner
  const h0 = await act.evaluate((el) => el.offsetHeight);
  const by = await act.locator(".tile-resize.ry").boundingBox();
  await p.mouse.move(by.x + by.width / 2, by.y + 4); await p.mouse.down();
  await p.mouse.move(by.x + by.width / 2, by.y + 140, { steps: 8 }); await p.mouse.up();
  await p.waitForTimeout(300);
  const h1 = await act.evaluate((el) => el.offsetHeight);
  log("height:", h0, "→", h1);
  must(h1 > h0 + 100, "height resize failed");
  await act.hover();
  const c = await act.locator(".tile-resize.rxy").boundingBox();
  const w1 = await act.evaluate((el) => el.offsetWidth);
  await p.mouse.move(c.x + 9, c.y + 9); await p.mouse.down();
  await p.mouse.move(c.x - 100, c.y - 60, { steps: 8 }); await p.mouse.up();
  await p.waitForTimeout(300);
  log("corner:", w1, "x", h1, "→", await act.evaluate((el) => el.offsetWidth), "x", await act.evaluate((el) => el.offsetHeight));
  must((await act.evaluate((el) => el.offsetWidth)) < w1, "corner resize failed");

  // Fold
  await act.getByRole("button", { name: "Fold tile" }).click();
  log("folded hides text:", (await act.locator(".tile-content").count()) === 0);
  await act.getByRole("button", { name: "Expand tile" }).click();

  // To-do lists the tile's checklist
  await p.locator(".smart").getByRole("button", { name: /^To-do/ }).click();
  log("to-do:", (await p.locator(".todo-page").first().innerText()).split("\n")[0], await p.locator(".todo-list li").allInnerTexts());
  await p.locator(".todo-page").first().click();

  // Copy and delete via the tile menu
  await tile(p, "Homepage").locator(".tile-head").click({ button: "right" });
  await p.getByRole("menuitem", { name: "Copy" }).click();
  await p.waitForTimeout(300);
  log("tiles after copy:", await p.locator(".tile").count());
  await p.locator(".tile").last().locator(".tile-head").click({ button: "right" });
  await p.getByRole("menuitem", { name: "Delete…" }).click();
  await p.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  log("tiles after delete:", await p.locator(".tile").count());

  // Fixed toolbar setting
  await p.getByRole("button", { name: "Settings", exact: true }).click();
  await p.getByLabel(/Fixed toolbar on canvas pages/).check();
  await p.getByRole("button", { name: "Close settings" }).click();
  await tile(p, "Homepage").locator(".tile-static").click();
  await p.locator(".tile.active .ProseMirror").waitFor();
  log("fixed toolbar used:", (await p.locator(".tile-toolbar").count()) === 0 && await p.locator(".toolbar").first().getByRole("button", { name: "Tile settings" }).isVisible());
  await p.locator(".page-row", { hasText: "Welcome" }).locator(".lbl").click();
  await p.locator(".page-row", { hasText: "Weekly sync" }).locator(".lbl").click();
  log("tiles kept after switching pages:", await p.locator(".tile").count());
  await p.screenshot({ path: OUT + "/canvas.png" });

  // Phone: stacked
  const ph = await (await b.newContext({ ...devices["Pixel 7"], colorScheme: "dark" })).newPage();
  ph.on("pageerror", (e) => errs.push(e.message));
  await setup(ph);
  await newCanvas(ph, "Phone canvas");
  await ph.getByRole("button", { name: /Tile$/ }).click();
  await ph.locator(".tile.active .ProseMirror").waitFor();
  await ph.keyboard.type("First tile");
  await ph.locator(".canvas-head .board-meta").click();
  await ph.getByRole("button", { name: /Tile$/ }).click();
  await ph.locator(".tile.active .ProseMirror").waitFor();
  await ph.keyboard.type("[ ] Second tile task");
  await ph.locator(".canvas-head .board-meta").click();
  await ph.waitForTimeout(300);
  log("phone stacked:", await ph.locator(".canvas-area.stacked").count(), "| tiles:", await ph.locator(".tile").count());
  await ph.screenshot({ path: OUT + "/canvas-phone.png" });
  await b.close();
  if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  console.log("errors: none");
})();
