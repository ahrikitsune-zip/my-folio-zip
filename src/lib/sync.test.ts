import { describe, expect, it } from "vitest";
import { syncOnce, type Remote, type RemoteFile, type LocalStore } from "./sync";
import type { LocalRec } from "./db";

// In-memory stand-in for Google Drive, with a server clock like Drive's modifiedTime.
class FakeDrive implements Remote {
  files = new Map<string, { name: string; body: string; modified: string }>();
  private t = Date.parse("2026-11-19T10:00:00Z");
  private n = 0;
  private tick() { this.t += 1000; return new Date(this.t).toISOString(); }
  async list(since?: string) {
    return [...this.files].filter(([, f]) => !since || f.modified > since).map(([remoteId, f]): RemoteFile => ({ remoteId, name: f.name, modified: f.modified }));
  }
  async read(id: string) { return this.files.get(id)!.body; }
  async create(name: string, body: string) {
    const id = `f${++this.n}`, modified = this.tick();
    this.files.set(id, { name, body, modified });
    return { remoteId: id, name, modified };
  }
  async update(id: string, body: string) {
    const f = this.files.get(id)!, modified = this.tick();
    this.files.set(id, { ...f, body, modified });
    return { remoteId: id, name: f.name, modified };
  }
}

class MemStore implements LocalStore {
  m = new Map<string, LocalRec>();
  async get(id: string) { return this.m.get(id); }
  async put(r: LocalRec) { this.m.set(r.id, { ...r }); }
  async dirty() { return [...this.m.values()].filter((r) => r.dirty); }
  edit(id: string, text: string, at: number, device: string) {
    const prev = this.m.get(id);
    this.m.set(id, { ...(prev ?? {}), id, updatedAt: at, device, env: { iv: "x", ct: text }, dirty: true } as LocalRec);
  }
}

describe("syncOnce", () => {
  it("copies a new record from one device to another", async () => {
    const drive = new FakeDrive(), phone = new MemStore(), laptop = new MemStore();
    phone.edit("p1", "hello", 100, "phone");
    const a = await syncOnce(drive, phone, undefined);
    expect(a.pushed).toBe(1);
    const b = await syncOnce(drive, laptop, undefined);
    expect(b.pulled).toEqual(["p1"]);
    expect(laptop.m.get("p1")!.env.ct).toBe("hello");
    expect(laptop.m.get("p1")!.dirty).toBe(false);
  });

  it("updates the same file instead of making duplicates", async () => {
    const drive = new FakeDrive(), phone = new MemStore(), laptop = new MemStore();
    phone.edit("p1", "v1", 100, "phone");
    let cp = (await syncOnce(drive, phone, undefined)).cursor;
    let cl = (await syncOnce(drive, laptop, undefined)).cursor;
    laptop.edit("p1", "v2", 200, "laptop");
    cl = (await syncOnce(drive, laptop, cl)).cursor;
    cp = (await syncOnce(drive, phone, cp)).cursor;
    expect(drive.files.size).toBe(1);
    expect(phone.m.get("p1")!.env.ct).toBe("v2");
    // a sync with nothing new pulls nothing
    expect((await syncOnce(drive, phone, cp)).pulled).toEqual([]);
  });

  it("newer edit wins when both devices changed offline, and the loser is reported", async () => {
    const drive = new FakeDrive(), phone = new MemStore(), laptop = new MemStore();
    phone.edit("p1", "base", 100, "phone");
    const cp = (await syncOnce(drive, phone, undefined)).cursor;
    const cl = (await syncOnce(drive, laptop, undefined)).cursor;
    phone.edit("p1", "phone edit", 300, "phone");
    laptop.edit("p1", "laptop edit", 200, "laptop");
    await syncOnce(drive, phone, cp);
    const losers: LocalRec[] = [];
    await syncOnce(drive, laptop, cl, (l) => losers.push(l));
    expect(laptop.m.get("p1")!.env.ct).toBe("phone edit");
    expect(losers.map((l) => l.env.ct)).toEqual(["laptop edit"]);
  });

  it("keeps a newer local edit and pushes it over an older remote one", async () => {
    const drive = new FakeDrive(), phone = new MemStore(), laptop = new MemStore();
    phone.edit("p1", "old", 100, "phone");
    await syncOnce(drive, phone, undefined);
    laptop.edit("p1", "newer", 500, "laptop"); // laptop never saw the file before
    await syncOnce(drive, laptop, undefined);
    expect(drive.files.size).toBe(1);
    expect([...drive.files.values()][0].body).toContain("newer");
  });
});
