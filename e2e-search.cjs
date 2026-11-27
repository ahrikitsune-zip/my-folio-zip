// Search everything + top bar: Ctrl+K, results from pages/notes/tiles/sections, accents, filters, open selects the match,
// back/forward, New page (button and Ctrl+Alt+N), phone.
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
  const p = await (await b.newContext({ viewport: { width: 1360, height: 860 }, deviceScaleFactor: 2 })).newPage();
  p.on("pageerror", (e) => errs.push(e.message));
  await setup(p);

  // A page made with Ctrl+Alt+N
  await p.locator(".page-body").click();
  await p.keyboard.press("Control+Alt+n");
  await p.waitForFunction(() => document.activeElement?.classList.contains("page-title"));
  await p.keyboard.type("Trip to Lisbon"); await p.keyboard.press("Enter");
  await p.keyboard.type("Book the tram tickets. Try the pastéis at the café near the river. Long text after it so the match is in the middle of a paragraph.");
  await p.waitForTimeout(700);
  // A page made with the top bar button
  await p.getByRole("button", { name: "New page", exact: true }).click();
  await p.waitForFunction(() => document.activeElement?.classList.contains("page-title"));
  await p.keyboard.type("Recipes"); await p.keyboard.press("Enter");
  await p.keyboard.type("Cafe latte with oat milk");
  await p.waitForTimeout(700);
  // A sticky board with a note
  await p.getByRole("button", { name: "Add a page of another type" }).click();
  await p.getByRole("menuitem", { name: /^Sticky board/ }).click();
  await p.getByRole("button", { name: "New sticky" }).click();
  await p.locator(".note.active .ProseMirror").waitFor();
  await p.keyboard.type("Ask Ana about the shared calendar");
  await p.locator(".board-meta").click();
  await p.waitForTimeout(600);

  // Ctrl+K and an accent-insensitive search
  await p.keyboard.press("Control+k");
  const dlg = p.getByRole("dialog", { name: "Search everything" });
  await dlg.getByRole("combobox").fill("cafe");
  await p.waitForTimeout(150);
  const titles = await dlg.locator(".sr-title").allInnerTexts();
  log("'cafe' finds:", titles);
  must(titles.includes("Trip to Lisbon") && titles.includes("Recipes"), "accent search failed");
  log("snippet:", await dlg.locator(".sr-snip").first().innerText());
  await p.screenshot({ path: OUT + "/search.png" });

  // Find the sticky note, open it: the note flashes
  await dlg.getByRole("combobox").fill("calendar ana");
  await p.waitForTimeout(150);
  log("note hit:", await dlg.locator(".sr-title").first().innerText(), "|", await dlg.locator(".sr-where").first().innerText());
  await dlg.getByRole("combobox").press("Enter");
  await p.waitForTimeout(200);
  log("opened board, note flashing:", await p.locator(".note.found").count());

  // Open a page result: the match is selected
  await p.keyboard.press("Control+k");
  await dlg.getByRole("combobox").fill("tram");
  await dlg.getByRole("combobox").press("Enter");
  await p.waitForTimeout(400);
  const selText = await p.evaluate(() => window.getSelection().toString());
  log("opened page:", await p.locator(".page-title").inputValue(), "| selected:", JSON.stringify(selText));
  must(selText.toLowerCase() === "tram", "match not selected");

  // Filters
  await p.keyboard.press("Control+k");
  await dlg.getByRole("combobox").fill("notes");
  await dlg.getByRole("button", { name: "Notebooks & sections" }).click();
  log("sections named 'notes':", await dlg.locator(".sr-title").allInnerTexts());
  await p.keyboard.press("Escape");
  log("Esc closes:", (await dlg.count()) === 0);

  // Back and forward
  await p.getByRole("button", { name: "Back" }).click();
  log("back to:", await p.locator(".board-title").inputValue().catch(() => p.locator(".page-title").inputValue()));
  await p.getByRole("button", { name: "Forward" }).click();
  await p.waitForFunction(() => document.querySelector(".page-title")?.value === "Trip to Lisbon");
  log("forward to:", await p.locator(".page-title").inputValue());
  await p.locator(".page-meta").click();
  await p.keyboard.press("Alt+ArrowLeft");
  await p.locator(".board-title").waitFor({ timeout: 3000 }).catch(() => {});
  log("Alt+← to:", await p.locator(".board-title").inputValue().catch(() => "?"));
  must(await p.locator(".board-title").count() === 1, "Alt+Left did not go back");

  // Sidebar search button
  await p.getByRole("button", { name: "Search everything" }).first().click();
  log("sidebar opens search:", await dlg.isVisible());
  await p.keyboard.press("Escape");

  // Phone
  const ph = await (await b.newContext({ ...devices["Pixel 7"] })).newPage();
  ph.on("pageerror", (e) => errs.push(e.message));
  await setup(ph);
  await ph.getByRole("button", { name: "Search everything" }).click();
  await ph.getByRole("combobox").fill("first page");
  await ph.waitForTimeout(150);
  await ph.screenshot({ path: OUT + "/search-phone.png" });
  log("phone results:", await ph.locator(".sr-title").allInnerTexts());
  await b.close();
  if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  console.log("errors: none");
})();
