// End-to-end check of My Folio phase 1 against a fake Google (sign-in + Drive API in memory).
const { chromium } = require("playwright");
const OUT = process.env.OUT || require("os").tmpdir();
const APP = "http://localhost:4173/";

// ---------- fake Google Drive ----------
const files = new Map(); let n = 0; let clock = Date.parse("2026-11-19T12:00:00Z");
const tick = () => new Date((clock += 1000)).toISOString();
function listQ(q) {
  const out = [];
  for (const [id, f] of files) {
    if (q.includes("name='My Folio'") && !(f.name === "My Folio" && f.folder)) continue;
    const m = q.match(/'([^']+)' in parents/);
    if (m && m[1] !== "root" && f.parent !== m[1]) continue;
    if (q.includes("name='vault.json'") && f.name !== "vault.json") continue;
    if (q.includes("name != 'vault.json'") && (f.name === "vault.json" || f.folder)) continue;
    const t = q.match(/modifiedTime > '([^']+)'/);
    if (t && !(f.modifiedTime > t[1])) continue;
    out.push({ id, name: f.name, modifiedTime: f.modifiedTime });
  }
  return out.sort((a, b) => a.modifiedTime.localeCompare(b.modifiedTime));
}
async function fakeGoogle(ctx) {
  await ctx.addInitScript(() => {
    window.google = { accounts: { oauth2: { initTokenClient: (cfg) => ({ requestAccessToken: () => setTimeout(() => cfg.callback({ access_token: "tok", expires_in: 3600 })) }) } } };
    localStorage.setItem("folio.clientId", "test-client.apps.googleusercontent.com");
  });
  await ctx.route(/googleapis\.com/, async (route) => {
    const req = route.request(); const u = new URL(req.url()); const method = req.method();
    const json = (o) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(o) });
    if (u.pathname === "/oauth2/v3/userinfo") return json({ email: "me@example.com" });
    if (u.pathname === "/drive/v3/files" && method === "GET") return json({ files: listQ(u.searchParams.get("q") || "") });
    if (u.pathname === "/drive/v3/files" && method === "POST") {
      const meta = JSON.parse(req.postData()); const id = "d" + (++n);
      files.set(id, { name: meta.name, folder: true, parent: "root", modifiedTime: tick(), body: "" }); return json({ id });
    }
    let m = u.pathname.match(/^\/drive\/v3\/files\/([^/]+)$/);
    if (m && u.searchParams.get("alt") === "media") return route.fulfill({ status: 200, contentType: "application/json", body: files.get(m[1]).body });
    if (u.pathname === "/upload/drive/v3/files" && method === "POST") {
      const raw = req.postData(); const parts = raw.split(/--folio[a-z0-9]+/).filter((p) => p.includes("\r\n\r\n"));
      const meta = JSON.parse(parts[0].split("\r\n\r\n")[1].trim()); const body = parts[1].split("\r\n\r\n").slice(1).join("\r\n\r\n").replace(/\r\n$/, "");
      const id = "d" + (++n); const f = { name: meta.name, parent: meta.parents[0], modifiedTime: tick(), body };
      files.set(id, f); return json({ id, name: f.name, modifiedTime: f.modifiedTime });
    }
    m = u.pathname.match(/^\/upload\/drive\/v3\/files\/([^/]+)$/);
    if (m && method === "PATCH") { const f = files.get(m[1]); f.body = req.postData(); f.modifiedTime = tick(); return json({ id: m[1], name: f.name, modifiedTime: f.modifiedTime }); }
    return route.fulfill({ status: 404, body: "not faked: " + method + " " + u.pathname });
  });
}

