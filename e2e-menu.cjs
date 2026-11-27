// Right-click menu in the page: quick bar, clipboard, submenus, links, block moves, table options.
const { chromium } = require("playwright");
const OUT = process.env.OUT || require("os").tmpdir();
const log = (...a) => console.log("•", ...a);
const must = (ok, msg) => { if (!ok) throw new Error(msg); };
(async () => {
  const b = await chromium.launch();
  const errs = [];
  const ctx = await b.newContext({ viewport: { width: 1360, height: 860 }, deviceScaleFactor: 2, permissions: ["clipboard-read", "clipboard-write"] });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errs.push(e.message));
  await p.goto("http://localhost:4173/");
  await p.getByRole("button", { name: "Use on this device only for now" }).click();
  await p.getByRole("textbox", { name: "Passphrase" }).fill("blue kettle sings");
  await p.getByLabel("Type it again").fill("blue kettle sings");
  await p.getByRole("button", { name: "Create" }).click();
  await p.getByLabel("I saved it somewhere safe").check({ timeout: 20000 });
  await p.getByRole("button", { name: "Open My Folio" }).click();
  await p.getByRole("button", { name: "Add page" }).click();
  await p.waitForFunction(() => document.activeElement?.classList.contains("page-title"));
  await p.keyboard.type("Menu test"); await p.keyboard.press("Enter");
  await p.keyboard.type("First line here\nSecond line here\nThird line here");
  const body = p.locator(".page-body");
  const para = (i) => body.locator("p").nth(i);
  const menu = p.getByRole("menu").first();

  // Right-click a word after selecting it: the quick bar colors it.
  await para(0).dblclick({ position: { x: 5, y: 8 } });
  await para(0).click({ button: "right", position: { x: 5, y: 8 } });
  log("menu open:", await menu.isVisible(), "| quick bar:", await p.locator(".quick-bar").isVisible());
  await p.screenshot({ path: OUT + "/menu.png" });
  await p.getByRole("button", { name: "Text color #286983" }).click();
  log("quick color applied:", await body.locator('span[style*="color"]').first().getAttribute("style"));
  must(await body.locator('span[style*="color"]').count() === 1, "quick color failed");

  // Copy then paste as plain text.
  await para(0).dblclick({ position: { x: 5, y: 8 } });
  await para(0).click({ button: "right", position: { x: 5, y: 8 } });
  await p.getByRole("menuitem", { name: /^Copy/ }).click();
  await para(2).click({ position: { x: 200, y: 8 } }); await p.keyboard.press("End");
  await para(2).click({ button: "right" });
  await p.getByRole("menuitem", { name: /^Paste as plain text/ }).click();
  await p.waitForTimeout(200);
  log("pasted:", await para(2).innerText());
  must((await para(2).innerText()).endsWith("First"), "paste failed");

  // Format submenu: make the second line a heading.
  await para(1).click({ button: "right" });
  await p.getByRole("menuitem", { name: "Format" }).hover();
  await p.screenshot({ path: OUT + "/menu-format.png" });
  await p.getByRole("menuitem", { name: /^Big heading/ }).click();
  log("heading:", await body.locator("h1").innerText());

  // Move block up: the heading goes first.
  await body.locator("h1").click({ button: "right" });
  await p.getByRole("menuitem", { name: "Move block up" }).click();
  log("first block now:", await body.locator(":scope > *").first().innerText());
  must((await body.locator(":scope > *").first().innerText()) === "Second line here", "move up failed");

  // Delete block, then Undo from the toast.
  const n = await body.locator(":scope > *").count();
  await body.locator("h1").click({ button: "right" });
  await p.getByRole("menuitem", { name: "Delete block" }).click();
  log("blocks after delete:", await body.locator(":scope > *").count(), "of", n);
  await p.getByRole("button", { name: "Undo", exact: true }).click();
  log("after undo:", await body.locator(":scope > *").count());
  must(await body.locator(":scope > *").count() === n, "undo failed");

  // Add a link on a selected word.
  await para(0).dblclick({ position: { x: 5, y: 8 } });
  await para(0).click({ button: "right", position: { x: 5, y: 8 } });
  await p.getByRole("menuitem", { name: "Add a link…" }).click();
  await p.getByRole("dialog").locator("input").fill("example.com");
  await p.getByRole("button", { name: "Save" }).click();
  log("link:", await body.locator("a").getAttribute("href"));

  // Insert a table from the menu, then the Table submenu appears inside it.
  await para(1).click({ button: "right" });
  await p.getByRole("menuitem", { name: "Insert" }).click();
  await p.getByRole("menuitem", { name: "Table" }).click();
  await body.locator("table td").first().click({ button: "right" });
  await p.getByRole("menuitem", { name: "Table" }).hover();
  await p.getByRole("menuitem", { name: "Add row below" }).click();
  log("table rows:", await body.locator("table tr").count());
  must(await body.locator("table tr").count() === 4, "table submenu failed");

  // Shift + right-click leaves the browser's menu alone.
  await para(0).click({ button: "right", modifiers: ["Shift"] });
  log("shift+right-click opens My Folio menu:", await p.locator(".menu").count() > 0);
  must(await p.locator(".menu").count() === 0, "shift-right-click should not open the menu");

  // Dark mode look.
  const dk = await (await b.newContext({ viewport: { width: 1100, height: 760 }, colorScheme: "dark", deviceScaleFactor: 2 })).newPage();
  dk.on("pageerror", (e) => errs.push(e.message));
  await dk.goto("http://localhost:4173/");
  await dk.getByRole("button", { name: "Use on this device only for now" }).click();
  await dk.getByRole("textbox", { name: "Passphrase" }).fill("blue kettle sings");
  await dk.getByLabel("Type it again").fill("blue kettle sings");
  await dk.getByRole("button", { name: "Create" }).click();
  await dk.getByLabel("I saved it somewhere safe").check({ timeout: 20000 });
  await dk.getByRole("button", { name: "Open My Folio" }).click();
  await dk.locator(".page-body p").first().click({ button: "right", position: { x: 40, y: 8 } });
  await dk.getByRole("menuitem", { name: "Insert" }).hover();
  await dk.screenshot({ path: OUT + "/menu-dark.png" });
  await b.close();
  if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  console.log("errors: none");
})();
