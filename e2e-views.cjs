// Smart views: All pages, To-do (tick from the view), Favorites (star), Trash (restore, delete forever, empty), Not synced.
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
const newPage = async (p, title, lines) => {
  await p.getByRole("button", { name: "Add page" }).click();
  await p.waitForFunction(() => document.activeElement?.classList.contains("page-title"));
  await p.keyboard.type(title); await p.keyboard.press("Enter");
  for (const l of lines) { await p.keyboard.type(l); await p.keyboard.press("Enter"); }
  await p.waitForTimeout(700); // let the page save
};
(async () => {
  const b = await chromium.launch();
  const errs = [];
  const p = await (await b.newContext({ viewport: { width: 1360, height: 860 }, deviceScaleFactor: 2 })).newPage();
  p.on("pageerror", (e) => errs.push(e.message));
  await setup(p);
  await newPage(p, "Groceries", ["[ ] Eggs", "Oat milk", "Basil"]);
  await newPage(p, "Trip", ["[ ] Book the tram", "Pack the rain jacket"]);
  const side = p.getByRole("navigation", { name: "Notebooks" });
  const view = (name) => side.locator(".smart").getByRole("button", { name: new RegExp("^" + name) });

  // To-do
  log("To-do count in sidebar:", await view("To-do").innerText());
  await view("To-do").click();
  const items = await p.locator(".todo-list li").allInnerTexts();
  log("To-do items:", items);
  must(items.length === 5, "expected 5 to-dos");
  await p.screenshot({ path: OUT + "/views-todo.png" });
  await p.locator(".todo-list li", { hasText: "Oat milk" }).locator("input").check();
  await p.waitForTimeout(300);
  log("open count after ticking:", await p.locator(".view-count").innerText());
  must(/4 to do/.test(await p.locator(".view-count").innerText()), "tick did not count");
  await p.locator(".todo-page", { hasText: "Groceries" }).click();
  const ticked = await p.locator('.page-body ul[data-type="taskList"] > li', { hasText: "Oat milk" }).getAttribute("data-checked");
  log("ticked on the page too:", ticked);
  must(ticked === "true", "tick did not reach the page");

  // Favorites via the star
  await p.getByRole("button", { name: "Add to favorites" }).click();
  await view("Favorites").click();
  const favs = await p.locator(".view-list .view-title").allInnerTexts();
  log("favorites:", favs);
  must(favs.join() === "Groceries", "favorite missing");

  // All pages + filter
  await view("All pages").click();
  log("all pages:", await p.locator(".view-list .view-title").allInnerTexts());
  await p.getByRole("searchbox", { name: "Filter pages by title" }).fill("tri");
  log("filtered:", await p.locator(".view-list .view-title").allInnerTexts());
  await p.screenshot({ path: OUT + "/views-all.png" });
  await p.locator(".view-list .view-open").first().click();
  log("opened from All pages:", await p.locator(".page-title").inputValue());

  // Trash: delete, restore, delete forever
  await p.locator(".page-row", { hasText: "Trip" }).getByRole("button", { name: /More for/ }).click();
  await p.getByRole("menuitem", { name: "Delete" }).click();
  log("confirm text:", (await p.getByRole("dialog").innerText()).replace(/\s+/g, " "));
  await p.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await view("Trash").click();
  log("trash:", (await p.locator(".view-list li").first().innerText()).replace(/\s+/g, " "));
  await p.screenshot({ path: OUT + "/views-trash.png" });
  await p.getByRole("button", { name: "Restore" }).click();
  log("back in pages:", await p.locator(".page-row", { hasText: "Trip" }).count());
  must(await p.locator(".page-row", { hasText: "Trip" }).count() === 1, "restore failed");
  await p.locator(".page-row", { hasText: "Trip" }).getByRole("button", { name: /More for/ }).click();
  await p.getByRole("menuitem", { name: "Delete" }).click();
  await p.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await view("Trash").click();
  await p.getByRole("button", { name: /Delete Trip forever/ }).click();
  await p.getByRole("dialog").getByRole("button", { name: "Delete forever" }).click();
  log("trash after delete forever:", await p.locator(".view-empty").innerText());
  await view("To-do").click();
  log("to-dos now (Trip gone):", await p.locator(".todo-list li").count());
  must(await p.locator(".todo-list li").count() === 2, "purged page still has to-dos");

  // Not synced on a device-only setup
  await view("Not synced").click();
  log("not synced:", await p.locator(".view-empty").innerText());

  // Close the view returns to the page
  await p.getByRole("button", { name: "Close view" }).click();
  log("page back:", await p.locator(".page-title").isVisible());

  // Dark + phone
  const ph = await (await b.newContext({ ...devices["Pixel 7"], colorScheme: "dark" })).newPage();
  ph.on("pageerror", (e) => errs.push(e.message));
  await setup(ph);
  await ph.getByRole("button", { name: "Open notebooks" }).click();
  await ph.screenshot({ path: OUT + "/views-phone-side.png" });
  await ph.locator(".smart").getByRole("button", { name: /^All pages/ }).click();
  await ph.screenshot({ path: OUT + "/views-phone.png" });
  log("phone drawer closed:", (await ph.locator(".drawer").count()) === 0);
  await b.close();
  if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  console.log("errors: none");
})();
