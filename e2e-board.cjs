// Sticky boards: create, write notes, colors, resize, pin, drag, search/filter, To-do, Trash, turn into a page, phone.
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
const newBoard = async (p, name) => {
  if (await p.getByRole("button", { name: "Open pages" }).isVisible()) await p.getByRole("button", { name: "Open pages" }).click();
  await p.getByRole("button", { name: "Add a page of another type" }).click();
  await p.getByRole("menuitem", { name: /^Sticky board/ }).click();
  await p.waitForFunction(() => document.activeElement?.classList.contains("board-title"));
  await p.keyboard.type(name);
};
const addNote = async (p, lines) => {
  await p.getByRole("button", { name: "New sticky" }).click();
  await p.locator(".note.active .ProseMirror").waitFor();
  await p.waitForTimeout(100);
  for (let i = 0; i < lines.length; i++) { await p.keyboard.type(lines[i]); if (i < lines.length - 1) await p.keyboard.press("Enter"); }
  await p.locator(".board-meta").click(); // click outside the note: stop editing
  await p.waitForTimeout(500);
};
(async () => {
  const b = await chromium.launch();
  const errs = [];
  const p = await (await b.newContext({ viewport: { width: 1360, height: 860 }, deviceScaleFactor: 2 })).newPage();
  p.on("pageerror", (e) => errs.push(e.message));
  await setup(p);
  await newBoard(p, "Quick notes");
  log("board in page list:", await p.locator(".page-row", { hasText: "Quick notes" }).isVisible(), "| board icon:", await p.locator(".page-row", { hasText: "Quick notes" }).locator(".board-ic").count());

  await addNote(p, ["Groceries", "[ ] Eggs", "Oat milk", "Basil"]);
  await addNote(p, ["Dentist Tue 3 pm"]);
  await addNote(p, ["Wi-Fi at mom's", "Peony_5G"]);
  await addNote(p, ["Ideas for the blog", "A post about switching to paper planners, and why I went back to digital for lists."]);
  const notes = p.locator(".note");
  log("notes:", await notes.count(), "| first:", (await notes.first().innerText()).split("\n")[0]);
  must(await notes.count() === 4, "expected 4 notes");
  must(await notes.locator('ul[data-type="taskList"] > li').count() === 3, "checklist not shown on the note");

  // Tick on the board (without opening the note)
  await p.locator(".note", { hasText: "Groceries" }).locator('li:has-text("Eggs") input').check();
  await p.waitForTimeout(400);
  log("ticked on board, still not editing:", (await p.locator(".note.active").count()) === 0);

  // Color from the note's menu
  const blog = p.locator(".note", { hasText: "Ideas for the blog" });
  await blog.hover();
  await blog.getByRole("button", { name: /^More for/ }).click();
  await p.getByRole("button", { name: "Note color #D8E9F3" }).click();
  log("note color:", await blog.evaluate((el) => getComputedStyle(el).backgroundColor));
  must((await blog.evaluate((el) => getComputedStyle(el).backgroundColor)) === "rgb(216, 233, 243)", "color failed");

  // Resize: drag the corner one column wider and taller
  await blog.hover();
  const g = await blog.locator(".note-grip").boundingBox();
  const colW = await blog.evaluate((el) => el.offsetWidth);
  await p.mouse.move(g.x + 8, g.y + 8); await p.mouse.down();
  await p.mouse.move(g.x + 8 + colW * 0.7, g.y + 60, { steps: 8 });
  await p.screenshot({ path: OUT + "/board-resizing.png" });
  await p.mouse.up();
  await p.waitForTimeout(300);
  const span = await blog.evaluate((el) => el.parentElement.style.gridColumn);
  log("after resize:", span, "| height set:", await blog.evaluate((el) => el.style.minHeight));
  must(span.includes("span 2"), "resize width failed");

  // Pin the dentist note: it goes first
  const dent = p.locator(".note", { hasText: "Dentist" });
  await dent.hover(); await dent.getByRole("button", { name: /^More for/ }).click();
  await p.getByRole("menuitem", { name: "Pin to top" }).click();
  await p.waitForTimeout(300);
  log("first after pin:", (await notes.first().innerText()).split("\n")[0]);

  // Search and color filter
  await p.getByRole("searchbox", { name: "Search notes" }).fill("peony");
  log("search 'peony':", await notes.count());
  await p.getByRole("searchbox", { name: "Search notes" }).fill("");
  await p.getByRole("button", { name: "Only #D8E9F3 notes" }).click();
  log("only blue:", await notes.count());
  await p.getByRole("button", { name: "Only #D8E9F3 notes" }).click();

  // Edit a note in place with the toolbar
  await p.locator(".note", { hasText: "Wi-Fi" }).locator(".note-static").click();
  await p.locator(".note.active .ProseMirror").waitFor();
  await p.keyboard.press("Control+a");
  await p.getByRole("button", { name: "Bold (Ctrl+B)" }).click();
  await p.screenshot({ path: OUT + "/board-editing.png" });
  await p.locator(".board-meta").click();
  await p.waitForTimeout(500);
  log("bold kept after editing:", await p.locator(".note", { hasText: "Wi-Fi" }).locator("strong").count() > 0);

  // To-do view lists the note's checklist; tick from there
  await p.locator(".smart").getByRole("button", { name: /^To-do/ }).click();
  log("to-do header:", await p.locator(".todo-page").first().innerText());
  log("to-do items:", await p.locator(".todo-list li").allInnerTexts());
  await p.locator(".todo-list li", { hasText: "Basil" }).locator("input").check();
  await p.locator(".todo-page").first().click();
  await p.waitForTimeout(400);
  log("ticked from To-do shows on board:", await p.locator(".note", { hasText: "Groceries" }).locator('li[data-checked="true"]').count());

  // Delete a note → Trash → restore
  await dent.hover(); await dent.getByRole("button", { name: /^More for/ }).click();
  await p.getByRole("menuitem", { name: "Delete…" }).click();
  await p.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await p.locator(".smart").getByRole("button", { name: /^Trash/ }).click();
  log("in Trash:", (await p.locator(".view-list li").first().innerText()).replace(/\s+/g, " "));
  await p.getByRole("button", { name: "Restore" }).click();
  await p.getByRole("button", { name: "Open" }).click();
  log("restored notes:", await notes.count());

  // Turn into a page
  const wifi = p.locator(".note", { hasText: "Wi-Fi" });
  await wifi.hover(); await wifi.getByRole("button", { name: /^More for/ }).click();
  await p.getByRole("menuitem", { name: "Turn into a page" }).click();
  await p.waitForTimeout(400);
  log("became a page:", await p.locator(".page-row", { hasText: "Wi-Fi at mom's" }).count(), "| notes left:", await notes.count());

  // Drag to rearrange (mouse)
  const before = (await notes.allInnerTexts()).map((t) => t.split("\n")[0]);
  const a = await notes.nth(1).boundingBox(), c = await notes.nth(2).boundingBox();
  await p.mouse.move(a.x + 40, a.y + 20); await p.mouse.down();
  await p.mouse.move(c.x + 60, c.y + 30, { steps: 12 }); await p.mouse.up();
  await p.waitForTimeout(400);
  log("order before:", before, "after:", (await notes.allInnerTexts()).map((t) => t.split("\n")[0]));

  // Survives switching pages
  await p.locator(".page-row", { hasText: "Welcome to My Folio" }).locator(".lbl").click();
  await p.locator(".page-row", { hasText: "Quick notes" }).locator(".lbl").click();
  log("after switching back:", await notes.count(), "notes");
  await p.screenshot({ path: OUT + "/board.png" });

  // Phone, dark
  const ph = await (await b.newContext({ ...devices["Pixel 7"], colorScheme: "dark" })).newPage();
  ph.on("pageerror", (e) => errs.push(e.message));
  await setup(ph);
  await newBoard(ph, "Phone board");
  await addNote(ph, ["Call Ana"]);
  await addNote(ph, ["Groceries", "[ ] Eggs", "Milk"]);
  await addNote(ph, ["Book club", "Chapter 7"]);
  await ph.screenshot({ path: OUT + "/board-phone.png" });
  log("phone columns:", await ph.locator(".board-grid").evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length));
  await b.close();
  if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  console.log("errors: none");
})();
