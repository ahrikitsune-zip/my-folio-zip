// App state: the unlocked key, decrypted records in memory, navigation, and sync.
import { useSyncExternalStore } from "react";
import { createVault, decryptJson, encryptJson, unlockVault, type Vault } from "./crypto";
import { deviceId, local, type LocalRec } from "./db";
import { AuthNeeded, DriveRemote, accountEmail, findOrCreateFolder, hasToken, signInGoogle } from "./drive";
import { syncOnce } from "./sync";
import {
  STATE_ID, contentId, newId, type Content, type DocJSON, type Item, type ItemKind, type Rec, type RecordData, type SharedState
} from "./model";

export type Phase = "loading" | "welcome" | "create" | "showRecovery" | "locked" | "remoteUnlock" | "ready";
export type SyncStatus = "local" | "idle" | "syncing" | "offline" | "auth" | "error";
/** Smart views: lists gathered from every notebook, shown instead of a page. */
export type View = "all" | "todo" | "favorites" | "unsynced" | "archive" | "trash";

interface State {
  phase: Phase;
  recs: Map<string, Rec>;
  nav: { notebookId: string | null; sectionId: string | null; pageId: string | null };
  sync: { status: SyncStatus; email?: string; message?: string; last?: number };
  view: View | null;
  /** Ids of records saved on this device but not yet uploaded. */
  unsynced: string[];
  /** Back/forward: pages opened this session, and where we are in that list. */
  history: string[];
  histIndex: number;
  /** After opening a search result: what to highlight, and in which page/note/tile. */
  find: { target: string; q: string } | null;
  pendingVault?: Vault;          // a vault found in Drive, waiting for the passphrase
  newRecovery?: string;          // shown once after setup
  version: number;
}

let s: State = {
  phase: "loading",
  recs: new Map(),
  nav: { notebookId: null, sectionId: null, pageId: null },
  sync: { status: "local" },
  view: null,
  unsynced: [],
  history: [],
  histIndex: -1,
  find: null,
  version: 0
};
let dek: CryptoKey | null = null;
let remote: DriveRemote | null = null;
let navigatedSinceLaunch = false;
const DEVICE = deviceId();
const listeners = new Set<() => void>();

function set(patch: Partial<State>) {
  s = { ...s, ...patch, version: s.version + 1 };
  listeners.forEach((l) => l());
}
export const getState = () => s;
export function useApp() {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => s);
}

/* ---------------- unlock & setup ---------------- */

export async function init() {
  const vault = await local.getVault();
  const mode = await local.getMode();
  const drive = await local.getDrive();
  if (mode === "drive") set({ sync: { status: hasToken() ? "idle" : "auth", email: drive.email } });
  if (!vault) return set({ phase: "welcome" });
  const key = await local.getKey();
  if (key) return openWithKey(key);
  set({ phase: "locked" });
}

async function openWithKey(key: CryptoKey) {
  dek = key;
  const recs = new Map<string, Rec>();
  for (const r of await local.all()) {
    try { recs.set(r.id, { id: r.id, updatedAt: r.updatedAt, device: r.device, data: await decryptJson<RecordData>(key, r.env) }); } catch { /* unreadable: skip */ }
  }
  set({ recs, phase: "ready" });
  restoreLastOpened();
  void emptyOldTrash();
  void refreshUnsynced();
  startSyncLoop();
}

export async function unlock(secret: string, useRecovery: boolean, remember: boolean) {
  const vault = s.phase === "remoteUnlock" ? s.pendingVault! : (await local.getVault())!;
  const key = await unlockVault(vault, secret, useRecovery);
  if (!key) return false;
  if (s.phase === "remoteUnlock") await adoptRemoteVault(vault, key);
  await local.setKey(remember ? key : null);
  await openWithKey(key);
  return true;
}

export async function createNew(passphrase: string, remember: boolean) {
  const { vault, dek: key, recovery } = await createVault(passphrase);
  await local.setVault(vault);
  await local.setKey(remember ? key : null);
  if ((await local.getMode()) !== "drive") await local.setMode("local");
  if (remote) {
    const drive = await local.getDrive();
    await local.setDrive({ ...drive, vaultFileId: await remote.writeVault(vault) });
  }
  dek = key;
  await seedFirstNotebook();
  set({ newRecovery: recovery, phase: "showRecovery" });
}

export async function finishRecovery() {
  set({ newRecovery: undefined });
  await openWithKey(dek!);
}

export const chooseLocal = () => set({ phase: "create" });
export const startOver = () => set({ phase: "welcome", pendingVault: undefined });

export async function lockNow() {
  await local.setKey(null);
  dek = null;
  stopSyncLoop();
  set({ recs: new Map(), phase: "locked" });
}

/* ---------------- Google Drive ---------------- */

