// Extras: turn them on in Settings; Tasks (quick add, tick), Calendar, Pomodoro (finishes while closed), Scratchpad (syncs, turn into a page),
// World clock (add, remove after asking), Summary; on a phone they're in the menu.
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
};
(async () => {
  const b = await chromium.launch();
  const errs = [];
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })).newPage();
  await p.clock.install({ time: Date.now() });
  p.on("pageerror", (e) => errs.push(e.message));
  await setup(p);

  // Nothing until turned on
  must(await p.getByRole("navigation", { name: "Extras" }).count() === 0, "extras strip shows before any are on");
  await p.getByRole("button", { name: "Settings" }).click();
  const st = p.getByRole("dialog", { name: "Settings" });
  for (const n of ["Tasks", "Calendar", "Pomodoro", "Scratchpad", "World clock", "Summary"]) await st.getByRole("checkbox", { name: new RegExp("^" + n) }).check();
  await st.getByRole("button", { name: "Close settings" }).click();
  const strip = p.getByRole("navigation", { name: "Extras" });
  log("strip buttons:", await strip.getByRole("button").count());
  must(await strip.getByRole("button").count() === 6, "strip should have 6 buttons");

  // Tasks: quick add, then tick
  await strip.getByRole("button", { name: "Tasks" }).click();
  const panel = (n) => p.getByRole("complementary", { name: n });
  await panel("Tasks").getByRole("textbox", { name: "Add a task" }).fill("Call the plumber");
  await p.keyboard.press("Enter");
  await panel("Tasks").getByText("Call the plumber").waitFor();
  await p.getByText(/Added to "Tasks"/).waitFor();
  await panel("Tasks").getByRole("textbox", { name: "Add a task" }).fill("Buy stamps");
  await p.keyboard.press("Enter");
  await panel("Tasks").getByText("Buy stamps").waitFor();
  log("tasks panel:", (await panel("Tasks").locator(".ex-list").innerText()).replace(/\s+/g, " "));
  must((await p.locator(".page-row", { hasText: "Tasks" }).count()) === 1, "Tasks page not made once");
  await panel("Tasks").getByRole("checkbox", { name: "Call the plumber" }).check();
  await p.waitForTimeout(600);
  await p.screenshot({ path: OUT + "/extras-tasks.png" });

  // Calendar: today selected; the Tasks page shows as made today
  await strip.getByRole("button", { name: "Calendar" }).click();
  must(!(await panel("Tasks").isVisible()), "two panels open at once");
  log("calendar:", await panel("Calendar").locator(".cal-head b").innerText(), "|", (await panel("Calendar").locator(".ex-list.ex-pages").innerText()).replace(/\s+/g, " "));
  await p.screenshot({ path: OUT + "/extras-calendar.png" });

  // Pomodoro: start, close the panel, 25 minutes pass → done, counted
  await strip.getByRole("button", { name: "Pomodoro" }).click();
  await panel("Pomodoro").getByRole("button", { name: "Start" }).click();
  await p.clock.fastForward(60000);
  log("after a minute:", await panel("Pomodoro").getByRole("timer").innerText());
  await p.screenshot({ path: OUT + "/extras-pomodoro.png" });
  await panel("Pomodoro").getByRole("button", { name: "Close Pomodoro" }).click();
  log("badge:", await strip.locator(".ex-badge").innerText());
  await p.clock.fastForward(24 * 60000 + 2000);
  await p.getByText(/Focus done/).waitFor();
  await strip.getByRole("button", { name: "Pomodoro" }).click();
  const pomoText = await panel("Pomodoro").innerText();
  must(/Today: 1 pomodoro/.test(pomoText), "pomodoro not counted");
  log("pomodoro done, now on break:", await panel("Pomodoro").getByRole("radio", { name: "Break" }).getAttribute("aria-checked"));

  // Scratchpad: type, saved (shared), turn into a page
  await strip.getByRole("button", { name: "Scratchpad" }).click();
  await panel("Scratchpad").getByRole("textbox", { name: "Scratchpad" }).fill("Gift ideas\nA good pen\nTea sampler");
  await p.clock.fastForward(800);
  await panel("Scratchpad").getByRole("button", { name: "Turn into a page" }).click();
  await p.getByText("Scratchpad moved into a new page").waitFor();
  log("new page:", await p.locator(".page-title").inputValue(), "|", (await p.locator(".page-body").innerText()).replace(/\s+/g, " "));
  must(await p.locator(".page-title").inputValue() === "Gift ideas", "scratchpad page title");
  must(await panel("Scratchpad").getByRole("textbox").inputValue() === "", "scratchpad not cleared after moving");

  // World clock: add Tokyo, then remove (asks first)
  await strip.getByRole("button", { name: "World clock" }).click();
  await panel("World clock").getByRole("textbox", { name: "Add a place" }).fill("tokyo");
  await panel("World clock").getByRole("option", { name: /Tokyo/ }).click();
  await panel("World clock").getByText(/Tokyo ·/).waitFor();
  log("clocks:", (await panel("World clock").locator(".clock-list").innerText()).replace(/\s+/g, " "));
  await p.screenshot({ path: OUT + "/extras-clock.png" });
  await panel("World clock").getByRole("button", { name: "Remove Tokyo" }).click();
  await p.getByRole("dialog").getByRole("button", { name: "Remove" }).click();
  must(await panel("World clock").getByText(/Tokyo ·/).count() === 0, "clock not removed");

  // Summary
  await strip.getByRole("button", { name: "Summary" }).click();
  const sum = (await panel("Summary").innerText()).replace(/\s+/g, " ");
  log("summary:", sum.slice(0, 260));
  must(/Tasks/.test(sum) && /Gift ideas/.test(sum) && /New page/.test(sum), "summary misses today's pages");
  must(/1 pomodoro today/.test(sum), "summary misses pomodoros");
  await p.screenshot({ path: OUT + "/extras-summary.png" });
  await p.keyboard.press("Escape");
  must(!(await panel("Summary").isVisible()), "Esc didn't close the panel");

  // Phone: extras are in the menu; the panel is a full sheet
  const ph = await (await b.newContext({ ...devices["Pixel 7"] })).newPage();
  ph.on("pageerror", (e) => errs.push(e.message));
  await setup(ph);
  await ph.getByRole("button", { name: "Open notebooks" }).click();
  await ph.getByRole("button", { name: "Settings" }).click();
  await ph.getByRole("dialog", { name: "Settings" }).getByRole("checkbox", { name: /^Summary/ }).check();
  await ph.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Close settings" }).click();
  await ph.getByRole("button", { name: "Open notebooks" }).click();
  await ph.getByRole("region", { name: "Extras" }).getByRole("button", { name: "Summary" }).click();
  const sheet = ph.getByRole("complementary", { name: "Summary" });
  await sheet.waitFor();
  const sb = await sheet.boundingBox();
  log("phone sheet:", Math.round(sb.x), Math.round(sb.width));
  must(sb.x === 0 && sb.width >= 400, "phone panel isn't full width");
  await ph.screenshot({ path: OUT + "/extras-phone.png" });

  must(errs.length === 0, "page errors: " + errs.join("; "));
  log("OK");
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
