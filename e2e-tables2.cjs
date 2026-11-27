// More table options: move/duplicate rows and columns, duplicate table, status tags, checkbox and date in cells,
// vertical alignment, totals, filter, numbers, sticky header, column widths, paste from a spreadsheet and copy out.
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
  const bar = p.getByRole("toolbar", { name: "Table" });

  // Move a row down (Rent below Groceries) with the row handle
  await cell(1, 0).click();
  await p.getByRole("button", { name: "Row options" }).click();
  await p.getByRole("menuitem", { name: "Move row down" }).click();
  log("after move row down:", await col(0));
  must((await col(0))[1] === "Rent", "move row failed");

  // Move the Cost column left with the column menu
  await cell(1, 1).click();
  await p.getByRole("button", { name: "Column options" }).click();
  await p.getByRole("menuitem", { name: "Move column left" }).click();
  log("header after move column left:", await rows.first().innerText());

  // Duplicate a row
  await cell(2, 0).click();
  await p.getByRole("button", { name: "Row options" }).click();
  await p.getByRole("menuitem", { name: "Duplicate row" }).click();
  log("rows after duplicate:", await rows.count());

  // Status tags in the Status column
  await cell(1, 2).click();
  await bar.getByRole("button", { name: "Put in this cell" }).click();
  await p.getByRole("menuitem", { name: "Status tag" }).hover();
  await p.getByRole("menuitem", { name: "In progress" }).click();
  await cell(2, 2).click();
  await bar.getByRole("button", { name: "Put in this cell" }).click();
  await p.getByRole("menuitem", { name: "Status tag" }).hover();
  await p.getByRole("menuitem", { name: "Done" }).click();
  log("tags:", await p.locator(".page-body table .tag").allInnerTexts());

  // Total row: Sum of Cost (column now first)
  await cell(1, 0).click();
  await p.getByRole("button", { name: "Column options" }).click();
  await p.getByRole("menuitem", { name: "Total for this column" }).hover();
  await p.getByRole("menuitem", { name: /Sum/ }).click();
  log("total:", await p.locator(".page-body tfoot.t-total td").first().innerText());
  must((await p.locator(".page-body tfoot.t-total td").first().innerText()).includes("2,835"), "sum wrong");
  // Total updates as you type
  await cell(1, 0).click();
  await p.keyboard.press("End"); await p.keyboard.type("0");
  log("cell now:", await cell(1, 0).innerText());
  log("total after typing:", await p.locator(".page-body tfoot.t-total td").first().innerText());
  must((await p.locator(".page-body tfoot.t-total td").first().innerText()).includes("5,895"), "total did not update (or the click missed the cell)");

  // Vertical alignment
  await cell(1, 1).click();
  await p.getByRole("button", { name: "Row options" }).click();
  await p.getByRole("menuitem", { name: "Text in the middle" }).click();
  log("vertical align:", await cell(1, 1).evaluate((el) => getComputedStyle(el).verticalAlign));

  // Numbers and sticky header from Table style and options
  await bar.getByRole("button", { name: "Table style and options" }).click();
  const dlg = p.getByRole("dialog", { name: "Table style and options" });
  await dlg.getByLabel(/Row and column numbers/).check();
  await dlg.getByLabel(/Keep the header row in view/).check();
  await dlg.getByRole("button", { name: "Fit columns to text" }).click();
  log("letters:", await p.locator(".page-body thead.t-letters").innerText(), "| sticky:", await p.locator(".page-body table").getAttribute("data-sticky"));
  await dlg.getByRole("button", { name: "Done" }).click();
  await p.screenshot({ path: OUT + "/tables2.png" });

  // Filter rows
  await cell(1, 0).click();
  await bar.getByRole("button", { name: "Filter rows" }).click();
  await p.getByRole("dialog").locator("input").fill("train");
  await p.getByRole("button", { name: "Filter", exact: true }).click();
  log("filter:", await p.locator(".filter-chip").innerText(), "| visible rows:", await rows.evaluateAll((trs) => trs.filter((t) => t.offsetParent).length));
  await p.screenshot({ path: OUT + "/tables2-filter.png" });
  await p.locator(".filter-chip").getByRole("button", { name: "Show all" }).click();
  log("after Show all:", await rows.evaluateAll((trs) => trs.filter((t) => t.offsetParent).length));

  // Copy cells out as tab-separated text
  await cell(0, 0).click();
  await p.keyboard.down("Shift"); await cell(2, 1).click(); await p.keyboard.up("Shift");
  await p.keyboard.press("Control+c");
  const clip = await p.evaluate(() => navigator.clipboard.readText());
  log("copied for a spreadsheet:", JSON.stringify(clip));
  must(clip.includes("\t"), "copy is not tab-separated");

  // Saved: switch pages and back
  await p.waitForTimeout(700);
  await p.locator(".page-row", { hasText: "Welcome" }).locator(".lbl").click();
  await p.locator(".page-row", { hasText: "Budget" }).locator(".lbl").click();
  await p.locator(".page-body table").waitFor();
  log("kept: tags", await p.locator(".page-body table .tag").count(), "| total row", await p.locator(".page-body tfoot.t-total").count(), "| numbers", await p.locator(".page-body table").getAttribute("data-numbers"));
  await b.close();
  if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  console.log("errors: none");
})();