/** Called from a button: signs in, finds the My Folio folder, and links this device to it. */
export async function connectDrive() {
  const prev = await local.getDrive();
  await signInGoogle(prev.email);
  const folderId = await findOrCreateFolder();
  const email = (await accountEmail()) ?? prev.email;
  remote = new DriveRemote(folderId);
  const found = await remote.readVault();
  const mine = await local.getVault();
  await local.setMode("drive");
  await local.setDrive({ ...prev, folderId, email, vaultFileId: found?.fileId ?? prev.vaultFileId });
  set({ sync: { status: "idle", email } });

  if (found && (!mine || mine.vaultId !== found.vault.vaultId)) {
    // Notes already exist in Drive (another device). Unlock them with the passphrase.
    set({ pendingVault: found.vault, phase: "remoteUnlock" });
    return;
  }
  if (!found && mine) await local.setDrive({ ...(await local.getDrive()), vaultFileId: await remote.writeVault(mine) });
  if (!mine) { set({ phase: "create" }); return; }
  if (s.phase === "ready") await syncNow();
}

/** Re-sign in after the 1-hour Google session runs out. Needs a click. */
export async function reconnect() {
  const d = await local.getDrive();
  try {
    await signInGoogle(d.email);
    set({ sync: { ...s.sync, status: "idle", message: undefined } });
    await syncNow();
  } catch (e) {
    set({ sync: { ...s.sync, status: "auth", message: (e as Error).message } });
  }
}

/** This device had its own notes before joining an existing Drive vault: re-lock them with that vault's key. */
async function adoptRemoteVault(vault: Vault, key: CryptoKey) {
  const old = dek;
  const mine = await local.all();
  const moved: LocalRec[] = [];
  if (old) {
    for (const r of mine) {
      try {
        const data = await decryptJson<RecordData>(old, r.env);
        moved.push({ ...r, env: await encryptJson(key, data), dirty: true, remoteId: undefined, remoteModified: undefined });
      } catch { /* skip */ }
    }
  }
  if (!old && mine.length) await local.clear(); // locked notes from an unknown old vault cannot be read: start clean
  await local.setVault(vault);
  if (moved.length) await local.putMany(moved);
  await local.setMode("drive");
  set({ pendingVault: undefined });
}

let timer: number | undefined;
let running: Promise<void> | null = null;
let debounce: number | undefined;

function startSyncLoop() {
  stopSyncLoop();
  timer = window.setInterval(() => { if (document.visibilityState === "visible") void syncNow(); }, 20_000);
  void syncNow();
}
function stopSyncLoop() { if (timer) clearInterval(timer); timer = undefined; }
window.addEventListener("focus", () => { if (s.phase === "ready") void syncNow(); });
window.addEventListener("online", () => { if (s.phase === "ready") void syncNow(); });

function scheduleSync() {
  clearTimeout(debounce);
  debounce = window.setTimeout(() => void syncNow(), 1500);
}

export async function syncNow(): Promise<void> {
  if (running) return running;
  running = (async () => {
    if ((await local.getMode()) !== "drive" || !dek) { set({ sync: { status: "local" } }); return; }
    const drive = await local.getDrive();
    if (!drive.folderId) return;
    remote ??= new DriveRemote(drive.folderId);
    if (!navigator.onLine) return set({ sync: { ...s.sync, status: "offline" } });
    if (!hasToken()) return set({ sync: { ...s.sync, status: "auth", email: drive.email } });
    set({ sync: { ...s.sync, status: "syncing", email: drive.email } });
    try {
      const losers: LocalRec[] = [];
      const res = await syncOnce(remote, local, drive.cursor, (l) => losers.push(l));
      await local.setDrive({ ...(await local.getDrive()), cursor: res.cursor });
      for (const l of losers) await keepLoser(l);
      if (res.pulled.length) await reload(res.pulled);
      set({ sync: { status: "idle", email: drive.email, last: Date.now() } });
      void refreshUnsynced();
    } catch (e) {
      if (e instanceof AuthNeeded) set({ sync: { ...s.sync, status: "auth" } });
      else set({ sync: { ...s.sync, status: navigator.onLine ? "error" : "offline", message: (e as Error).message } });
    }
  })().finally(() => { running = null; });
  return running;
}

async function keepLoser(l: LocalRec) {
  try {
    const data = await decryptJson<RecordData>(dek!, l.env);
    await write(newId(), { type: "history", of: l.id, at: l.updatedAt, device: l.device, data }, false);
  } catch { /* skip */ }
}

async function reload(ids: string[]) {
  const recs = new Map(s.recs);
  for (const id of ids) {
    const r = await local.get(id);
    if (!r) continue;
    try { recs.set(id, { id, updatedAt: r.updatedAt, device: r.device, data: await decryptJson<RecordData>(dek!, r.env) }); } catch { /* skip */ }
  }
  set({ recs });
  if (ids.includes(STATE_ID) && !navigatedSinceLaunch) restoreLastOpened();
  fixNav();
}

/* ---------------- writing ---------------- */

/* Several My Folio windows on one device: tell the others what changed so they show it straight away. */
const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("folio") : null;
if (channel) channel.onmessage = (e) => { if (s.phase === "ready" && Array.isArray(e.data?.ids)) void reload(e.data.ids); };

async function write(id: string, data: RecordData, sync = true) {
  const prev = s.recs.get(id);
  const updatedAt = Math.max(Date.now(), (prev?.updatedAt ?? 0) + 1);
  const rec: Rec = { id, updatedAt, device: DEVICE, data };
  const recs = new Map(s.recs).set(id, rec);
  set({ recs });
  const old = await local.get(id);
  await local.put({ id, updatedAt, device: DEVICE, env: await encryptJson(dek!, data), dirty: true, remoteId: old?.remoteId, remoteModified: old?.remoteModified });
  if (!s.unsynced.includes(id)) set({ unsynced: [...s.unsynced, id] });
  channel?.postMessage({ ids: [id] });
  if (sync) scheduleSync();
}

