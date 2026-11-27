// Page extras (font and size, section default, info, focus mode, new window, print) and toolbar extras
// (insert menu, date, link to a page, alignment, sub/superscript, undo/redo, your own toolbar).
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
  await p.locator(".page-body").waitFor();
  const wrap = p.locator(".page-wrap");

  // Page font and size
  await p.getByRole("button", { name: "Page menu" }).click();
  await p.getByRole("menuitem", { name: /Page font and size/ }).click();
  const dlg = p.getByRole("dialog", { name: "Page font" });
  await dlg.getByRole("button", { name: /Lexend/ }).click();
  await dlg.getByRole("radio", { name: "Large" }).click();
  log("page look:", await wrap.getAttribute("class"), "| body font:", await p.locator(".page-body").evaluate((el) => getComputedStyle(el).fontFamily.split(",")[0]));
  await p.screenshot({ path: OUT + "/extras-font.png" });
  await dlg.getByRole("button", { name: /Use for every page in/ }).click();
  await p.getByRole("button", { name: "New page", exact: true }).click();
  await p.waitForFunction(() => document.activeElement?.classList.contains("page-title"));
  log("new page in the section follows:", await wrap.getAttribute("class"));
  must((await wrap.getAttribute("class")).includes("font-lexend"), "section default not used");
  await p.keyboard.type("Links and dates"); await p.keyboard.press("Enter");

  // Insert menu: date, link to a page
  await p.getByRole("button", { name: "Insert", exact: true }).click();
  await p.getByRole("menuitem", { name: "Date…" }).click();
  await p.getByRole("button", { name: "Today" }).click();
  log("date inserted:", await p.locator(".page-body p").first().innerText());
  await p.keyboard.type("see ");
  await p.getByRole("button", { name: "Insert", exact: true }).click();
  await p.getByRole("menuitem", { name: "Link to a page…" }).click();
  await p.getByRole("textbox", { name: "Find a page" }).fill("welcome");
  await p.locator(".pp-list button").first().click();
  log("page link:", await p.locator('.page-body a[href^="#p="]').innerText());

  // Alignment, superscript, undo/redo
  await p.keyboard.press("Enter");
  await p.keyboard.type("Centered line");
  await p.getByRole("button", { name: "Alignment" }).click();
  await p.getByRole("menuitem", { name: /Center/ }).click();
  log("aligned:", await p.locator(".page-body p").last().evaluate((el) => getComputedStyle(el).textAlign));
  await p.keyboard.type(" E=mc");
  await p.waitForTimeout(200);
  await p.keyboard.press("Control+.");
  await p.keyboard.type("2");
  log("superscript:", await p.locator(".page-body sup").innerText());
  await p.getByRole("button", { name: "Undo (Ctrl+Z)" }).click();
  log("undo removed it:", (await p.locator(".page-body sup").count()) === 0);
  await p.getByRole("button", { name: "Redo (Ctrl+Y)" }).click();
  log("redo put it back:", (await p.locator(".page-body sup").count()) === 1);
  await p.screenshot({ path: OUT + "/extras-toolbar.png" });

  // Page info
  await p.waitForTimeout(600);
  await p.getByRole("button", { name: "Page menu" }).click();
  await p.getByRole("menuitem", { name: /Page info/ }).click();
  const info = (await p.getByRole("dialog", { name: "Page info" }).innerText()).replace(/\n/g, " | ");
  log("info:", info.slice(0, 160));
  await p.getByRole("dialog", { name: "Page info" }).getByRole("button", { name: "Close" }).click();

  // Click the page link → goes to that page
  await p.locator('.page-body a[href^="#p="]').click();
  await p.waitForFunction(() => document.querySelector(".page-title")?.value === "Welcome to My Folio");
  log("link opened:", await p.locator(".page-title").inputValue());
  await p.getByRole("button", { name: "Back" }).click();

  // Focus mode
  await p.keyboard.press("Control+Shift+F");
  log("focus hides panels:", !(await p.locator("nav.side").isVisible()) && !(await p.locator(".topbar").isVisible()));
  await p.screenshot({ path: OUT + "/extras-focus.png" });
  await p.locator(".page-meta").click();
  await p.keyboard.press("Escape");
  log("Esc leaves focus:", await p.locator("nav.side").isVisible());

  // Your own toolbar: hide Bold, move Picture to the front
  await p.getByRole("button", { name: "Settings", exact: true }).click();
  await p.getByRole("button", { name: /Choose and arrange toolbar buttons/ }).click();
  await p.getByRole("checkbox", { name: "Show Bold" }).uncheck();
  for (let i = 0; i < 25; i++) { const up = p.getByRole("button", { name: "Move Picture up" }); if (await up.isDisabled()) break; await up.click(); }
  await p.screenshot({ path: OUT + "/extras-toolbar-settings.png" });
  await p.getByRole("button", { name: "Done" }).click();
  await p.getByRole("button", { name: "Close settings" }).click();
  const first = await p.locator(".toolbar .tb-btn").first().getAttribute("aria-label");
  log("toolbar now starts with:", first, "| bold hidden:", (await p.locator('.toolbar .tb-btn[aria-label="Bold (Ctrl+B)"]').count()) === 0);
  must(first === "Picture", "toolbar order not applied");

  // Open in a new window; an edit there shows here straight away
  const [pop] = await Promise.all([ctx.waitForEvent("page"), (async () => { await p.getByRole("button", { name: "Page menu" }).click(); await p.getByRole("menuitem", { name: "Open in a new window" }).click(); })()]);
  pop.on("pageerror", (e) => errs.push(e.message));
  await pop.waitForFunction(() => document.querySelector(".page-title")?.value === "Links and dates", null, { timeout: 15000 });
  log("new window opened on:", await pop.locator(".page-title").inputValue());
  await pop.locator(".page-body p").last().click();
  await pop.keyboard.press("End");
  await pop.keyboard.type(" — typed in the other window");
  await pop.waitForTimeout(900);
  await p.locator(".page-meta").click();
  await p.waitForFunction(() => document.querySelector(".page-body")?.innerText.includes("typed in the other window"), null, { timeout: 5000 }).catch(() => {});
  log("other window's edit shows here:", (await p.locator(".page-body").innerText()).includes("typed in the other window"));

  // Print view
  await p.emulateMedia({ media: "print" });
  log("print hides the app around the page:", !(await p.locator("nav.side").isVisible()) && await p.locator(".page-body").isVisible());
  await p.emulateMedia({ media: "screen" });
  await b.close();
  if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  console.log("errors: none");
})();