const freshPage = (p) => p.waitForFunction(() => document.activeElement?.classList.contains("page-title") && document.activeElement.value === "", null, { timeout: 10000 });
const log = (...a) => console.log("•", ...a);
const shot = (p, name) => p.screenshot({ path: `${OUT}/${name}.png` });

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const watch = (p, tag) => { p.on("pageerror", (e) => errors.push(`${tag}: ${e.message}`)); p.on("console", (m) => { if (m.type() === "error") errors.push(`${tag} console: ${m.text()}`); }); };

  // ===== 1. Laptop: local-only setup, organize, persist, lock =====
  const laptop = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await fakeGoogle(laptop);
  let p = await laptop.newPage(); watch(p, "laptop");
  await p.goto(APP);
  await p.getByRole("heading", { name: "Welcome to My Folio" }).waitFor();
  await shot(p, "01-welcome");
  await p.getByRole("button", { name: "Use on this device only for now" }).click();
  await p.getByLabel("Passphrase", { exact: true }).fill("short");
  log("too-short hint shown:", await p.getByText("At least 8 characters").isVisible());
  await p.getByLabel("Passphrase", { exact: true }).fill("blue kettle sings");
  await p.getByLabel("Type it again").fill("blue kettle sings");
  await p.getByRole("button", { name: "Create" }).click();
  await p.getByRole("heading", { name: "Save your recovery code" }).waitFor({ timeout: 20000 });
  const recovery = await p.getByLabel("Recovery code").innerText();
  log("recovery code format ok:", /^([A-Z2-9]{4}-){5}[A-Z2-9]{4}$/.test(recovery));
  await shot(p, "02-recovery");
  await p.getByLabel("I saved it somewhere safe").check();
  await p.getByRole("button", { name: "Open My Folio" }).click();
  await p.locator(".page-title").waitFor();
  log("opened on welcome page:", await p.locator(".page-title").inputValue());

  // new notebook + section + pages
  await p.getByRole("button", { name: "New notebook" }).first().click();
  await p.getByLabel("Name").fill("Work");
  await p.getByRole("button", { name: "Create" }).click();
  await p.locator(".page-title").waitFor();
  await p.getByRole("tab", { name: "Notes" }).click({ button: "right" });
  await p.getByRole("menuitem", { name: "Rename or change color…" }).click();
  await p.getByLabel("Name").fill("Kickoff");
  await p.getByRole("button", { name: "Save", exact: true }).click();
  await p.getByRole("button", { name: "New section" }).click();
  await p.getByLabel("Name").fill("Meetings");
  await p.getByRole("button", { name: "Create" }).click();
  await freshPage(p); await p.locator(".page-title").fill("Weekly sync — Nov 18");
  await p.locator(".page-body").fill("Agenda\n- Homepage hero options\n- Timeline for usability tests");
  await p.getByRole("button", { name: "Add page" }).click();
  await freshPage(p); await p.locator(".page-title").fill("Stakeholder intro");
  await p.locator(".page-title").press("Enter");
  await p.keyboard.type("Who owns what.");
  // sub-page + pin
  await p.locator(".page-row", { hasText: "Weekly sync — Nov 18" }).click({ button: "right" });
  await p.getByRole("menuitem", { name: "Add sub-page", exact: true }).click();
  await freshPage(p); await p.locator(".page-title").fill("Action items");
  await p.locator(".page-row", { hasText: "Weekly sync — Nov 18" }).click({ button: "right" });
  await p.getByRole("menuitem", { name: "Pin" }).click();
  // nested notebook
  await p.locator(".side .row-item", { hasText: "Work" }).click({ button: "right" });
  await p.getByRole("menuitem", { name: "New notebook inside" }).click();
  await p.getByLabel("Name").fill("Clients");
  await p.getByRole("button", { name: "Create" }).click();
  await freshPage(p); await p.locator(".page-title").fill("Acme notes");
  await p.locator(".page-row", { hasText: "Acme notes" }).waitFor();
  await p.locator(".page-row", { hasText: "Weekly sync" }).count();
  await p.getByRole("button", { name: "Weekly sync — Nov 18" }).first().click(); // from Pinned/Recent
  await p.waitForTimeout(600);
  await shot(p, "03-shell");
  log("tree:", (await p.locator(".side [role=tree] .row-item").allInnerTexts()).map((s) => s.trim()).join(" | "));
  log("tabs:", (await p.getByRole("tab").allInnerTexts()).join(" | "));
  log("pages:", (await p.locator(".pages .page-row").allInnerTexts()).map((s) => s.trim()).join(" | "));
  log("pinned+recent:", (await p.locator(".side section").first().innerText()).replace(/\n/g, " | "));

  // delete + undo
  await p.locator(".page-row", { hasText: "Stakeholder intro" }).click({ button: "right" });
  await p.getByRole("menuitem", { name: "Delete" }).click();
  log("asks before deleting:", await p.getByRole("dialog", { name: /Delete “Stakeholder intro”/ }).isVisible());
  await p.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  log("deleted gone:", (await p.locator(".page-row", { hasText: "Stakeholder intro" }).count()) === 0);
  await p.getByRole("button", { name: "Undo", exact: true }).click();
  log("undo restored:", (await p.locator(".page-row", { hasText: "Stakeholder intro" }).count()) === 1);

  // reload: remembered key → opens straight on last page
  await p.getByRole("button", { name: "Weekly sync — Nov 18" }).first().click();
  await p.waitForTimeout(700);
  await p.reload();
  await p.locator(".page-title").waitFor();
  log("after reload opened on:", await p.locator(".page-title").inputValue(), "| text kept:", (await p.locator(".page-body").innerText()).includes("Homepage hero"));

  // panels: hide left, unpin right + peek
  await p.getByRole("button", { name: "Hide panel" }).first().click();
  await p.locator(".pages").getByRole("button", { name: /Unpin panel/ }).click();
  await p.locator(".strip-right").hover();
  await p.waitForTimeout(200);
  await shot(p, "04-panels-hidden-and-peek");
  log("peek panel showing:", await p.locator(".peek-right").isVisible());
  await p.mouse.move(600, 400);
  await p.keyboard.press("Control+Backslash");
  log("Ctrl+\\ brought sidebar back:", await p.locator("nav.side").isVisible());
  await p.locator(".strip-right").getByRole("button").click();

  // dark mode
  await p.getByRole("button", { name: "Settings" }).click();
  await p.getByRole("radio", { name: "Dark" }).click();
  await p.getByRole("button", { name: "Close settings" }).click();
  await shot(p, "05-dark");
  log("dark: app dark, page white:", await p.evaluate(() => [document.documentElement.dataset.theme, getComputedStyle(document.querySelector(".page-wrap")).backgroundColor]));

  // lock + unlock
  await p.getByRole("button", { name: "Settings" }).click();
  await p.getByRole("button", { name: "Lock now" }).click();
  await p.getByRole("heading", { name: "My Folio is locked" }).waitFor();
  await p.getByRole("textbox", { name: "Passphrase" }).fill("wrong one!");
  await p.getByRole("button", { name: "Unlock" }).click();
  await p.getByText("That passphrase doesn't match.").waitFor({ timeout: 20000 });
  log("wrong passphrase refused: yes");
  await p.getByRole("button", { name: "Forgot it? Use the recovery code" }).click();
  await p.getByRole("textbox", { name: "Recovery code" }).fill(recovery.toLowerCase().replace(/-/g, " "));
  await p.getByRole("button", { name: "Unlock" }).click();
  await p.locator(".page-title").waitFor({ timeout: 20000 });
  log("recovery code unlocks (case/spacing ignored): yes");
  const stored = await p.evaluate(async () => {
    const db = await new Promise((r) => { const q = indexedDB.open("folio"); q.onsuccess = () => r(q.result); });
    const all = await new Promise((r) => { const q = db.transaction("recs").objectStore("recs").getAll(); q.onsuccess = () => r(q.result); });
    return JSON.stringify(all).includes("Homepage hero");
  });
  log("notes readable in raw device storage (should be false):", stored);

  // ===== 2. Laptop connects Google Drive, then a phone joins =====
  await p.getByRole("button", { name: "Settings" }).click();
  await p.getByRole("button", { name: "Connect Google Drive" }).click();
  await p.waitForTimeout(2500);
  await p.getByRole("button", { name: "Close settings" }).click();
  log("laptop sync chip:", await p.locator(".sync").innerText(), "| files in fake Drive:", files.size);
  log("anything readable in Drive (should be false):", [...files.values()].some((f) => f.body.includes("Homepage") || f.body.includes("Weekly")));

  const phone = await browser.newContext({ ...require("playwright").devices["Galaxy S9+"] });
  await fakeGoogle(phone);
  const q = await phone.newPage(); watch(q, "phone");
  await q.goto(APP);
  await q.getByRole("button", { name: "Sign in with Google" }).click();
  await q.getByRole("heading", { name: "Your notes are in Drive" }).waitFor();
  await shot(q, "06-phone-unlock");
  await q.getByRole("textbox", { name: "Passphrase" }).fill("blue kettle sings");
  await q.getByRole("button", { name: "Unlock" }).click();
  await q.locator(".page-title").waitFor({ timeout: 20000 });
  await q.waitForFunction(() => document.querySelector(".page-title")?.value === "Weekly sync — Nov 18", null, { timeout: 15000 }).catch(() => {});
  log("phone opened on laptop's last page:", await q.locator(".page-title").inputValue());
  await shot(q, "07-phone-page");
  await q.getByRole("button", { name: "Open notebooks" }).click();
  await q.waitForTimeout(300);
  await shot(q, "08-phone-drawer");
  await q.getByRole("button", { name: "Close" }).click();

  // edit on phone → appears on laptop
  await q.locator(".page-body").click();
  await q.keyboard.press("Control+End");
  await q.keyboard.press("Enter");
  await q.keyboard.type("Added from my phone");
  await q.locator(".page-title").click();
  await q.waitForTimeout(2500);
  await p.evaluate(() => window.dispatchEvent(new Event("focus")));
  await p.waitForFunction(() => document.querySelector(".page-body")?.innerText.includes("Added from my phone"), null, { timeout: 15000 }).catch(() => {});
  log("laptop received phone edit:", (await p.locator(".page-body").innerText()).includes("Added from my phone"));

  // last opened is shared: phone opens another page, laptop reload follows
  await q.getByRole("button", { name: "Open pages" }).click();
  await q.locator(".drawer .page-row", { hasText: "Stakeholder intro" }).getByRole("button").first().click();
  await q.waitForTimeout(2500);
  await p.reload();
  await p.locator(".page-title").waitFor();
  await p.waitForFunction(() => document.querySelector(".page-title")?.value === "Stakeholder intro", null, { timeout: 15000 }).catch(() => {});
  log("laptop reopened on phone's last page:", await p.locator(".page-title").inputValue());

  // A picture pasted on the laptop shows on the phone (encrypted in Drive)
  await p.locator(".page-body p").last().click();
  await p.keyboard.press("End"); await p.keyboard.press("Enter");
  await p.evaluate(() => {
    const c = document.createElement("canvas"); c.width = 400; c.height = 300;
    const x = c.getContext("2d"); x.fillStyle = "#99BFD5"; x.fillRect(0, 0, 400, 300);
    const b64 = c.toDataURL("image/png").split(",")[1];
    const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    const dt = new DataTransfer(); dt.items.add(new File([u], "pic.png", { type: "image/png" }));
    document.querySelector(".page-body").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await p.locator(".page-body .fimg img").waitFor();
  const picPage = await p.locator(".page-title").inputValue();
  await p.locator(".page-title").click();
  await p.waitForTimeout(2500);
  await q.evaluate(() => window.dispatchEvent(new Event("focus")));
  await q.waitForTimeout(2500);
  await q.getByRole("button", { name: "Open pages" }).click();
  await q.locator(".drawer .page-row", { hasText: picPage }).getByRole("button").first().click();
  await q.locator(".page-body .fimg img").waitFor({ timeout: 15000 }).catch(() => {});
  const phonePic = await q.locator(".page-body .fimg img").evaluate(async (img) => { await img.decode(); return img.naturalWidth; }).catch(() => 0);
  log("picture reached the phone:", phonePic === 400, "| picture readable in Drive (should be false):", [...files.values()].some((f) => f.body.includes("iVBORw0KGgo")));
  if (phonePic !== 400) throw new Error("picture did not sync");

  // Not synced view after a sync; then delete forever on the laptop removes it on the phone too
  await p.locator(".smart").getByRole("button", { name: /^Not synced/ }).click();
  log("laptop Not synced:", await p.locator(".view-count").innerText());
  await p.getByRole("button", { name: "Close view" }).click();
  await p.locator(".page-row", { hasText: "Stakeholder intro" }).getByRole("button", { name: /More for/ }).click();
  await p.getByRole("menuitem", { name: "Delete" }).click();
  await p.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await p.locator(".smart").getByRole("button", { name: /^Trash/ }).click();
  await p.getByRole("button", { name: /Delete Stakeholder intro forever/ }).click();
  await p.getByRole("dialog").getByRole("button", { name: "Delete forever" }).click();
  await p.waitForTimeout(2500);
  const inDrive = [...files.values()].some((f) => f.body.includes("Stakeholder"));
  await q.evaluate(() => window.dispatchEvent(new Event("focus")));
  await q.waitForTimeout(2500);
  await q.getByRole("button", { name: "Open notebooks" }).click();
  await q.locator(".smart").getByRole("button", { name: /^Trash/ }).click();
  const phoneTrash = await q.locator(".view-empty").innerText().catch(() => "has items");
  await q.locator(".smart").getByRole("button", { name: /^All pages/ }).click().catch(async () => { await q.getByRole("button", { name: "Open notebooks" }).click(); await q.locator(".smart").getByRole("button", { name: /^All pages/ }).click(); });
  const phonePages = await q.locator(".view-list .view-title").allInnerTexts();
  log("deleted forever, gone on phone:", !phonePages.includes("Stakeholder intro"), "| phone Trash:", phoneTrash, "| readable in Drive (should be false):", inDrive);
  if (phonePages.includes("Stakeholder intro")) throw new Error("purge did not reach the phone");

  console.log("\nERRORS:", errors.length ? errors : "none");
  await browser.close();
})().catch(async (e) => { console.error("FAILED:", e.message); try { for (const c of require("playwright").chromium._browsers ?? []) {} } catch {} process.exit(1); });