export async function refreshUnsynced() {
  const ids = (await local.dirty()).map((r) => r.id);
  set({ unsynced: ids });
}

/* ---------------- reading helpers ---------------- */

export interface ItemRow extends Item { id: string }

export function items(state = s): ItemRow[] {
  const out: ItemRow[] = [];
  for (const r of state.recs.values()) if (r.data.type === "item") out.push({ id: r.id, ...r.data.item });
  return out;
}
export function getItem(id: string | null, state = s): ItemRow | undefined {
  if (!id) return undefined;
  const r = state.recs.get(id);
  return r && r.data.type === "item" ? { id, ...r.data.item } : undefined;
}
/** Hidden when it, or anything above it, is in the trash. */
export function isAlive(id: string, state = s): boolean {
  let cur = getItem(id, state);
  for (let i = 0; cur && i < 50; i++) {
    if (cur.trashedAt) return false;
    if (!cur.parentId) return true;
    cur = getItem(cur.parentId, state);
  }
  return !!cur;
}
/** Alive and not archived (itself or anything above it): what lists show. */
export function isShown(id: string, state = s): boolean {
  if (!isAlive(id, state)) return false;
  let cur = getItem(id, state);
  for (let i = 0; cur && i < 50; i++) { if (cur.archivedAt) return false; cur = getItem(cur.parentId, state); }
  return true;
}
export function children(parentId: string | null, kind: ItemKind, state = s) {
  return items(state).filter((i) => i.parentId === parentId && i.kind === kind && !i.trashedAt && !i.archivedAt).sort((a, b) => a.order - b.order || a.createdAt - b.createdAt);
}
export function sharedState(state = s): SharedState {
  const r = state.recs.get(STATE_ID);
  return r && r.data.type === "state" ? r.data.state : { lastOpened: null, recent: [] };
}
export function pageText(pageId: string, state = s) {
  const r = state.recs.get(contentId(pageId));
  return r && r.data.type === "content" ? r.data.content.text ?? "" : "";
}
/** The page body as a document; old plain-text pages become one paragraph per line. */
export function pageDoc(pageId: string, state = s): DocJSON {
  const r = state.recs.get(contentId(pageId));
  const c = r && r.data.type === "content" ? r.data.content : undefined;
  if (c?.doc) return c.doc;
  const lines = (c?.text ?? "").split("\n");
  return { type: "doc", content: lines.map((l) => (l ? { type: "paragraph", content: [{ type: "text", text: l }] } : { type: "paragraph" })) };
}
/* ---------------- page history ---------------- */

const pageDocFrom = (c: Content): DocJSON => {
  if (c.doc) return c.doc;
  return { type: "doc", content: (c.text ?? "").split("\n").map((l) => (l ? { type: "paragraph", content: [{ type: "text", text: l }] } : { type: "paragraph" })) };
};

const SNAP_EVERY = 10 * 60 * 1000, SNAP_SLOTS = 30;
/** Earlier versions of a page (or note or tile): saved snapshots and versions that lost a sync conflict, newest first. */
export function history(pageId: string, state = s) {
  const cid = contentId(pageId);
  const out: { id: string; at: number; saved: number; device: string; doc: DocJSON; ink?: unknown[]; conflict: boolean }[] = [];
  for (const r of state.recs.values()) {
    if (r.data.type !== "history" || r.data.of !== cid || r.data.data.type !== "content") continue;
    const c = r.data.data.content;
    out.push({ id: r.id, at: r.data.at, saved: r.updatedAt, device: r.data.device, doc: c.doc ?? pageDocFrom(c), ink: c.ink, conflict: !r.id.startsWith("h_") });
  }
  return out.sort((a, b) => b.at - a.at);
}
/** Before the first change after a quiet spell, keep what the page looked like (rolling: the last 30 versions). */
async function snapshot(pageId: string, force = false) {
  const cid = contentId(pageId);
  const cur = s.recs.get(cid);
  if (!cur || cur.data.type !== "content") return;
  const mine = history(pageId).filter((h) => !h.conflict);
  const latest = [...mine].sort((a, b) => b.saved - a.saved)[0];
  if (latest && latest.at === cur.updatedAt) return;                  // this version is already kept
  if (!force && latest && Date.now() - latest.saved < SNAP_EVERY) return; // kept one recently
  // Reuse the oldest slot once all 30 are used.
  const used = new Set(mine.map((h) => h.id));
  let slot = `h_${pageId}_${mine.length % SNAP_SLOTS}`;
  if (mine.length >= SNAP_SLOTS) slot = [...mine].sort((a, b) => a.saved - b.saved)[0].id;
  else for (let k = 0; k < SNAP_SLOTS; k++) { if (!used.has(`h_${pageId}_${k}`)) { slot = `h_${pageId}_${k}`; break; } }
  await write(slot, { type: "history", of: cid, at: cur.updatedAt, device: cur.device, data: cur.data }, true);
}
/** Put an earlier version back; the current one is kept as a version first, so nothing is lost. */
const contentOf = (pageId: string): Content => { const r = s.recs.get(contentId(pageId)); return r && r.data.type === "content" ? r.data.content : {}; };

