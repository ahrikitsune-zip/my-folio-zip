// Local storage on this device (IndexedDB). Records are stored encrypted, the
// same envelopes that go to Google Drive, so the notes are locked at rest too.
import { openDB, type IDBPDatabase } from "idb";
import type { Envelope, Vault } from "./crypto";

export interface LocalRec {
  id: string;
  updatedAt: number;
  device: string;
  env: Envelope;
  /** Changed here and not yet uploaded. */
  dirty: boolean;
  remoteId?: string;
  /** Drive's modifiedTime for our last upload or download of this file. */
  remoteModified?: string;
}

export interface DriveState {
  folderId?: string;
  vaultFileId?: string;
  /** Newest modifiedTime seen on Drive; the next pull asks for files changed after it. */
  cursor?: string;
  email?: string;
}

interface Schema {
  recs: { key: string; value: LocalRec };
  kv: { key: string; value: unknown };
}

let dbp: Promise<IDBPDatabase<Schema>> | null = null;
const db = () =>
  (dbp ??= openDB<Schema>("folio", 1, {
    upgrade(d) {
      d.createObjectStore("recs", { keyPath: "id" });
      d.createObjectStore("kv");
    }
  }));

export const local = {
  async all() { return (await db()).getAll("recs"); },
  async get(id: string) { return (await db()).get("recs", id); },
  async put(r: LocalRec) { await (await db()).put("recs", r); },
  async putMany(rs: LocalRec[]) {
    const tx = (await db()).transaction("recs", "readwrite");
    await Promise.all([...rs.map((r) => tx.store.put(r)), tx.done]);
  },
  async dirty() { return (await this.all()).filter((r) => r.dirty); },
  async clear() { const d = await db(); await d.clear("recs"); await d.clear("kv"); },

  async getVault() { return (await (await db()).get("kv", "vault")) as Vault | undefined; },
  async setVault(v: Vault) { await (await db()).put("kv", v, "vault"); },
  /** The unlocked key, kept only when "remember on this device" is on. Non-extractable. */
  async getKey() { return (await (await db()).get("kv", "dek")) as CryptoKey | undefined; },
  async setKey(k: CryptoKey | null) { const d = await db(); if (k) await d.put("kv", k, "dek"); else await d.delete("kv", "dek"); },
  async getDrive() { return ((await (await db()).get("kv", "drive")) as DriveState | undefined) ?? {}; },
  async setDrive(s: DriveState) { await (await db()).put("kv", s, "drive"); },
  async getMode() { return (await (await db()).get("kv", "mode")) as "drive" | "local" | undefined; },
  async setMode(m: "drive" | "local") { await (await db()).put("kv", m, "mode"); }
};

export function deviceId() {
  let d = localStorage.getItem("folio.device");
  if (!d) { d = crypto.randomUUID().slice(0, 8); localStorage.setItem("folio.device", d); }
  return d;
}
