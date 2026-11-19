// Sync between this device (IndexedDB) and a remote folder (Google Drive).
//
// One file per record, named "<id>.json", holding an encrypted envelope plus
// the record's updatedAt/device in the clear so merges need no decryption.
// A sync = pull (files changed since the cursor) then push (local dirty
// records). The newer edit wins; a local unsynced edit that loses is handed to
// onConflict so it can be kept in page history instead of disappearing.
import { wins } from "./model";
import type { LocalRec } from "./db";
import type { Envelope } from "./crypto";

export interface RemoteFile { remoteId: string; name: string; modified: string }
export interface Remote {
  list(since?: string): Promise<RemoteFile[]>;
  read(remoteId: string): Promise<string>;
  create(name: string, body: string): Promise<RemoteFile>;
  update(remoteId: string, body: string): Promise<RemoteFile>;
}
export interface LocalStore {
  get(id: string): Promise<(LocalRec & { remoteModified?: string }) | undefined>;
  put(r: LocalRec & { remoteModified?: string }): Promise<void>;
  dirty(): Promise<LocalRec[]>;
}
interface FileBody { v: 1; id: string; updatedAt: number; device: string; env: Envelope }

const OVERLAP_MS = 5000; // re-check a few seconds before the cursor: Drive timestamps can arrive out of order

export interface SyncResult { pulled: string[]; pushed: number; cursor?: string }

export async function syncOnce(
  remote: Remote,
  store: LocalStore,
  cursor: string | undefined,
  onConflict?: (loser: LocalRec) => void
): Promise<SyncResult> {
  const pulled: string[] = [];
  const since = cursor ? new Date(Date.parse(cursor) - OVERLAP_MS).toISOString() : undefined;
  const files = await remote.list(since);
  let newCursor = cursor;

  // If two files exist for one id (two devices created it at the same moment), the newest file is the one we keep.
  const byId = new Map<string, RemoteFile>();
  for (const f of files) {
    if (!f.name.endsWith(".json")) continue;
    const id = f.name.slice(0, -5);
    const prev = byId.get(id);
    if (!prev || f.modified > prev.modified) byId.set(id, f);
    if (!newCursor || f.modified > newCursor) newCursor = f.modified;
  }

  for (const [id, f] of byId) {
    const mine = await store.get(id);
    if (mine && mine.remoteId === f.remoteId && mine.remoteModified === f.modified) continue; // our own upload
    let body: FileBody;
    try { body = JSON.parse(await remote.read(f.remoteId)); } catch { continue; }
    if (body.id !== id) continue;
    if (!mine || wins(body, mine)) {
      if (mine?.dirty && onConflict) onConflict(mine);
      await store.put({ id, updatedAt: body.updatedAt, device: body.device, env: body.env, dirty: false, remoteId: f.remoteId, remoteModified: f.modified });
      pulled.push(id);
    } else if (mine.remoteId !== f.remoteId) {
      // Ours is newer: adopt the existing file so the push updates it instead of creating a duplicate.
      await store.put({ ...mine, remoteId: f.remoteId, dirty: true });
    }
  }

  let pushed = 0;
  for (const r of await store.dirty()) {
    const body = JSON.stringify({ v: 1, id: r.id, updatedAt: r.updatedAt, device: r.device, env: r.env } satisfies FileBody);
    const res = r.remoteId ? await remote.update(r.remoteId, body) : await remote.create(`${r.id}.json`, body);
    const now = await store.get(r.id);
    // Only clear "dirty" if nothing changed locally while the upload was in flight.
    const still = !!now && now.updatedAt === r.updatedAt && now.device === r.device;
    await store.put({ ...(now ?? r), remoteId: res.remoteId, remoteModified: res.modified, dirty: still ? false : true });
    if (!newCursor || res.modified > newCursor) newCursor = res.modified;
    pushed++;
  }
  return { pulled, pushed, cursor: newCursor };
}