export async function restoreVersion(pageId: string, doc: DocJSON, ink?: unknown[]) {
  await snapshot(pageId, true);
  await write(contentId(pageId), { type: "content", content: ink ? { doc, ink } : { doc } });
}

export async function setPageDoc(pageId: string, doc: DocJSON) {
  await snapshot(pageId);
  const { ink } = contentOf(pageId);
  await write(contentId(pageId), { type: "content", content: ink?.length ? { doc, ink } : { doc } });
}

/** Handwriting written on top of a page or canvas. */
export function pageInk(pageId: string, state = s): unknown[] {
  const r = state.recs.get(contentId(pageId));
  return (r && r.data.type === "content" && r.data.content.ink) || [];
}
export async function setPageInk(pageId: string, ink: unknown[]) {
  await snapshot(pageId);
  const c = contentOf(pageId);
  await write(contentId(pageId), { type: "content", content: { doc: c.doc ?? pageDoc(pageId), ink } });
}
/** The section a page lives in (sub-pages live under a page). */
export function sectionOf(page: ItemRow | undefined, state = s): ItemRow | undefined {
  if (!page) return undefined;
  if (page.kind === "section") return page;
  const parent = getItem(page.parentId, state);
  return parent?.kind === "page" ? getItem(parent.parentId, state) : parent;
}
export function path(id: string | null, state = s): ItemRow[] {
  const out: ItemRow[] = [];
  let cur = getItem(id, state);
  for (let i = 0; cur && i < 50; i++) { out.unshift(cur); cur = getItem(cur.parentId, state); }
  return out;
}

/* ---------------- actions ---------------- */

const nextOrder = (parentId: string | null, kind: ItemKind) => {
  const sib = children(parentId, kind);
  return sib.length ? sib[sib.length - 1].order + 1 : 1;
};

export async function createItem(kind: ItemKind, parentId: string | null, title: string, extra: Partial<Item> = {}) {
  const id = newId();
  const item: Item = { kind, parentId, title, order: nextOrder(parentId, kind), createdAt: Date.now(), ...extra };
  await write(id, { type: "item", item });
  return id;
}

export async function updateItem(id: string, patch: Partial<Item>) {
  const cur = getItem(id);
  if (!cur) return;
  const { id: _omit, ...item } = { ...cur, ...patch };
  void _omit;
  await write(id, { type: "item", item });
}

/** Save a new order for siblings: positions 1..n in the order given (only changed ones are written). */
export async function reorder(ids: string[]) {
  for (let i = 0; i < ids.length; i++) {
    const it = getItem(ids[i]);
    if (it && it.order !== i + 1) await updateItem(ids[i], { order: i + 1 });
  }
}
/** When a page (its title, settings or text) last changed. */
export function editedAt(pageId: string, state = s) {
  return Math.max(state.recs.get(pageId)?.updatedAt ?? 0, state.recs.get(contentId(pageId))?.updatedAt ?? 0);
}
/** Pages of a section in the order the section asks for. */
export function sortedPages(parentId: string, sort: Item["pageSort"] = "manual", state = s) {
  const list = children(parentId, "page", state);
  if (sort === "edited") return [...list].sort((a, b) => editedAt(b.id, state) - editedAt(a.id, state));
  if (sort === "created") return [...list].sort((a, b) => b.createdAt - a.createdAt);
  if (sort === "title") return [...list].sort((a, b) => (a.title || "Untitled page").localeCompare(b.title || "Untitled page", undefined, { sensitivity: "base", numeric: true }));
  return list;
}

export const trashItem = (id: string) => updateItem(id, { trashedAt: Date.now() });
export const restoreItem = (id: string) => updateItem(id, { trashedAt: null });

/** "This device" or "Another device" (device ids are random, so that's all we can say). */
export const deviceName = (id: string) => (id === DEVICE ? "This device" : "Another device");

/* ---------------- archive, move, copy ---------------- */

export const archiveItem = (id: string) => updateItem(id, { archivedAt: Date.now() });
export const unarchiveItem = (id: string) => updateItem(id, { archivedAt: null });
/** Things in the Archive (archived themselves, and not in the Trash), newest first. */
export function archived(state = s): ItemRow[] {
  return items(state).filter((i) => i.archivedAt && !i.trashedAt && !i.purged && isAlive(i.id, state)).sort((a, b) => (b.archivedAt ?? 0) - (a.archivedAt ?? 0));
}

/** Can `id` move into `parentId`? (not into itself or anything inside it) */
export function canMoveInto(id: string, parentId: string | null, state = s) {
  for (let cur = getItem(parentId, state); cur; cur = getItem(cur.parentId, state)) if (cur.id === id) return false;
  return true;
}
/** Move a page, section or notebook somewhere else; it goes at the end there. */
export async function moveItem(id: string, parentId: string | null) {
  const it = getItem(id);
  if (!it || !canMoveInto(id, parentId)) return;
  const order = nextOrder(parentId, it.kind);
  await updateItem(id, { parentId, order });
  fixNav();
}

