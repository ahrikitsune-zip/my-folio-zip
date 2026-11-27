const { chromium } = require("playwright");
const OUT = process.env.OUT || require("os").tmpdir(), log = (...a) => console.log("•", ...a);
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1360, height: 860 } });
  const errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
  await p.goto("http://localhost:4173/");
  await p.getByRole("button", { name: "Use on this device only for now" }).click();
  await p.getByRole("textbox", { name: "Passphrase" }).fill("blue kettle sings");
  await p.getByLabel("Type it again").fill("blue kettle sings");
  await p.getByRole("button", { name: "Create" }).click();
  await p.getByLabel("I saved it somewhere safe").check({ timeout: 20000 });
  await p.getByRole("button", { name: "Open My Folio" }).click();
  await p.getByRole("button", { name: "Add page" }).click();
  await p.waitForFunction(() => document.activeElement?.classList.contains("page-title"));
  await p.keyboard.type("Reading tracker"); await p.keyboard.press("Enter");
  await p.keyboard.type("Books this month:");
  await p.keyboard.press("Enter");
  await p.getByRole("button", { name: "Table", exact: true }).click();
  const body = p.locator(".page-body");
  log("table:", await body.locator("table").count(), "rows", await body.locator("tr").count(), "cols", await body.locator("tr").first().locator("th,td").count());
  for (const t of ["Book", "Author", "Status"]) { await p.keyboard.type(t); await p.keyboard.press("Tab"); }
  for (const t of ["Emma", "Austen", "Reading"]) { await p.keyboard.type(t); await p.keyboard.press("Tab"); }
  await p.getByRole("button", { name: "Table", exact: true }).click();
  await p.getByRole("menuitem", { name: "Add column right" }).click();
  await p.getByRole("button", { name: "Table", exact: true }).click();
  await p.getByRole("menuitem", { name: "Add row below" }).click();
  log("after add: rows", await body.locator("tr").count(), "cols", await body.locator("tr").first().locator("th,td").count(), "| header cells:", await body.locator("th").count());
  await p.waitForTimeout(800);
  await p.reload(); await p.locator(".page-body table").waitFor();
  log("after reload: rows", await body.locator("tr").count(), "| first row:", (await body.locator("tr").first().innerText()).replace(/\s+/g, " ").trim());
  await p.screenshot({ path: OUT + "/table.png", clip: { x: 260, y: 0, width: 850, height: 420 } });
  await body.locator("td").first().click();
  await p.getByRole("button", { name: "Table", exact: true }).click();
  await p.getByRole("menuitem", { name: "Delete table…" }).click();
  log("asks before deleting table:", await p.getByRole("dialog", { name: "Delete this table?" }).isVisible());
  await p.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
  log("still there after cancel:", await body.locator("table").count());
  // 8th theme
  await p.getByRole("button", { name: "Settings" }).click();
  log("themes:", await p.locator(".theme-card").count());
  await p.locator(".theme-card", { hasText: "Lilac dusk" }).click();
  for (const m of ["Light", "Dark"]) {
    await p.getByRole("radio", { name: m }).click();
    await p.getByRole("button", { name: "Close settings" }).click();
    await p.screenshot({ path: `${OUT}/lilac-${m}.png`, clip: { x: 0, y: 0, width: 760, height: 330 } });
    await p.getByRole("button", { name: "Settings" }).click();
  }
  await p.screenshot({ path: OUT + "/settings-8.png" });
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})().catch((e) => { console.error("FAILED", e.message); process.exit(1); });
