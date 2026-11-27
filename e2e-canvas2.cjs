// Rest of canvas: date chips (and To-do by date), rows of tiles in flowing pages, covers and backgrounds,
// moving tiles on a phone and to another canvas.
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
(async () => {
  const b = await chromium.launch();
  const errs = [];
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })).newPage();
  p.on("pageerror", (e) => errs.push(e.message));
  await setup(p);
  await p.getByRole("button", { name: "New page", exact: true }).click();
  await p.waitForFunction(() => document.activeElement?.classList.contains("page-title"));
  await p.keyboard.type("Plans"); await p.keyboard.press("Enter");

  // Checklist with date chips: one overdue (yesterday), one tomorrow
  await p.keyboard.type("[ ] Pay the electric bill ");
  await p.getByRole("button", { name: "Insert", exact: true }).click();
  await p.getByRole("menuitem", { name: "Date…" }).click();
  const yest = new Date(Date.now() - 86400000), iso = `${yest.getFullYear()}-${String(yest.getMonth() + 1).padStart(2, "0")}-${String(yest.getDate()).padStart(2, "0")}`;
  await p.getByRole("dialog").locator('input[type="date"]').fill(iso);
  await p.getByRole("dialog").getByRole("button", { name: "Add" }).click();
  await p.waitForFunction(() => document.activeElement?.classList.contains("ProseMirror"));
  await p.keyboard.press("End"); await p.keyboard.press("Enter");
  await p.keyboard.type("Book the dentist ");
  await p.getByRole("button", { name: "Insert", exact: true }).click();
  await p.getByRole("menuitem", { name: "Date…" }).click();
  await p.getByRole("dialog").getByRole("button", { name: "Tomorrow" }).click();
  const chips = await p.locator(".page-body .date-chip").allInnerTexts();
  log("date chips:", chips, "| overdue marked:", await p.locator(".page-body .date-chip.past").count());
  must(chips.includes("Yesterday") && chips.includes("Tomorrow"), "date chips missing");
  // Click a chip to change it
  await p.locator(".page-body .date-chip", { hasText: "Tomorrow" }).click();
  await p.getByRole("dialog").getByRole("button", { name: "Today" }).click();
  await p.waitForFunction(() => document.activeElement?.classList.contains("ProseMirror"));
  log("after changing:", await p.locator(".page-body .date-chip").allInnerTexts());
  await p.keyboard.press("End"); await p.keyboard.press("Enter"); await p.keyboard.press("Enter");

  // A row of tiles
  await p.getByRole("button", { name: "Insert", exact: true }).click();
  await p.getByRole("menuitem", { name: /Row of tiles/ }).click();
  await p.waitForFunction(() => document.activeElement?.classList.contains("ProseMirror"));
  await p.keyboard.type("Agenda");
  const tiles = p.locator(".page-body .tile-row .row-tile");
  await tiles.nth(1).locator(".rt-body p").click();
  await p.keyboard.type("Decisions");
  log("tiles in row:", await tiles.count(), "| first tile text:", await tiles.nth(0).locator(".rt-body").innerText());
  must((await tiles.nth(0).locator(".rt-body").innerText()).includes("Agenda"), "typing did not land in the first tile");
  await tiles.nth(1).hover();
  await tiles.nth(1).getByRole("button", { name: "Add a tile to this row" }).click();
  log("after adding:", await tiles.count());
  // Header style + teal on the first tile
  await tiles.nth(0).hover();
  await tiles.nth(0).getByRole("button", { name: "Tile style and color" }).click();
  await p.getByRole("menuitem", { name: /Header band/ }).click();
  await tiles.nth(0).hover();
  await tiles.nth(0).getByRole("button", { name: "Tile style and color" }).click();
  await p.getByRole("menuitem", { name: "Color" }).hover();
  await p.getByRole("menuitem", { name: /Teal/ }).click();
  // Wider first tile
  const w0 = await tiles.nth(0).evaluate((el) => el.offsetWidth);
  await tiles.nth(0).hover();
  const h = await tiles.nth(0).locator(".rt-resize").boundingBox();
  await p.mouse.move(h.x + 5, h.y + h.height / 2); await p.mouse.down();
  await p.mouse.move(h.x + 120, h.y + h.height / 2, { steps: 8 }); await p.mouse.up();
  log("first tile width:", w0, "→", await tiles.nth(0).evaluate((el) => el.offsetWidth));

  // Cover and background
  await p.getByRole("button", { name: "Page menu" }).click();
  await p.getByRole("menuitem", { name: /Cover and background/ }).click();
  const dlg = p.getByRole("dialog", { name: "Cover and background" });
  await dlg.getByRole("button", { name: "dots pattern cover" }).click();
  await dlg.getByRole("button", { name: "Background #F6FAF7" }).click();
  await dlg.getByRole("button", { name: "Done" }).click();
  await p.waitForTimeout(700);
  log("cover shown:", await p.locator(".page-cover").count(), "| background:", await p.locator(".page-wrap").evaluate((el) => getComputedStyle(el).backgroundColor));
  await p.screenshot({ path: OUT + "/canvas2-page.png" });

  // To-do by date: overdue first
  await p.locator(".smart").getByRole("button", { name: /^To-do/ }).click();
  log("to-do summary:", await p.locator(".view-count").innerText());
  await p.getByRole("radio", { name: "By date" }).click();
  log("by date:", await p.locator(".todo-list.flat li").allInnerTexts());
  await p.screenshot({ path: OUT + "/canvas2-todo.png" });

  // Kept after switching pages
  await p.locator(".todo-from").first().click();
  await p.locator(".page-body .tile-row").waitFor();
  log("kept: tiles", await tiles.count(), "| chips", await p.locator(".page-body .date-chip").count(), "| cover", await p.locator(".page-cover").count());

  // Phone: reorder stacked canvas tiles, move one to another canvas
  const ph = await (await b.newContext({ ...devices["Pixel 7"] })).newPage();
  ph.on("pageerror", (e) => errs.push(e.message));
  await setup(ph);
  const mk = async (name) => {
    await ph.getByRole("button", { name: "Open pages" }).click();
    await ph.getByRole("button", { name: "Add a page of another type" }).click();
    await ph.getByRole("menuitem", { name: /^Canvas page/ }).click();
    await ph.waitForFunction(() => document.activeElement?.classList.contains("board-title"));
    await ph.keyboard.type(name);
  };
  await mk("Other canvas");
  await mk("Phone canvas");
  for (const t of ["First", "Second", "Third"]) {
    await ph.getByRole("button", { name: /Tile$/ }).click();
    await ph.locator(".tile.active .ProseMirror").waitFor();
    await ph.keyboard.type(t);
    await ph.locator(".canvas-head .board-meta").click();
    await ph.waitForTimeout(300);
  }
  const order = () => ph.locator(".stack-item .tile").evaluateAll((els) => els.map((e) => e.innerText.split("\n").pop()));
  log("phone order:", await order());
  // Press and hold the grip of the third tile, drag it to the top
  const g = await ph.locator(".stack-grip").nth(2).boundingBox(), top = await ph.locator(".stack-grip").nth(0).boundingBox();
  await ph.touchscreen.tap(g.x + 5, g.y + 5).catch(() => {});
  const cdp = await ph.context().newCDPSession(ph);
  const touch = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  await touch("touchStart", g.x + 20, g.y + 9); await ph.waitForTimeout(400);
  for (let i = 1; i <= 10; i++) { await touch("touchMove", g.x + 20, g.y + 9 - ((g.y - top.y + 30) * i) / 10); await ph.waitForTimeout(30); }
  await touch("touchEnd", 0, 0); await ph.waitForTimeout(500);
  log("after drag:", await order());
  await ph.screenshot({ path: OUT + "/canvas2-phone.png" });
  // Move a tile to the other canvas
  await ph.locator(".stack-item .tile").nth(0).getByRole("button", { name: /Settings for/ }).click().catch(() => {});
  await ph.keyboard.press("Escape").catch(() => {});
  await ph.locator(".stack-item .tile .tile-head").nth(0).click({ button: "right" });
  await ph.getByRole("menuitem", { name: "Move to another canvas" }).click();
  await ph.getByRole("menuitem", { name: "Other canvas", exact: true }).click();
  log("tiles left here:", await ph.locator(".stack-item").count());
  await b.close();
  if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  console.log("errors: none");
})();