/** Copy an item and everything in it (sub-pages, sections, notes, tiles and their text). Returns the copy's id. */
export async function copyItem(id: string, parentId: string | null, rename = true): Promise<string | null> {
  const it = getItem(id);
  if (!it) return null;
  const { id: _skip, ...data } = it;
  void _skip;
  const newIdv = newId();
  const order = rename ? it.order + 0.5 : nextOrder(parentId, it.kind);
  await write(newIdv, { type: "item", item: { ...data, parentId, order, title: rename && it.title ? `Copy of ${it.title}` : it.title, createdAt: Date.now(), pinned: false, favorite: false, archivedAt: null } });
  const c = s.recs.get(contentId(id));
  if (c && c.data.type === "content") await write(contentId(newIdv), { type: "content", content: c.data.content });
  for (const ch of items().filter((x) => x.parentId === id && !x.trashedAt && !x.purged)) await copyItem(ch.id, newIdv, false);
  return newIdv;
}
export const duplicateItem = (id: string) => copyItem(id, getItem(id)?.parentId ?? null, true);

/* ---------------- templates ---------------- */

/** Your templates (saved from pages). The starter set lives in the app, not here. */
export function templates(state = s): ItemRow[] {
  return items(state).filter((i) => i.kind === "template" && !i.trashedAt && !i.purged).sort((a, b) => a.title.localeCompare(b.title));
}
export async function saveAsTemplate(pageId: string, title: string) {
  const p = getItem(pageId);
  if (!p) return null;
  const id = await createItem("template", null, title, { layout: p.layout ?? "flowing", emoji: p.emoji, font: p.font });
  await write(contentId(id), { type: "content", content: { doc: pageDoc(pageId) } });
  return id;
}

/** Things in the Trash: deleted themselves (not just inside something deleted), newest first. */
export function trashed(state = s): ItemRow[] {
  return items(state)
    .filter((i) => i.trashedAt && !i.purged && (!i.parentId || isAlive(i.parentId, state)))
    .sort((a, b) => (b.trashedAt ?? 0) - (a.trashedAt ?? 0));
}
export const TRASH_DAYS = 30;

/** Delete for good: the item and everything inside it become empty markers, and page text is wiped. */
export async function purgeItem(id: string) {
  const all = items();
  const ids = [id];
  for (let i = 0; i < ids.length; i++) for (const c of all) if (c.parentId === ids[i]) ids.push(c.id);
  const now = Date.now();
  for (const x of ids) {
    const it = getItem(x);
    if (!it) continue;
    await write(x, { type: "item", item: { kind: it.kind, parentId: it.parentId, title: "", order: it.order, createdAt: it.createdAt, trashedAt: it.trashedAt ?? now, purged: true } });
    if ((it.kind === "page" || it.kind === "note" || it.kind === "tile") && s.recs.has(contentId(x))) await write(contentId(x), { type: "content", content: { doc: { type: "doc", content: [{ type: "paragraph" }] } } });
  }
}
export async function emptyTrash() { for (const t of trashed()) await purgeItem(t.id); }
async function emptyOldTrash() {
  const cutoff = Date.now() - TRASH_DAYS * 86400000;
  for (const t of trashed()) if ((t.trashedAt ?? 0) < cutoff) await purgeItem(t.id);
}

/** Every checklist item in every page, in page order. `index` counts all checklist items in that page. */
export interface Todo { pageId: string; index: number; text: string; checked: boolean; due?: string }
export function todos(state = s): Todo[] {
  const out: Todo[] = [];
  for (const p of items(state)) {
    if ((p.kind !== "page" && p.kind !== "note" && p.kind !== "tile") || !isShown(p.id, state)) continue;
    const doc = pageDoc(p.id, state);
    let index = 0;
    const walk = (n: DocJSON) => {
      if (n.type === "taskItem") {
        const first = n.content?.find((c) => c.type === "paragraph");
        const text = first ? textOf(first) : "";
        let due: string | undefined;
        const findDate = (d: DocJSON) => { if (!due && d.type === "dateChip") due = d.attrs?.date as string; d.content?.forEach(findDate); };
        if (first) findDate(first);
        out.push({ pageId: p.id, index: index++, text, checked: !!n.attrs?.checked, due });
      }
      n.content?.forEach(walk);
    };
    walk(doc);
  }
  return out;
}
/** The first line of text in a page or note (sticky notes have no title of their own). */
export function docTitle(id: string, state = s): string {
  const doc = pageDoc(id, state);
  for (const b of doc.content ?? []) { const t = textOf(b).trim(); if (t) return t; }
  return "";
}
const textOf = (n: DocJSON): string => (n.text ?? "") + (n.content?.map(textOf).join("") ?? "");

/** Tick or untick one checklist item from outside its page (the To-do view). */
export async function setTodoChecked(pageId: string, index: number, checked: boolean) {
  const doc: DocJSON = JSON.parse(JSON.stringify(pageDoc(pageId)));
  let i = 0, hit = false;
  const walk = (n: DocJSON) => {
    if (n.type === "taskItem") { if (i++ === index) { n.attrs = { ...n.attrs, checked }; hit = true; } }
    n.content?.forEach(walk);
  };
  walk(doc);
  if (hit) await setPageDoc(pageId, doc);
}

