// Help & tips: short topics with a search box. Opened with the "?" button at the top, or Ctrl+/.
// Only lists things My Folio can do today — add tips here as features arrive.
import { useMemo, useState } from "react";
import { Icon } from "./icons";

const MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
/** Show shortcuts the way this keyboard labels them. */
const keys = (k: string) => (MAC ? k.replace(/Ctrl/g, "⌘").replace(/Alt/g, "⌥") : k);

/** One tip: an optional key or typed marker (shown as a key chip), then what it does. */
interface Tip { k?: string; t: string }
interface Topic { id: string; title: string; intro?: string; tips: Tip[] }

const TOPICS: Topic[] = [
  {
    id: "start", title: "Getting started",
    tips: [
      { t: "Notebooks are on the left. A notebook can hold other notebooks, as deep as you like." },
      { t: "Sections are the colored tabs above the page. Each notebook has its own sections." },
      { t: "Pages are on the right. A page can have sub-pages, one level deep." },
      { t: "My Folio opens on the last page you had open, on any of your devices." },
      { t: "Pinned and Recent at the top of the left panel take you back to pages quickly." },
      { t: "Views at the top of the left panel gather pages from every notebook: All pages, To-do, Favorites, Not synced and Trash." },
      { t: "Everything saves as you type. There is no Save button." },
      { t: "Search (top bar, or Ctrl+K) looks through every title and all the text in pages, sticky notes and canvas tiles. Accents don't matter: cafe finds café." },
      { t: "The arrows at the top left go back and forward through the pages you opened." }
    ]
  },
  {
    id: "typing", title: "Writing faster", intro: "Type these at the start of a line, then a space:",
    tips: [
      { k: "#", t: "Big heading" }, { k: "##", t: "Medium heading" }, { k: "###", t: "Small heading" },
      { k: "-", t: "Bulleted list" }, { k: "1.", t: "Numbered list" }, { k: "[ ]", t: "Checklist" },
      { k: ">", t: "Quote" }, { k: "```", t: "Code block (no space needed)" }, { k: "---", t: "Divider line (no space needed)" },
      { k: "**bold**", t: "Type it around words for bold" }, { k: "*italic*", t: "Italic" }, { k: "~~strike~~", t: "Strikethrough" },
      { k: "==text==", t: "Highlight" }, { k: "`code`", t: "Inline code" },
      { t: "Web addresses turn into links by themselves." }
    ]
  },
  {
    id: "keys", title: "Keyboard shortcuts",
    tips: [
      { k: "Ctrl B / I / U", t: "Bold, italic, underline" }, { k: "Ctrl Shift S", t: "Strikethrough" },
      { k: "Ctrl Shift H", t: "Highlight" }, { k: "Ctrl E", t: "Inline code" },
      { k: "Ctrl Alt 1 / 2 / 3", t: "Big, medium or small heading" }, { k: "Ctrl Alt 0", t: "Back to normal text" },
      { k: "Ctrl Shift 8", t: "Bulleted list" }, { k: "Ctrl Shift 7", t: "Numbered list" }, { k: "Ctrl Shift 9", t: "Checklist" },
      { k: "Ctrl Shift B", t: "Quote" }, { k: "Ctrl Alt C", t: "Code block" },
      { k: "Tab", t: "Indent a list item, or go to the next table cell" }, { k: "Shift Tab", t: "Outdent, or go back a table cell" },
      { k: "Shift Enter", t: "New line without starting a new paragraph" },
      { k: "Ctrl Z", t: "Undo" }, { k: "Ctrl Y  or  Ctrl Shift Z", t: "Redo" },
      { k: "Ctrl C / X / V", t: "Copy, cut, paste" }, { k: "Ctrl A", t: "Select the whole page" },
      { k: "Enter in the title", t: "Jump into the page" },
      { k: "Ctrl K", t: "Search everything" }, { k: "Ctrl Alt N", t: "New page in this section" },
      { k: "Alt ←  or  Alt →", t: "Back or forward through the pages you opened" },
      { k: "Ctrl \\", t: "Show or hide notebooks" }, { k: "Ctrl ]", t: "Show or hide pages" },
      { k: "Ctrl Shift F", t: "Focus mode (Esc to leave)" }, { k: "Ctrl ,  or  Ctrl .", t: "Subscript or superscript" },
      { k: "Ctrl Shift L / E / R / J", t: "Align left, center, right, justify" },
      { k: "Ctrl /", t: "Open this help" }, { k: "Esc", t: "Close menus and dialogs" }
    ]
  },
  {
    id: "toolbar", title: "Toolbar buttons",
    tips: [
      { k: "H", t: "Heading or normal text, plus Expand all and Collapse all" },
      { k: "A", t: "Text color. The bar under it shows the color in use" },
      { t: "The highlighter works the same way, with its own color bar." },
      { t: "Colors you save in the color picker show up on all your devices." },
      { t: "When the window is narrow, buttons that don't fit move into the ••• menu." },
      { t: "Hold the pointer on any button to see its name and shortcut." },
      { t: "The + button inserts a table, picture, checklist, toggle, divider, code block, quote, a link to another page, or a date." },
      { t: "Choose which toolbar buttons show and in what order: Settings → Choose and arrange toolbar buttons." },
      { t: "Right-click in your text for a menu with quick colors, Format, links, Insert, table options, and moving or deleting a block." },
      { t: "Shift + right-click opens the browser's own menu instead, with spelling fixes." }
    ]
  },
  {
    id: "pictures", title: "Pictures",
    tips: [
      { t: "Paste a picture, drop it onto the page, or use the picture button on the toolbar (also in right-click → Insert). Works in pages, sticky notes and canvas tiles." },
      { t: "Drop or pick several at once and they become a gallery." },
      { t: "Click a picture for its bar: align left, center, right or full width, rotate, crop, caption, full screen, save, delete. Drag the dot at its corner to resize." },
      { t: "Settings → Storage lists pictures no longer used anywhere (removed from pages, or in pages deleted from the Trash) and removes them after asking, to free space. Pictures still in a page, or in a page version you could restore, are never touched." },
      { t: "Mark up (on the picture's bar, or ✎ on a gallery picture): draw with the pen (it follows S Pen pressure), highlight, add arrows, boxes, circles and text, or blur names, numbers and faces. Save makes a new picture; the original stays in page history." },
      { t: "Double-click a picture (or click one in a gallery) to see it full screen. Arrow keys or swipe go to the next one; click or scroll to zoom." },
      { t: "Pictures are stored encrypted with your notes and sync to your other devices. Big photos are shrunk to save Drive space; screenshots stay sharp." }
    ]
  },
  {
    id: "fold", title: "Folding and toggles",
    tips: [
      { t: "Point at a heading and click the small arrow on its left to fold away everything under it." },
      { t: "A folded heading shows how many blocks it is hiding." },
      { t: "The H button has Expand all and Collapse all for the whole page." },
      { t: "The toggle button adds a block with a title line you click to open or close." },
      { t: "Folds and open toggles are saved and sync to your other devices." }
    ]
  },
  {
    id: "pen", title: "Pen and handwriting",
    tips: [
      { t: "The round pen button at the bottom right lets you write anywhere on a page or a canvas. Done (or Esc) puts the pen away; your text is editable again." },
      { t: "For a drawing inside your text (also in sticky notes and tiles), use + → Drawing. It grows as you write near the bottom, or drag the bar under it. Its ••• picks lined, grid or dotted paper." },
      { t: "The pen follows S Pen pressure. Hold the S Pen's side button to erase as you go." },
      { t: "A finger scrolls the page and a palm resting on the screen is ignored, so only the pen writes. Turn on the hand button to draw with a finger." },
      { t: "Lasso: circle some ink to move it (drag inside the box), recolor, duplicate or delete it. On a canvas, Make a tile turns the circled handwriting into a tile." },
      { t: "Ruler: draw along either edge for a perfectly straight line. Drag it to move it; turn it with two fingers, the mouse wheel, or the arrow keys. It clicks into place at 0°, 45° and 90°." },
      { t: "Hide handwriting (page •••) hides it on this device. Handwriting syncs and is kept in page history, but it isn't searchable." }
    ]
  },
  {
    id: "extras", title: "Extras",
    tips: [
      { t: "Turn on Tasks, Calendar, Pomodoro, Scratchpad, World clock or Summary in Settings → Extras. They sit in a slim strip on the right (on a phone, in the menu)." },
      { t: "Tasks gathers every checklist item from your pages: overdue, today, coming up, no date. Add a task at the top and it goes to a \"Tasks\" page in the open section." },
      { t: "Calendar shows tasks with dates and the pages you made or changed each day." },
      { t: "Pomodoro keeps running while its panel is closed (a badge shows the minutes left) and chimes when it's time for a break." },
      { t: "Scratchpad syncs to your other devices. Turn into a page makes its first line the title." },
      { t: "Summary lists pages changed today, yesterday and this week, with roughly what changed, plus today's tasks and pomodoros." }
    ]
  },
  {
    id: "tables", title: "Tables",
    tips: [
      { t: "The table button in the toolbar adds a 3 × 3 table with a header row." },
      { t: "While the cursor is in a table, a table bar shows above it: add or delete rows and columns, merge or split cells, cell color, alignment, sort, style, delete." },
      { t: "The ••• on top of a column has that column's options: insert left or right, sort, align, color, delete." },
      { t: "Sort puts numbers in number order (2 before 10) and keeps the header row on top. Empty cells go last." },
      { t: "Table style and options: Lines, Striped rows, Soft colored or No lines, a table color, a header row or column, and fit to page width." },
      { t: "Select several cells by dragging across them, then color or align them all at once." },
      { t: "Drag a column's edge to make it wider or narrower." },
      { t: "The ⋮ beside the current row moves it up or down, duplicates it, sets the text to top, middle or bottom, or deletes it. The column ••• moves, duplicates and totals columns." },
      { t: "Drag the ⋮ up or down to move a row, or drag the column ••• left or right to move a column. A highlight shows where it will land; a plain click still opens the menu." },
      { t: "The + on the table bar puts a status tag, a checkbox or a date in a cell. Edit the tags (names and colors) from the same menu." },
      { t: "Table style and options: keep the header row in view, row and column numbers, a total row (click a total to pick sum, average, count, smallest or largest), equal or fitted column widths, duplicate the table." },
      { t: "The funnel on the table bar shows only rows containing a word. It's just a view: nothing is deleted, and Show all brings everything back." },
      { t: "Paste cells copied from Excel or Google Sheets and they become a table. Select cells in My Folio and copy, and they paste back into a spreadsheet as cells." },
      { k: "Tab", t: "Next cell. In the last cell it adds a new row" },
      { t: "Deleting a whole table asks first, and Ctrl+Z brings it back." }
    ]
  },
  {
    id: "organize", title: "Notebooks, sections and pages",
    tips: [
      { t: "Right-click anything (or use its ••• button) for its menu: rename, color, icon, pin, delete." },
      { t: "Double-click a section tab to rename it or change its color." },
      { t: "Icon or image… puts an emoji or a small picture in place of the color dot." },
      { t: "Drag section tabs left or right, and pages up or down, to put them in your own order." },
      { t: "The arrow next to Add page makes a sticky board: notes that float into columns like a pinboard." },
      { t: "A canvas page holds tiles you place anywhere. Click empty space to add one, drag a tile by its top to move it, and drag its right edge, bottom edge or corner to resize it. Tiles snap to the dots and line up with each other." },
      { t: "On a flowing page, + Insert → Row of tiles puts up to four tiles side by side. Drag the bar between two tiles to share the width differently; the square on a tile changes its style and color. On a phone the row stacks." },
      { t: "On a phone, canvas tiles stack in reading order: press and hold the grip on a tile, then drag, to change the order. The tile menu can also move a tile to another canvas." },
      { t: "Each tile has a style (stripe, header, tinted or plain), any color, and parts you can switch on: title, icon, a “2 of 4” progress count, and folding. Open them with the Tile button on the toolbar or the ••• on a tile." },
      { t: "On a board, click a note to write in it, drag it to rearrange, and drag its corner to make it wider or taller. The ••• on a note has its color, pin, copy, turn into a page, move and delete." },
      { t: "On a phone or tablet: press and hold, then drag." },
      { t: "The ↑↓ button on the page list sorts by My order, Last edited, Date created or Title." },
      { t: "Pin to top keeps a page in the Pinned group at the top of the list." },
      { t: "Move to… and Copy to… (in a page, section or notebook menu) pick a new place from a list; Duplicate makes a copy right there, with everything inside it." },
      { t: "Archive puts away what you're done with: it leaves your lists, search and To-do but stays in the Archive view until you bring it back." },
      { t: "Page history (page menu) shows earlier versions of a page — one is kept each time you come back to edit after a while, up to 30. Preview any of them and restore it; what the page said before is kept too." },
      { t: "Templates: the arrow next to Add page → From a template (daily plan, meeting notes, weekly review, reading list, trip planner, or your own). Save any page as a template from its menu. A section's menu sets the template its new pages start from." },
      { t: "Sticky notes: drag a note's corner or edges to resize it, or use ••• → Size (1, 2 or 3 columns, full width, taller). The other notes move to make room." },
      { t: "Deleting always asks first, then moves things to the Trash for 30 days. Restore them from Trash, or delete them forever there." },
      { t: "Click the ☆ star at the top of a page to add it to Favorites." },
      { t: "+ Insert → Date adds a date chip (Today, Tomorrow, Fri, Nov 26). Put one on a checklist item to give it a due date: overdue ones turn red, and To-do can list everything by date. Click a chip to change it." },
      { t: "The page menu (•••) → Cover and background adds a color, pattern or photo across the top and a soft page color, for one page or the whole section." },
      { t: "To-do lists every unticked checklist item from all your pages. Tick them right there, or click a page name to open it." },
      { t: "Not synced shows pages changed on this device that haven't reached Google Drive yet." }
    ]
  },
  {
    id: "look", title: "Themes and page width",
    tips: [
      { t: "Settings (bottom of the left panel) has eight themes, each with a light and a dark look." },
      { t: "Light or dark can follow your device, or stay fixed." },
      { t: "The ••• at the top of a page has its font (Inter, Lexend, Serif, Handwritten, Mono) and text size; you can use them for the whole section. Settings has the default for every page." },
      { t: "Also in that menu: page info (words, reading time, to-dos), focus mode (Ctrl+Shift+F, Esc to leave), open in a new window, and print or save as PDF." },
      { t: "The note page stays white in dark mode. Turn on Dark note page to darken it too." },
      { t: "Page width: Comfortable, Wide or Full." },
      { t: "Pin, unpin or hide each side panel with the buttons at its top. Unpinned panels slide out when you point at the edge." },
      { t: "Drag the inner edge of a pinned side panel to make it wider or narrower. Double-click the edge to go back to the standard width." }
    ]
  },
  {
    id: "sync", title: "Sync, passphrase and recovery code",
    tips: [
      { t: "Your notes are encrypted on your device with your passphrase before they go to Google Drive. Nobody else can read them, not even Google." },
      { t: "They sync to a My Folio folder in your Drive. The chip at the top of the left panel shows the sync state." },
      { t: "Google sign-in lasts about an hour. When it runs out, your notes keep saving on the device; tap Sign in to sync to catch up." },
      { t: "Forgot your passphrase? Use your recovery code on the unlock screen, then choose a new passphrase." },
      { t: "Without the passphrase or the recovery code, nobody can get your notes back. Keep the code somewhere safe." },
      { t: "Lock now (in Settings) locks My Folio on this device until you enter the passphrase again." }
    ]
  },
  {
    id: "phone", title: "On a phone or tablet",
    tips: [
      { t: "The buttons at the top open notebooks and pages as drawers." },
      { t: "The toolbar sits above the keyboard. Tap ••• for the buttons that don't fit." },
      { t: "Install My Folio from the browser menu (Add to home screen) for full screen and offline use." }
    ]
  }
];

