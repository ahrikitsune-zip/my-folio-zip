// Organizing and templates: move to, copy to, duplicate, archive + Archive view, page history + restore,
// templates (starter, save as template, section default); sticky note resizing by edges and the Size menu.
const { chromium } = require("playwright");
const OUT = process.env.OUT || require("os").tmpdir();
const log = (...a) => console.log("•", ...a);
const must = (ok, msg) => { if (!ok) throw new Error(msg); };
(async () => {
  const b = await chromium.launch();
  const errs = [];
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })).newPage();
  p.on("pageerror", (e) => errs.push(e.message));
  await p.clock.install();
  await p.goto("http://localhost:4173/");
  await p.getByRole("button", { name: "Use on this device only for now" }).click();
  await p.getByRole("textbox", { name: "Passphrase" }).fill("blue kettle sings");
  await p.getByLabel("Type it again").fill("blue kettle sings");
  await p.getByRole("button", { name: "Create" }).click();
  await p.getByLabel("I saved it somewhere safe").check({ timeout: 20000 });
  await p.getByRole("button", { name: "Open My Folio" }).click();
  await p.locator(".page-body").waitFor();
  const row = (t) => p.locator(".page-row", { hasText: t });
  const more = async (t) => { await p.locator(".pages").getByRole("button", { name: `More for ${t}`, exact: true }).click(); };

  // A second notebook to move things into
  await p.getByRole("button", { name: "New notebook", exact: true }).first().click();
  await p.getByRole("dialog").locator("input").first().fill("Work");
  await p.getByRole("button", { name: "Create" }).click();
  await p.waitForFunction(() => document.activeElement?.classList.contains("page-title"));
  await p.keyboard.type("Work page");
  await p.locator(".side [role=tree]").getByRole("button", { name: "My notebook", exact: true }).click();
  await p.waitForTimeout(300);
  await p.locator(".side [role=tree]").getByRole("button", { name: "My notebook", exact: true }).click();
  await p.waitForTimeout(300);
  await row("Welcome").locator(".lbl").click();

  // Template from the starter set
  await p.getByRole("button", { name: "Add a page of another type" }).click();
  await p.getByRole("menuitem", { name: "From a template…" }).click();
  await p.getByRole("button", { name: /Meeting notes/ }).click();
  await p.waitForFunction(() => document.activeElement?.classList.contains("page-title"));
  await p.keyboard.type("Kickoff");
  log("from template — headings:", await p.locator(".page-body h2").allInnerTexts());
  must((await p.locator(".page-body h2").count()) >= 4, "template not applied");
  await p.keyboard.press("Enter"); await p.keyboard.type("Version one text. ");
  await p.waitForTimeout(700);

  // Page history: 11 minutes later, edit again → the earlier version is kept
  await p.clock.fastForward(11 * 60 * 1000);
  await p.locator(".page-body p").first().click();
  await p.keyboard.press("End");
  await p.keyboard.type("Version two.");
  await p.waitForTimeout(800);
  await p.getByRole("button", { name: "Page menu" }).click();
  await p.getByRole("menuitem", { name: "Page history…" }).click();
  const hist = p.getByRole("dialog", { name: "Page history" });
  log("versions:", await hist.locator(".hist-list li > button").count(), "| preview has v1:", (await hist.locator(".hist-preview").innerText()).includes("Version one"), "| has v2:", (await hist.locator(".hist-preview").innerText()).includes("Version two"));
  await p.screenshot({ path: OUT + "/organize-history.png" });
  await hist.getByRole("button", { name: "Restore this version" }).click();
  await p.getByRole("dialog").getByRole("button", { name: "Restore" }).click();
  await p.waitForTimeout(500);
  log("restored (v2 gone):", !(await p.locator(".page-body").innerText()).includes("Version two"));
  must(!(await p.locator(".page-body").innerText()).includes("Version two"), "restore did not show");

  // Save as template, then make it the section default
  await p.getByRole("button", { name: "Page menu" }).click();
  await p.getByRole("menuitem", { name: "Save as template…" }).click();
  await p.getByRole("dialog").locator("input").fill("My kickoff");
  await p.getByRole("button", { name: "Save", exact: true }).click();
  await p.getByRole("tab", { name: /Notes/ }).click({ button: "right" });
  await p.getByRole("menuitem", { name: "New pages start from…" }).click();
  await p.screenshot({ path: OUT + "/organize-templates.png" });
  await p.locator(".tpl-main", { hasText: "My kickoff" }).click();
  await p.getByRole("button", { name: "New page", exact: true }).click();
  await p.waitForFunction(() => document.activeElement?.classList.contains("page-title"));
  await p.keyboard.type("Second kickoff");
  log("section default used:", (await p.locator(".page-body").innerText()).includes("Version one"));

  // Duplicate, Move to, Copy to
  await more("Second kickoff");
  await p.getByRole("menuitem", { name: "Duplicate" }).click();
  log("duplicate:", await row("Copy of Second kickoff").count());
  await more("Copy of Second kickoff");
  await p.getByRole("menuitem", { name: "Move to…" }).click();
  await p.screenshot({ path: OUT + "/organize-move.png" });
  await p.locator(".mv-pick", { hasText: "Work" }).first().locator("..").getByRole("button", { name: "Expand" }).click();
  await p.locator(".mv-pick", { hasText: "Notes" }).last().click();
  log("moved out:", (await row("Copy of Second kickoff").count()) === 0, "| toast:", await p.locator(".toast").innerText());
  await more("Kickoff");
  await p.getByRole("menuitem", { name: "Copy to…" }).click();
  await p.locator(".mv-pick", { hasText: "Work" }).first().locator("..").getByRole("button", { name: "Expand" }).click();
  await p.locator(".mv-pick", { hasText: "Notes" }).last().click();
  await p.locator(".side [role=tree]").getByRole("button", { name: "Work", exact: true }).click();
  log("in Work now:", await p.locator(".page-row .txt").allInnerTexts());

  // Archive and bring back
  await p.locator(".side [role=tree]").getByRole("button", { name: "My notebook", exact: true }).click();
  await more("Second kickoff");
  await p.getByRole("menuitem", { name: "Archive" }).click();
  log("archived (gone from list):", (await row("Second kickoff").count()) === 0);
  await p.locator(".smart").getByRole("button", { name: /^Archive/ }).click();
  log("archive view:", await p.locator(".view-list .view-title").allInnerTexts());
  await p.getByRole("button", { name: "Unarchive" }).click();
  await p.getByRole("button", { name: "Close view" }).click();
  log("back in list:", await row("Second kickoff").count());

  // Sticky note: resize from the right edge and with the Size menu
  await p.getByRole("button", { name: "Add a page of another type" }).click();
  await p.getByRole("menuitem", { name: /^Sticky board/ }).click();
  for (const t of ["One", "Two", "Three"]) { await p.getByRole("button", { name: "New sticky" }).click(); await p.locator(".note.active .ProseMirror").waitFor(); await p.keyboard.type(t); await p.locator(".board-meta").click(); await p.waitForTimeout(200); }
  const note = p.locator(".note").first();
  const w0 = await note.evaluate((el) => el.offsetWidth);
  await note.hover();
  const e = await note.locator(".note-edge.r").boundingBox();
  await p.mouse.move(e.x + 5, e.y + e.height / 2); await p.mouse.down(); await p.mouse.move(e.x + w0 + 30, e.y + e.height / 2, { steps: 8 }); await p.mouse.up();
  await p.waitForTimeout(300);
  log("right edge drag:", w0, "→", await note.evaluate((el) => el.offsetWidth));
  await p.locator(".note").nth(1).hover();
  await p.locator(".note").nth(1).getByRole("button", { name: /^More for/ }).click();
  await p.getByRole("menuitem", { name: "Size" }).hover();
  await p.getByRole("menuitem", { name: /Full width/ }).click();
  await p.waitForTimeout(300);
  log("full width note spans:", await p.locator(".note").nth(1).evaluate((el) => el.parentElement.style.gridColumn));
  await p.locator(".note").nth(2).hover();
  await p.screenshot({ path: OUT + "/organize-notes.png" });
  await b.close();
  if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  console.log("errors: none");
})();