/** Records waiting to upload, as the pages and notebooks they belong to. */
export function unsyncedItems(state = s): ItemRow[] {
  const seen = new Set<string>();
  for (const id of state.unsynced) {
    let itemId = id.startsWith("c_") ? id.slice(2) : id;
    let it = getItem(itemId, state);
    if ((it?.kind === "note" || it?.kind === "tile") && it.parentId) { itemId = it.parentId; it = getItem(itemId, state); } // a note or tile shows as its page
    if (it && !it.purged) seen.add(itemId);
  }
  return [...seen].map((id) => getItem(id, state)!).filter(Boolean);
}

/** Back (-1) or forward (+1) through the pages opened this session; skips ones deleted since. */
export function goHistory(step: -1 | 1) {
  let i = s.histIndex + step;
  while (i >= 0 && i < s.history.length && !isAlive(s.history[i])) i += step;
  if (i < 0 || i >= s.history.length) return;
  set({ histIndex: i });
  openPage(s.history[i], true, true);
}
export const canGo = (step: -1 | 1, state = s) => {
  for (let i = state.histIndex + step; i >= 0 && i < state.history.length; i += step) if (isAlive(state.history[i], state)) return true;
  return false;
};

/* ---------------- search ---------------- */

export interface Hit { item: ItemRow; open: string; title: string; snippet: [string, string, string] | null; score: number }
/** Fold case and accents so "cafe" finds "Café". */
const fold = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Search titles and text of pages, sticky notes and canvas tiles, and names of notebooks and sections.
 *  Every word typed must appear; title matches rank first, then the most recently edited. */
export function search(query: string, state = s): Hit[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const out: Hit[] = [];
  for (const it of items(state)) {
    if (it.purged || it.kind === "template" || !isShown(it.id, state)) continue;
    const isText = it.kind === "page" || it.kind === "note" || it.kind === "tile";
    const body = isText ? pageText2(it.id, state) : "";
    const title = it.kind === "note" ? "" : it.title;
    const ft = fold(title), fb = fold(body);
    if (!words.every((w) => ft.includes(w) || fb.includes(w))) continue;
    let score = words.filter((w) => ft.includes(w)).length * 10 + (ft.startsWith(words[0]) ? 5 : 0);
    if (it.kind === "notebook" || it.kind === "section") score += 3;
    let snippet: Hit["snippet"] = null;
    const at = words.map((w) => fb.indexOf(w)).filter((i) => i >= 0).sort((a, b) => a - b)[0];
    if (at !== undefined) {
      const w = words.find((x) => fb.indexOf(x) === at)!;
      const from = Math.max(0, at - 50), to = Math.min(body.length, at + w.length + 70);
      snippet = [(from > 0 ? "…" : "") + body.slice(from, at), body.slice(at, at + w.length), body.slice(at + w.length, to) + (to < body.length ? "…" : "")];
    }
    const open = it.kind === "note" || it.kind === "tile" ? it.parentId! : it.id;
    const shown = it.kind === "note" ? (docTitle(it.id, state).slice(0, 60) || "Untitled note") : it.title || (it.kind === "tile" ? docTitle(it.id, state).slice(0, 60) || "Untitled tile" : "Untitled");
    out.push({ item: it, open, title: shown, snippet, score: score + editedAt(it.id, state) / 1e13 });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 60);
}
/** All the text of a page, note or tile on one line (for search). */
function pageText2(id: string, state = s) {
  const parts: string[] = [];
  const walk = (n: DocJSON) => { if (n.text) parts.push(n.text); n.content?.forEach((c) => { walk(c); if (c.type !== "text" && c.type !== "hardBreak") parts.push(" "); }); };
  walk(pageDoc(id, state));
  return parts.join("").replace(/\s+/g, " ").trim();
}
export const setFind = (find: State["find"]) => set({ find });

/* ---------------- images ---------------- */

/** Save a (shrunk) picture as its own encrypted record; returns its id for the page to point at. */
export async function saveImage(image: { mime: string; data: string; w: number; h: number }) {
  const id = `img_${newId()}`;
  await write(id, { type: "image", image });
  return id;
}
const urls = new Map<string, string>();
/** A displayable URL for a saved picture (made once, then reused). Null until the record has arrived. */
export function imageUrl(id: string, state = s): string | null {
  const hit = urls.get(id);
  if (hit) return hit;
  const r = state.recs.get(id);
  if (!r || r.data.type !== "image" || !r.data.image.data) return null;
  const bin = atob(r.data.image.data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([bytes], { type: r.data.image.mime }));
  urls.set(id, url);
  return url;
}
export function imageInfo(id: string, state = s) {
  const r = state.recs.get(id);
  return r && r.data.type === "image" ? { mime: r.data.image.mime, w: r.data.image.w, h: r.data.image.h } : null;
}

/* ---------------- picture cleanup ---------------- */

const IMG_RE = /img_[A-Za-z0-9_-]+/g;
/** Pictures nothing points at any more: not in a page, note, tile, template, cover, or a page version you could restore.
 *  Pictures added in the last two days are left alone (another device may still be sending the page that uses them). */