const norm = (s: string) => s.toLowerCase();

export function Help({ onClose }: { onClose: () => void }) {
  const [topic, setTopic] = useState(TOPICS[0].id);
  const [q, setQ] = useState("");
  const query = norm(q.trim());

  const results = useMemo(() => {
    if (!query) return null;
    return TOPICS.map((tp) => ({
      ...tp,
      tips: norm(tp.title).includes(query) ? tp.tips : tp.tips.filter((x) => norm(`${x.k ?? ""} ${keys(x.k ?? "")} ${x.t}`).includes(query))
    })).filter((tp) => tp.tips.length);
  }, [query]);

  const shown = results ?? TOPICS.filter((tp) => tp.id === topic);

  return (
    <div className="scrim" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }} onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
      <div className="modal help" role="dialog" aria-modal="true" aria-label="Help and tips">
        <div className="row help-head">
          <h3>Help &amp; tips</h3><span className="sp" />
          <button className="ibtn" aria-label="Close help" onClick={onClose}>{Icon.close()}</button>
        </div>
        <input className="help-search" type="search" placeholder="Search help" aria-label="Search help" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
        <div className="help-body">
          <nav className="help-topics" aria-label="Help topics">
            {TOPICS.map((tp) => (
              <button key={tp.id} className={!results && tp.id === topic ? "on" : ""} aria-current={!results && tp.id === topic ? "true" : undefined}
                onClick={() => { setQ(""); setTopic(tp.id); }}>{tp.title}</button>
            ))}
          </nav>
          <div className="help-content">
            {results && results.length === 0 && <p className="help-none">Nothing found for “{q.trim()}”.</p>}
            {shown.map((tp) => (
              <section key={tp.id}>
                <h4>{tp.title}</h4>
                {tp.intro && !results && <p className="help-intro">{tp.intro}</p>}
                <ul className="help-tips">
                  {tp.tips.map((x, i) => (
                    <li key={i} className={x.k ? "kv" : ""}>
                      {x.k && <span className="help-k">{keys(x.k).split(/\s{2,}/).map((part, j) => (part === "or" ? <span key={j} className="or">or</span> : <kbd key={j}>{part}</kbd>))}</span>}
                      <span>{x.t}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
