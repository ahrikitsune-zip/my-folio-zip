const { chromium, devices } = require("playwright");
const OUT = process.env.OUT || require("os").tmpdir();
const log = (...a) => console.log("•", ...a);
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1360, height: 860 } });
  const p = await ctx.newPage();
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
  // An empty page must not scroll.
  const scrolls = () => p.locator(".page-scroll").evaluate((el) => el.scrollHeight - el.clientHeight);
  log("empty page extra scroll:", await scrolls());
  if (await scrolls() > 1) throw new Error("empty page scrolls");
  await p.keyboard.type("Weekly sync");
  await p.keyboard.press("Enter");
  const body = p.locator(".page-body");
  // markdown shortcuts
  await p.keyboard.type("# Agenda\n");
  await p.keyboard.type("- Hero options\nTest timeline\n\n");
  await p.keyboard.type("[ ] Send Maria the sitemap\nBook participants\n\n");
  await p.keyboard.type("## Notes\n");
  await p.keyboard.type("Maria prefers option B because search stays visible.");
  // Clicking below the text puts the cursor at the end.
  const box = await p.locator(".page").boundingBox();
  await p.mouse.click(box.x + 200, box.y + box.height - 40);
  await p.keyboard.type(" (end)");
  log("click below text lands at end:", (await body.locator("p").last().innerText()).endsWith("(end)"));
  log("h1:", await body.locator("h1").innerText(), "| bullets:", await body.locator("ul:not([data-type]) li").count(), "| tasks:", await body.locator('ul[data-type="taskList"] > li').count());
  // bold via toolbar on a word
  await body.locator("p", { hasText: "Maria prefers" }).dblclick({ position: { x: 5, y: 8 } });
  await p.getByRole("button", { name: "Bold (Ctrl+B)" }).click();
  log("bold applied:", await body.locator("strong").innerText().catch(() => "none"), "| bold button on:", await p.getByRole("button", { name: "Bold (Ctrl+B)" }).getAttribute("aria-pressed"));
  // text color
  await p.getByRole("button", { name: "Text color" }).click();
  await p.locator(".cp-f.hex input").fill("#C84A5A");
  await p.getByRole("button", { name: "Apply" }).click();
  log("colored text:", await body.locator('span[style*="color"]').first().getAttribute("style"));
  const bar = await p.locator('button[aria-label="Text color"] .tb-txt').evaluate((el) => getComputedStyle(el).borderBottomColor);
  log("A bar color:", bar);
  if (bar !== "rgb(200, 74, 90)") throw new Error("A button bar does not match the text color: " + bar);
  // highlight
  await body.locator("li", { hasText: "Hero options" }).locator("p").dblclick({ position: { x: 5, y: 8 } });
  await p.getByRole("button", { name: "Highlight" }).click();
  await p.locator(".cp-f.hex input").fill("#F7C8D3");
  await p.getByRole("button", { name: "Apply" }).click();
  log("highlight:", await body.locator("mark").first().getAttribute("data-color"));
  const hbar = await p.locator('button[aria-label="Highlight"] .swatch-bar').evaluate((el) => getComputedStyle(el).stroke);
  log("highlighter bar:", hbar);
  if (hbar !== "rgb(247, 200, 211)") throw new Error("highlighter bar does not match: " + hbar);
  await p.locator(".toolbar").screenshot({ path: (process.env.OUT || ".") + "/toolbar-swatch.png" });
  // tick a checklist item
  await body.locator('ul[data-type="taskList"] > li input').first().check();
  log("ticked:", await body.locator('ul[data-type="taskList"] > li').first().getAttribute("data-checked"));
  // toggle block at end
  await p.keyboard.press("Control+End"); await p.keyboard.press("Enter");
  await p.getByRole("button", { name: "Toggle block" }).click();
  await p.keyboard.type("Legal wording (draft)");
  await p.keyboard.press("Enter");
  await p.keyboard.type("Pricing banner text goes here.");
  log("toggle block:", await body.locator(".toggle").count(), "| summary:", await body.locator(".toggle summary").innerText(), "| open:", await body.locator(".toggle.is-open").count(), "| text inside toggle:", (await body.locator('.toggle [data-type="detailsContent"]').innerText()).trim());
  await p.screenshot({ path: OUT + "/editor-1.png" });
  // fold the Agenda heading
  await body.locator("h1").hover();
  await body.locator("h1 .fold-caret").click();
  await p.waitForTimeout(200);
  log("folded chip:", await body.locator(".fold-count").first().innerText(), "| hidden blocks:", await body.locator(".fold-hidden").count());
  await p.screenshot({ path: OUT + "/editor-folded.png" });
  // collapse all / expand all
  await p.getByRole("button", { name: "Text style (heading or normal text)" }).click();
  await p.getByRole("menuitem", { name: "Collapse all sections" }).click();
  log("after collapse all, folded headings:", await body.locator(".is-folded").count());
  await p.getByRole("button", { name: "Text style (heading or normal text)" }).click();
  await p.getByRole("menuitem", { name: "Expand all sections" }).click();
  log("after expand all, folded headings:", await body.locator(".is-folded").count());
  await body.locator("h1 .fold-caret").click();
  // reload keeps everything
  await p.waitForTimeout(900);
  await p.reload(); await p.locator(".page-body h1").waitFor();
  log("after reload: folded", await body.locator(".is-folded").count(), "| ticked", await body.locator('li[data-checked="true"]').count(), "| bold", await body.locator("strong").count(), "| color", await body.locator('span[style*="color"]').count(), "| toggle", await body.locator(".toggle").count());
  // page width
  await p.getByRole("button", { name: "Settings" }).click();
  for (const w of ["Comfortable", "Wide", "Full"]) {
    await p.getByRole("radio", { name: w }).click();
    log(w, "->", await p.locator("article.page").evaluate((e) => Math.round(e.getBoundingClientRect().width) + "px, left " + Math.round(e.getBoundingClientRect().left)));
  }
  await p.getByRole("radio", { name: "Wide" }).click();
  await p.getByRole("button", { name: "Close settings" }).click();
  // narrow window: overflow menu
  await p.setViewportSize({ width: 900, height: 800 });
  await p.waitForTimeout(300);
  log("buttons shown at 900px:", await p.locator(".toolbar > .tb-item").count(), "| has More:", await p.getByRole("button", { name: "More formatting" }).count());
  await p.getByRole("button", { name: "More formatting" }).click();
  log("in More menu:", (await p.getByRole("menuitem").allInnerTexts()).join(", "));
  await p.keyboard.press("Escape");
  await p.screenshot({ path: OUT + "/editor-overflow.png" });
  // phone
  const ph = await b.newContext({ ...devices["Galaxy S9+"] });
  const q = await ph.newPage();
  await q.goto("http://localhost:4173/");
  await q.getByRole("button", { name: "Use on this device only for now" }).click();
  await q.getByRole("textbox", { name: "Passphrase" }).fill("blue kettle sings");
  await q.getByLabel("Type it again").fill("blue kettle sings");
  await q.getByRole("button", { name: "Create" }).click();
  await q.getByLabel("I saved it somewhere safe").check({ timeout: 20000 });
  await q.getByRole("button", { name: "Open My Folio" }).click();
  await q.locator(".page-body").waitFor();
  const tb = await q.locator(".toolbar").boundingBox(), vp = q.viewportSize();
  log("phone toolbar at bottom:", Math.round(tb.y + tb.height) >= vp.height - 4, "| buttons:", await q.locator(".toolbar > .tb-item").count());
  await q.screenshot({ path: OUT + "/editor-phone.png" });
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})().catch((e) => { console.error("FAILED", e.message); process.exit(1); });
