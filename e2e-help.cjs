// Help & tips: opens from the ? button and Ctrl+/, topics switch, search finds tips, works on a phone.
const { chromium, devices } = require("playwright");
const OUT = process.env.OUT || require("os").tmpdir();
const log = (...a) => console.log("•", ...a);
const setup = async (p) => {
  await p.goto("http://localhost:4173/");
  await p.getByRole("button", { name: "Use on this device only for now" }).click();
  await p.getByRole("textbox", { name: "Passphrase" }).fill("blue kettle sings");
  await p.getByLabel("Type it again").fill("blue kettle sings");
  await p.getByRole("button", { name: "Create" }).click();
  await p.getByLabel("I saved it somewhere safe").check({ timeout: 20000 });
  await p.getByRole("button", { name: "Open My Folio" }).click();
};
(async () => {
  const b = await chromium.launch();
  const errs = [];
  const p = await (await b.newContext({ viewport: { width: 1360, height: 860 }, deviceScaleFactor: 2 })).newPage();
  p.on("pageerror", (e) => errs.push(e.message));
  await setup(p);
  await p.getByRole("button", { name: "Help and tips" }).click();
  const dlg = p.getByRole("dialog", { name: "Help and tips" });
  await dlg.waitFor();
  log("opens on:", await dlg.locator("h4").first().innerText());
  await dlg.getByRole("button", { name: "Writing faster" }).click();
  log("writing faster tips:", await dlg.locator(".help-tips li").count());
  await p.screenshot({ path: OUT + "/help-desktop.png" });
  await dlg.getByRole("searchbox", { name: "Search help" }).fill("redo");
  const hits = await dlg.locator(".help-tips li").allInnerTexts();
  log("search 'redo':", hits.map((h) => h.replace(/\s+/g, " ")));
  if (!hits.some((h) => /Redo/.test(h))) throw new Error("search did not find redo");
  await dlg.getByRole("searchbox", { name: "Search help" }).fill("zzzz");
  log("no match text:", await dlg.locator(".help-none").innerText());
  await p.keyboard.press("Escape");
  log("closed with Esc:", (await dlg.count()) === 0);
  await p.keyboard.press("Control+/");
  log("Ctrl+/ opens:", await dlg.isVisible());
  await p.keyboard.press("Control+/");
  log("Ctrl+/ closes:", (await dlg.count()) === 0);

  // The table tip: Tab in the last cell adds a row.
  await p.getByRole("button", { name: "Add page" }).click();
  await p.waitForFunction(() => document.activeElement?.classList.contains("page-title"));
  await p.keyboard.type("T"); await p.keyboard.press("Enter");
  await p.getByRole("button", { name: "Table" }).click();
  for (let i = 0; i < 9; i++) await p.keyboard.press("Tab");
  log("rows after Tab in last cell:", await p.locator(".page-body table tr").count());

  // Phone, dark.
  const ph = await (await b.newContext({ ...devices["Pixel 7"], colorScheme: "dark" })).newPage();
  ph.on("pageerror", (e) => errs.push(e.message));
  await setup(ph);
  await ph.getByRole("button", { name: "Open notebooks" }).click();
  await ph.getByRole("button", { name: "Help & tips" }).click();
  await ph.getByRole("dialog", { name: "Help and tips" }).getByRole("button", { name: "Keyboard shortcuts" }).click();
  await ph.screenshot({ path: OUT + "/help-phone.png" });
  log("phone dialog fits:", await ph.locator(".modal.help").evaluate((el) => el.getBoundingClientRect().right <= innerWidth));
  await b.close();
  if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  console.log("errors: none");
})();
