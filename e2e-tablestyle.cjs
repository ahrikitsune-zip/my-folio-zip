// Table customization: the floating table bar, column menu, sort, align, cell color, style and options.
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
  if (await p.getByRole("button", { name: "Open pages" }).isVisible()) await p.getByRole("button", { name: "Open pages" }).click();
  await p.getByRole("button", { name: "Add page" }).click();
  await p.waitForFunction(() => document.activeElement?.classList.contains("page-title"));
  await p.keyboard.type("Reading tracker"); await p.keyboard.press("Enter");
  await p.keyboard.type("Books I'm reading this season.");
  await p.keyboard.press("Enter");
  if (await p.getByRole("button", { name: "Table", exact: true }).isVisible()) await p.getByRole("button", { name: "Table", exact: true }).click();
  else { await p.getByRole("button", { name: "More formatting" }).click(); await p.getByRole("menuitem", { name: "Table", exact: true }).click(); }
  const rows = [["Book", "Author", "Pages"], ["Persuasion", "Jane Austen", "249"], ["Middlemarch", "George Eliot", "880"], ["Emma", "Jane Austen", "474"], ["North and South", "Elizabeth Gaskell", "521"]];
  for (let r = 0; r < rows.length; r++) for (let c = 0; c < 3; c++) {
    await p.keyboard.type(rows[r][c]);
    if (!(r === rows.length - 1 && c === 2)) await p.keyboard.press("Tab");
  }
};
const colText = (p, i) => p.locator(".page-body table tr").evaluateAll((trs, i) => trs.slice(1).map((tr) => tr.children[i].textContent), i);
(async () => {
  const b = await chromium.launch();
  const errs = [];
  const p = await (await b.newContext({ viewport: { width: 1360, height: 860 }, deviceScaleFactor: 2 })).newPage();
  p.on("pageerror", (e) => errs.push(e.message));
  await setup(p);
  const bar = p.getByRole("toolbar", { name: "Table" });
  log("table bar shows in a table:", await bar.isVisible());
  must(await bar.isVisible(), "no table bar");

  // Sort by Pages (cursor is in the Pages column): numbers sort as numbers.
  await bar.getByRole("button", { name: "Sort by this column" }).click();
  await p.getByRole("menuitem", { name: /Sort A to Z/ }).click();
  const pages = await colText(p, 2);
  log("sorted by pages:", pages);
  must(pages.join() === "249,474,521,880", "numeric sort wrong");
  log("header row stayed on top:", await p.locator(".page-body table tr").first().innerText());

  // Column menu: sort the Book column Z to A.
  await p.locator(".page-body table tr").nth(1).locator("td").first().click();
  await p.getByRole("button", { name: "Column options" }).click();
  await p.getByRole("menuitem", { name: /Sort Z to A/ }).click();
  log("books Z to A:", await colText(p, 0));
  must((await colText(p, 0))[0] === "Persuasion", "Z to A wrong");

  // Align: the Pages column right, via the column menu.
  await p.locator(".page-body table tr").nth(1).locator("td").nth(2).click();
  await p.getByRole("button", { name: "Column options" }).click();
  await p.getByRole("menuitem", { name: "Align column right" }).click();
  const aligns = await p.locator(".page-body table tr").evaluateAll((trs) => trs.map((tr) => getComputedStyle(tr.children[2]).textAlign));
  log("pages column aligned:", aligns.join(","));
  must(aligns.every((a) => a === "right"), "column align failed");

  // Cell color on one cell.
  await p.locator(".page-body table tr").nth(2).locator("td").first().click();
  await bar.getByRole("button", { name: "Cell color" }).click();
  await p.locator(".cp-f.hex input").fill("#F7C8D3");
  await p.getByRole("button", { name: "Apply" }).click();
  const bg = await p.locator(".page-body table tr").nth(2).locator("td").first().evaluate((el) => getComputedStyle(el).backgroundColor);
  log("cell color:", bg);
  must(bg === "rgb(247, 200, 211)", "cell color failed");

  // Style and options.
  await p.locator(".page-body table tr").nth(1).locator("td").first().click();
  await bar.getByRole("button", { name: "Table style and options" }).click();
  const dlg = p.getByRole("dialog", { name: "Table style and options" });
  await dlg.getByRole("button", { name: "Striped rows" }).click();
  await dlg.getByLabel("Header column (first column bold)").check();
  log("style:", await p.locator(".page-body table").getAttribute("data-tstyle"), "| first column headers:", await p.locator(".page-body table tr th:first-child").count());
  await p.screenshot({ path: OUT + "/table-style-dialog.png" });
  await dlg.getByLabel("Fit table to page width").uncheck();
  log("fit off:", await p.locator(".page-body table").getAttribute("data-fit"));
  await dlg.getByLabel("Fit table to page width").check();
  await dlg.getByRole("button", { name: "Done" }).click();
  await p.locator(".page-body table tr").nth(3).locator("td").nth(1).click();
  await p.screenshot({ path: OUT + "/table-striped.png" });

  // Saved in the page: switch away and back.
  await p.getByRole("button", { name: "Welcome to My Folio" }).first().click();
  await p.getByRole("button", { name: "Reading tracker" }).first().click();
  const t = p.locator(".page-body table");
  log("after reopening — style:", await t.getAttribute("data-tstyle"), "| cell color kept:", await p.locator(".page-body [data-bg]").count());
  must(await t.getAttribute("data-tstyle") === "striped", "style not saved");
  must(await p.locator(".page-body [data-bg]").count() === 1, "cell color not saved");

  // Undo brings a sort back.
  log("bar hidden outside a table:", await (async () => { await p.locator(".page-body p").first().click(); return !(await bar.isVisible().catch(() => false)); })());

  // Dark page, soft style.
  await p.locator(".page-body table tr").nth(1).locator("td").first().click();
  await bar.getByRole("button", { name: "Table style and options" }).click();
  await dlg.getByRole("button", { name: "Soft colored" }).click();
  await dlg.getByRole("button", { name: "Done" }).click();

  // Phone: the bar fits on screen.
  const ph = await (await b.newContext({ ...devices["Pixel 7"] })).newPage();
  ph.on("pageerror", (e) => errs.push(e.message));
  await setup(ph);
  const pb = await ph.getByRole("toolbar", { name: "Table" }).boundingBox();
  log("phone bar inside screen:", pb.x >= 0 && pb.x + pb.width <= 412 + 1);
  await ph.screenshot({ path: OUT + "/table-phone.png" });
  await b.close();
  if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  console.log("errors: none");
})();
