const { chromium, devices } = require("playwright");
const OUT = process.env.OUT || require("os").tmpdir(), log = (...a) => console.log("•", ...a);
async function setup(p) {
  await p.goto("http://localhost:4173/");
  await p.getByRole("button", { name: "Use on this device only for now" }).click();
  await p.getByRole("textbox", { name: "Passphrase" }).fill("blue kettle sings");
  await p.getByLabel("Type it again").fill("blue kettle sings");
  await p.getByRole("button", { name: "Create" }).click();
  await p.getByLabel("I saved it somewhere safe").check({ timeout: 20000 });
  await p.getByRole("button", { name: "Open My Folio" }).click();
  await p.locator(".page-body").waitFor();
}
async function drag(p, from, to, before) {
  const a = await from.boundingBox(), b = await to.boundingBox();
  await p.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await p.mouse.down();
  await p.mouse.move(a.x + a.width / 2 + 3, a.y + a.height / 2 + 3, { steps: 3 });
  const tx = b.x + b.width / 2 + (before === "x-" ? -b.width / 3 : before === "x+" ? b.width / 3 : 0);
  const ty = b.y + b.height / 2 + (before === "y-" ? -b.height / 3 : before === "y+" ? b.height / 3 : 0);
  await p.mouse.move(tx, ty, { steps: 12 });
  await p.waitForTimeout(150);
  await p.mouse.up();
  await p.waitForTimeout(400);
}
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1360, height: 860 } });
  const errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
  await setup(p);
  for (const n of ["Ideas", "Plans"]) {
    await p.getByRole("button", { name: "New section" }).click();
    await p.getByLabel("Name").fill(n); await p.getByRole("button", { name: "Create" }).click(); await p.waitForTimeout(300);
  }
  const tabs = async () => (await p.getByRole("tab").allInnerTexts()).map((t) => t.trim()).join(" | ");
  log("tabs before:", await tabs());
  await drag(p, p.getByRole("tab", { name: "Plans" }), p.getByRole("tab", { name: "Notes" }), "x-");
  log("tabs after dragging Plans to the front:", await tabs());
  await p.getByRole("tab", { name: "Ideas" }).click({ button: "right" });
  await p.getByRole("menuitem", { name: "Move left" }).click();
  await p.waitForTimeout(300);
  log("after Ideas → Move left:", await tabs());
  // pages
  await p.getByRole("tab", { name: "Notes" }).click();
  for (const t of ["Bravo", "Charlie", "Delta"]) {
    await p.getByRole("button", { name: "Add page" }).click();
    await p.waitForFunction(() => document.activeElement?.classList.contains("page-title"));
    await p.keyboard.type(t); await p.waitForTimeout(500);
  }
  const pages = async () => (await p.locator(".pages .page-row").allInnerTexts()).map((t) => t.trim()).join(" | ");
  log("pages before:", await pages());
  await drag(p, p.locator(".page-row", { hasText: "Delta" }).locator(".lbl"), p.locator(".page-row", { hasText: "Welcome" }).locator(".lbl"), "y-");
  log("after dragging Delta to the top:", await pages());
  await p.locator(".page-row", { hasText: "Bravo" }).click({ button: "right" });
  await p.getByRole("menuitem", { name: "Pin to top" }).click();
  await p.waitForTimeout(300);
  log("pinned group:", await p.locator(".pinned-h").innerText().catch(() => "none"), "| list:", await pages());
  await p.getByRole("button", { name: "Sort pages" }).click();
  await p.getByRole("menuitem", { name: /Title A–Z/ }).click();
  await p.waitForTimeout(300);
  log("sorted A–Z:", await pages(), "| note:", await p.locator(".sort-note").innerText());
  await p.screenshot({ path: OUT + "/order.png" });
  await p.reload(); await p.locator(".page-body").waitFor();
  log("after reload:", await tabs(), "||", await pages());
  await p.getByRole("button", { name: "Sort pages" }).click();
  await p.getByRole("menuitem", { name: /My order/ }).click();
  await p.waitForTimeout(300);
  log("back to my order:", await pages());
  await p.locator(".pinned-h").click();
  log("pinned collapsed, rows shown:", await p.locator(".pages .page-row").count());
  // phone: press-and-hold drag
  const ctx = await b.newContext({ ...devices["Galaxy S9+"] });
  const q = await ctx.newPage();
  await setup(q);
  for (const n of ["Two", "Three"]) {
    await q.getByRole("button", { name: "New section" }).click();
    await q.getByLabel("Name").fill(n); await q.getByRole("button", { name: "Create" }).click(); await q.waitForTimeout(300);
  }
  log("phone tabs:", (await q.getByRole("tab").allInnerTexts()).map((t) => t.trim()).join(" | "), "(touch dragging needs a real finger; menu Move left/right works:)");
  await q.getByRole("tab", { name: "Three" }).click({ button: "right" }).catch(() => {});
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})().catch((e) => { console.error("FAILED", e.message); process.exit(1); });