export function unusedImages(state = s): { id: string; bytes: number }[] {
  const used = new Set<string>();
  const alive = (pageId: string) => { const it = getItem(pageId, state); return !!it && !it.purged; };
  for (const r of state.recs.values()) {
    const d = r.data;
    if (d.type === "image") continue;
    if (d.type === "item") { if (!d.item.purged) for (const m of JSON.stringify(d.item).match(IMG_RE) ?? []) used.add(m); continue; }
    if (d.type === "content") { if (alive(r.id.slice(2))) for (const m of JSON.stringify(d.content).match(IMG_RE) ?? []) used.add(m); continue; }
    if (d.type === "history") { if (alive(d.of.slice(2))) for (const m of JSON.stringify(d.data).match(IMG_RE) ?? []) used.add(m); continue; }
    for (const m of JSON.stringify(d).match(IMG_RE) ?? []) used.add(m);
  }
  const recent = Date.now() - 2 * 86400000;
  const out: { id: string; bytes: number }[] = [];
  for (const r of state.recs.values()) {
    if (r.data.type !== "image" || !r.data.image.data || used.has(r.id) || r.updatedAt > recent) continue;
    out.push({ id: r.id, bytes: Math.round((r.data.image.data.length * 3) / 4) });
  }
  return out;
}
/** Remove pictures for good. Each becomes a tiny empty marker, so your other devices remove it too. */
export async function removeImages(ids: string[]) {
  for (const id of ids) {
    const u = urls.get(id);
    if (u) { URL.revokeObjectURL(u); urls.delete(id); }
    await write(id, { type: "image", image: { mime: "", data: "", w: 0, h: 0 } });
  }
}

export function openView(view: View | null) {
  set({ view });
}

export async function saveTileDefaults(tileDefaults: SharedState["tileDefaults"]) {
  await write(STATE_ID, { type: "state", state: { ...sharedState(), tileDefaults } });
}

/** Save part of the shared (synced) state: scratchpad, world clocks… */
export async function saveShared(patch: Partial<SharedState>) {
  await write(STATE_ID, { type: "state", state: { ...sharedState(), ...patch } });
}

/* ---------------- extras: quick tasks and the summary ---------------- */

/** Add a task to the "Tasks" page of a section (made if there isn't one yet). Returns the page id. */
export async function addTask(sectionId: string, text: string) {
  let page = children(sectionId, "page").find((p) => p.title.trim().toLowerCase() === "tasks" && (p.layout ?? "flowing") === "flowing");
  const id = page?.id ?? (await createItem("page", sectionId, "Tasks", { layout: "flowing" }));
  const doc: DocJSON = page ? JSON.parse(JSON.stringify(pageDoc(id))) : { type: "doc", content: [] };
  const item: DocJSON = { type: "taskItem", attrs: { checked: false }, content: [{ type: "paragraph", content: [{ type: "text", text }] }] };
  const blocks = (doc.content ??= []);
  while (blocks.length && blocks[blocks.length - 1].type === "paragraph" && !blocks[blocks.length - 1].content?.length) blocks.pop();
  const last = blocks[blocks.length - 1];
  if (last?.type === "taskList") (last.content ??= []).push(item);
  else blocks.push({ type: "taskList", content: [item] });
  blocks.push({ type: "paragraph" });
  await setPageDoc(id, doc);
  page = getItem(id);
  return id;
}

const spaced = (n: DocJSON): string => (n.text ?? "") + " " + (n.content?.map(spaced).join(" ") ?? "");
const words = (doc: DocJSON) => (spaced(doc).match(/\S+/g) ?? []).length;
export interface Change { page: ItemRow; at: number; device: string; what: string }
/** Pages changed since `from` (and before `to`): when, on which device, and roughly what changed. Notes and tiles count for their page. */
export function changes(from: number, to = Infinity, state = s): Change[] {
  const latest = new Map<string, { at: number; device: string; parts: Set<string> }>();
  for (const it of items(state)) {
    if (!isShown(it.id, state) || it.kind === "template") continue;
    if (it.kind !== "page" && it.kind !== "note" && it.kind !== "tile") continue;
    const at = editedAt(it.id, state);
    if (at < from || at >= to) continue;
    const pageId = it.kind === "page" ? it.id : it.parentId;
    const page = getItem(pageId, state);
    if (!page || page.kind !== "page" || !isShown(page.id, state)) continue;
    const rec = state.recs.get(contentId(it.id)) ?? state.recs.get(it.id);
    const cur = latest.get(page.id) ?? { at: 0, device: "", parts: new Set<string>() };
    if (at > cur.at) { cur.at = at; cur.device = rec?.device ?? ""; }
    if (it.kind !== "page") cur.parts.add(it.kind);
    latest.set(page.id, cur);
  }
  const out: Change[] = [];
  for (const [id, c] of latest) {
    const page = getItem(id, state)!;
    let what: string;
    if (page.createdAt >= from) what = "New page";
    else if (c.parts.size) what = c.parts.has("note") ? "Sticky notes changed" : "Tiles changed";
    else {
      const before = history(id, state).filter((h) => !h.conflict && h.at < from).sort((a, b) => b.at - a.at)[0];
      const now = words(pageDoc(id, state));
      if (!before) what = "Edited";
      else {
        const d = now - words(before.doc);
        what = d > 0 ? `+${d} word${d === 1 ? "" : "s"}` : d < 0 ? `${d} word${d === -1 ? "" : "s"}`.replace("-", "−") : "Edited (same length)";
      }
    }
    out.push({ page, at: c.at, device: deviceName(c.device), what });
  }
  return out.sort((a, b) => b.at - a.at);
}

