// Drag the row and column handles to move rows and columns; a plain click still opens the menu.
const { chromium } = require("playwright");
const OUT = process.env.OUT || require("os").tmpdir();
const log = (...a) => console.log("•", ...a);
const must = (ok, msg) => { if (!ok) throw new Error(msg); };
(async () => {
  const b = await chromium.launch();
  const errs = [];
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, permissions: ["clipboard-read", "clipboard-write"] });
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
  await p.keyboard.type("Budget"); await p.keyboard.press("Enter");

  // Paste tab-separated text (as copied from Excel or Google Sheets) → a table
  await p.evaluate(() => {
    const dt = new DataTransfer();
    dt.setData("text/plain", "Item\tCost\tStatus\nRent\t1,200\t\nGroceries\t340\t\nTrain pass\t95\t\n");
    document.querySelector(".page-body").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  const rows = p.locator(".page-body table tbody tr");
  await rows.first().waitFor();
  const col = (i) => rows.evaluateAll((trs, i) => trs.slice(1).map((tr) => tr.children[i]?.innerText.trim()), i);
  log("pasted table:", await rows.count(), "rows |", await col(0));
  must(await rows.count() === 4, "paste from spreadsheet failed");

  const cell = (r, c) => rows.nth(r).locator("> *").nth(c);
  const drag = async (handle, to) => {
    const h = await handle.boundingBox(), t = await to.boundingBox();
    await p.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
    await p.mouse.down();
    await p.mouse.move(h.x + h.width / 2 + 3, h.y + h.height / 2 + 3, { steps: 2 });
    await p.mouse.move(t.x + t.width / 2, t.y + t.height / 2, { steps: 8 });
    must(await p.locator(".t-drop").isVisible(), "no drop marker while dragging");
    await p.screenshot({ path: OUT + "/table-drag.png" });
    await p.mouse.up();
  };

  // Drag Rent (row 1) to the bottom (Train pass row)
  await cell(1, 0).click();
  await drag(p.getByRole("button", { name: "Row options" }), cell(3, 0));
  log("after dragging Rent down:", await col(0));
  must(JSON.stringify(await col(0)) === JSON.stringify(["Groceries", "Train pass", "Rent"]), "row drag failed");
  must(await p.getByRole("menu").count() === 0, "menu opened after a drag");

  // Header row can't be dragged into: dragging a row up to the header lands it first under the header
  await cell(3, 0).click();
  await drag(p.getByRole("button", { name: "Row options" }), cell(0, 0));
  log("after dragging Rent to the top:", await col(0));
  must((await col(0))[0] === "Rent", "row drag to top failed");
  must((await rows.first().innerText()).startsWith("Item"), "header row moved");

  await p.waitForTimeout(700); // so the column move is its own undo step
  // Drag the Status column (2) to the front
  await cell(1, 2).click();
  await drag(p.getByRole("button", { name: "Column options" }), cell(0, 0));
  const head = await rows.first().evaluate((tr) => [...tr.children].map((c) => c.innerText.trim()));
  log("header after dragging Status left:", head);
  must(JSON.stringify(head) === JSON.stringify(["Status", "Item", "Cost"]), "column drag failed");

  // A plain click still opens the menu
  await cell(1, 1).click();
  await p.getByRole("button", { name: "Row options" }).click();
  must(await p.getByRole("menuitem", { name: "Move row down" }).isVisible(), "click no longer opens the menu");
  await p.keyboard.press("Escape");

  // Undo puts the column back
  await cell(1, 1).click();
  await p.keyboard.press("Control+z");
  const undone = await rows.first().evaluate((tr) => [...tr.children].map((c) => c.innerText.trim()));
  log("after undo:", undone);
  must(undone[0] === "Item", "undo did not put the column back");

  must(errs.length === 0, "page errors: " + errs.join("; "));
  log("OK");
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
