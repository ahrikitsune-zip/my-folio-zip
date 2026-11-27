// Picture cleanup: pictures in deleted pages become "unused" after two days; Settings removes them (after asking);
// pictures still in a page are never touched.
const { chromium } = require("playwright");
const OUT = process.env.OUT || require("os").tmpdir();
const log = (...a) => console.log("•", ...a);
const must = (ok, msg) => { if (!ok) throw new Error(msg); };
(async () => {
  const b = await chromium.launch();
  const errs = [];
  const ctx = await b.newContext({ viewport: { width: 1300, height: 900 } });
  const p = await ctx.newPage();
  await p.clock.install({ time: Date.now() });
  p.on("pageerror", (e) => errs.push(e.message));
  await p.goto("http://localhost:4173/");
  await p.getByRole("button", { name: "Use on this device only for now" }).click();
  await p.getByRole("textbox", { name: "Passphrase" }).fill("blue kettle sings");
  await p.getByLabel("Type it again").fill("blue kettle sings");
  await p.getByRole("button", { name: "Create" }).click();
  await p.getByLabel("I saved it somewhere safe").check({ timeout: 20000 });
  await p.getByRole("button", { name: "Open My Folio" }).click();

  const pastePic = async (color) => {
    await p.evaluate(async (color) => {
      const c = document.createElement("canvas"); c.width = 300; c.height = 200;
      const g = c.getContext("2d"); g.fillStyle = color; g.fillRect(0, 0, 300, 200); g.fillStyle = "#fff"; g.fillRect(40, 40, 120, 60);
      const blob = await new Promise((r) => c.toBlob(r, "image/png"));
      const dt = new DataTransfer(); dt.items.add(new File([blob], "pic.png", { type: "image/png" }));
      document.querySelector(".page-body").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
    }, color);
  };
  const newPage = async (name) => {
    await p.getByRole("button", { name: "New page", exact: true }).click();
    await p.waitForFunction(() => document.activeElement?.classList.contains("page-title"));
    await p.keyboard.type(name); await p.keyboard.press("Enter");
  };

  await newPage("Keeps its picture");
  await pastePic("#3A7BD5");
  await p.locator(".page-body .fimg img").first().waitFor();
  await newPage("Goes away");
  await pastePic("#D5523A");
  await p.locator(".page-body .fimg img").first().waitFor();
  await p.waitForTimeout(800);

  // Delete the second page for good (Trash → Delete forever)
  await p.locator(".page-row", { hasText: "Goes away" }).getByRole("button", { name: /More for/ }).click();
  await p.getByRole("menuitem", { name: "Delete" }).click();
  await p.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await p.getByRole("button", { name: "Trash", exact: false }).first().click();
  await p.getByRole("button", { name: /Delete Goes away forever/ }).click();
  await p.getByRole("dialog").getByRole("button", { name: "Delete forever" }).click();
  await p.getByRole("button", { name: "Close view" }).click();

  const openSettings = async () => { await p.getByRole("button", { name: "Settings" }).click(); return p.getByRole("dialog", { name: "Settings" }); };
  let st = await openSettings();
  const now = (await st.innerText()).match(/No unused pictures|unused pictures?/)?.[0];
  log("right away:", now);
  must(now === "No unused pictures", "a just-removed picture was offered for cleanup straight away");
  await st.getByRole("button", { name: "Close settings" }).click();

  // Three days later
  await p.clock.setSystemTime(Date.now() + 3 * 86400000);
  st = await openSettings();
  const line = await st.locator("p", { hasText: "unused picture" }).innerText();
  log("three days later:", line);
  must(/^1 unused picture/.test(line), "expected exactly one unused picture");
  await st.getByRole("button", { name: "Remove…" }).click();
  const confirm = p.getByRole("dialog").filter({ hasText: "Remove 1 unused picture?" });
  log("asks first:", (await confirm.innerText()).replace(/\s+/g, " ").slice(0, 120));
  await confirm.getByRole("button", { name: "Remove", exact: true }).click();
  await p.getByText("Unused pictures removed").waitFor();
  must(await st.getByText(/No unused pictures/).isVisible(), "still listed after removing");
  await st.getByRole("button", { name: "Close settings" }).click();

  // The picture still in a page is untouched
  await p.locator(".page-row", { hasText: "Keeps its picture" }).click();
  const ok = await p.locator(".page-body .fimg img").first().evaluate((img) => img.complete && img.naturalWidth > 0);
  log("kept picture still shows:", ok);
  must(ok, "a picture in use was removed");

  must(errs.length === 0, "page errors: " + errs.join("; "));
  log("OK");
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