export async function saveSwatches(swatches: string[]) {
  await write(STATE_ID, { type: "state", state: { ...sharedState(), swatches } });
}

export async function setPageText(pageId: string, text: string) {
  const content: Content = { text };
  await write(contentId(pageId), { type: "content", content });
}

async function seedFirstNotebook() {
  // Records written before the app opens: build them directly.
  const nb = newId(), sec = newId(), pg = newId(), now = Date.now();
  const recs: [string, RecordData][] = [
    [nb, { type: "item", item: { kind: "notebook", parentId: null, title: "My notebook", color: "#B4637A", order: 1, createdAt: now } }],
    [sec, { type: "item", item: { kind: "section", parentId: nb, title: "Notes", color: "0", order: 1, createdAt: now } }],
    [pg, { type: "item", item: { kind: "page", parentId: sec, title: "Welcome to My Folio", layout: "flowing", order: 1, createdAt: now } }],
    [contentId(pg), { type: "content", content: { text: "This is your first page. Notebooks are on the left, sections are the colored tabs, and pages are on the right.\n\nPin or hide either side panel with the buttons at its top, or press Ctrl+\\ for the left one and Ctrl+] for the right one." } }],
    [STATE_ID, { type: "state", state: { lastOpened: { pageId: pg, at: now }, recent: [{ pageId: pg, at: now }] } }]
  ];
  for (const [id, data] of recs) {
    await local.put({ id, updatedAt: now, device: DEVICE, env: await encryptJson(dek!, data), dirty: true });
  }
}

/* ---------------- navigation ---------------- */

export function openPage(pageId: string, byUser = true, fromHistory = false) {
  const page = getItem(pageId);
  if (!page || page.kind !== "page") return;
  const sec = sectionOf(page);
  let { history, histIndex } = s;
  if (!fromHistory && history[histIndex] !== pageId) {
    history = [...history.slice(0, histIndex + 1), pageId].slice(-100);
    histIndex = history.length - 1;
  }
  set({ nav: { pageId, sectionId: sec?.id ?? null, notebookId: sec?.parentId ?? null }, view: null, history, histIndex });
  if (byUser) {
    navigatedSinceLaunch = true;
    const st = sharedState();
    if (st.lastOpened?.pageId === pageId) return;
    const now = Date.now();
    const recent = [{ pageId, at: now }, ...st.recent.filter((r) => r.pageId !== pageId)].slice(0, 10);
    void write(STATE_ID, { type: "state", state: { ...st, lastOpened: { pageId, at: now }, recent } });
  }
}

export function openSection(sectionId: string, byUser = true) {
  const sec = getItem(sectionId);
  if (!sec) return;
  if (byUser) navigatedSinceLaunch = true;
  const first = children(sectionId, "page")[0];
  if (first) return openPage(first.id, byUser);
  set({ nav: { notebookId: sec.parentId, sectionId, pageId: null }, view: null });
}

export function openNotebook(notebookId: string) {
  navigatedSinceLaunch = true;
  const recent = sharedState().recent.find((r) => { const p = getItem(r.pageId); return p && isAlive(p.id) && sectionOf(p)?.parentId === notebookId; });
  if (recent) return openPage(recent.pageId);
  const first = children(notebookId, "section")[0];
  if (first) return openSection(first.id);
  set({ nav: { notebookId, sectionId: null, pageId: null }, view: null });
}

function restoreLastOpened() {
  // A link like …/#p=<page id> (Open in new window) opens that page.
  const m = location.hash.match(/^#p=([\w-]+)/);
  if (m && isAlive(m[1]) && getItem(m[1])?.kind === "page") { openPage(m[1], false); return; }
  const last = sharedState().lastOpened;
  const target = last && isAlive(last.pageId) ? last.pageId : sharedState().recent.find((r) => isAlive(r.pageId))?.pageId;
  if (target) return openPage(target, false);
  fixNav();
}

/** After deletes or remote changes, make sure navigation still points at something that exists. */
export function fixNav() {
  const { notebookId, sectionId, pageId } = s.nav;
  if (pageId && isAlive(pageId)) return;
  if (sectionId && isAlive(sectionId)) { const p = children(sectionId, "page")[0]; return set({ nav: { notebookId, sectionId, pageId: p?.id ?? null } }); }
  if (notebookId && isAlive(notebookId)) { const sec = children(notebookId, "section")[0]; if (sec) return openSection(sec.id, false); return set({ nav: { notebookId, sectionId: null, pageId: null } }); }
  const nb = children(null, "notebook")[0];
  if (nb) { const sec = children(nb.id, "section")[0]; if (sec) return openSection(sec.id, false); return set({ nav: { notebookId: nb.id, sectionId: null, pageId: null } }); }
  set({ nav: { notebookId: null, sectionId: null, pageId: null } });
}
