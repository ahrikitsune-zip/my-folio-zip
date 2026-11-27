// Google sign-in and the Google Drive side of sync.
//
// Uses Google Identity Services in the browser with the narrow "drive.file"
// scope: My Folio can only see files it created itself, inside one "My Folio"
// folder. Nothing else in your Drive is visible to it.
import type { Remote, RemoteFile } from "./sync";
import type { Vault } from "./crypto";

const SCOPES = "https://www.googleapis.com/auth/drive.file openid email";
const API = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3";
const FOLDER_MIME = "application/vnd.google-apps.folder";

/** My Folio's OAuth client (from the original Folio's Google Cloud project; reused here). Public by design: not a secret. */
const FOLIO_CLIENT_ID = "519751621764-mpflgofgvnrd0cee1qmb2avdn4gtot7o.apps.googleusercontent.com";
export const clientId = () =>
  localStorage.getItem("folio.clientId")?.trim() || (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) || FOLIO_CLIENT_ID;
export const setClientId = (id: string) => localStorage.setItem("folio.clientId", id.trim());

declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient(cfg: {
            client_id: string; scope: string; prompt?: string; login_hint?: string;
            callback: (r: { access_token?: string; expires_in?: number; error?: string }) => void;
            error_callback?: (e: { type: string }) => void;
          }): { requestAccessToken(o?: { prompt?: string; login_hint?: string }): void };
        };
      };
    };
  }
}

let gisLoading: Promise<void> | null = null;
function loadGis() {
  return (gisLoading ??= new Promise<void>((resolve, reject) => {
    if (window.google?.accounts) return resolve();
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => { gisLoading = null; reject(new Error("Could not reach Google sign-in.")); };
    document.head.appendChild(s);
  }));
}

export class AuthNeeded extends Error { constructor() { super("Google sign-in needed"); } }

let token: { value: string; exp: number } | null = (() => {
  try { const t = JSON.parse(sessionStorage.getItem("folio.token") || "null"); return t && t.exp > Date.now() ? t : null; } catch { return null; }
})();

export const hasToken = () => !!token && token.exp > Date.now() + 60_000;
export const signOutGoogle = () => { token = null; sessionStorage.removeItem("folio.token"); };

/** Must be called from a click or tap: it may open Google's sign-in popup. */
export async function signInGoogle(email?: string): Promise<void> {
  const id = clientId();
  if (!id) throw new Error("My Folio needs a Google client ID before it can sign in. Add it in Settings.");
  await loadGis();
  await new Promise<void>((resolve, reject) => {
    const client = window.google!.accounts.oauth2.initTokenClient({
      client_id: id,
      scope: SCOPES,
      login_hint: email,
      callback: (r) => {
        if (r.error || !r.access_token) return reject(new Error(r.error || "Sign-in was cancelled."));
        token = { value: r.access_token, exp: Date.now() + (r.expires_in ?? 3600) * 1000 };
        sessionStorage.setItem("folio.token", JSON.stringify(token));
        resolve();
      },
      error_callback: (e) => reject(new Error(e.type === "popup_closed" ? "Sign-in window was closed." : "Sign-in failed."))
    });
    client.requestAccessToken({ prompt: email ? "" : "consent", login_hint: email });
  });
}

async function call(url: string, init: RequestInit = {}): Promise<Response> {
  if (!hasToken()) throw new AuthNeeded();
  const res = await fetch(url, { ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${token!.value}` } });
  if (res.status === 401) { signOutGoogle(); throw new AuthNeeded(); }
  if (!res.ok) throw new Error(`Google Drive error ${res.status}`);
  return res;
}
const json = async <T>(url: string, init?: RequestInit) => (await call(url, init)).json() as Promise<T>;

export async function accountEmail(): Promise<string | undefined> {
  try { return (await json<{ email?: string }>("https://www.googleapis.com/oauth2/v3/userinfo")).email; } catch { return undefined; }
}

const q = (s: string) => encodeURIComponent(s);

export async function findOrCreateFolder(): Promise<string> {
  const found = await json<{ files: { id: string }[] }>(
    `${API}/files?q=${q(`name='My Folio' and mimeType='${FOLDER_MIME}' and 'root' in parents and trashed=false`)}&fields=files(id)&spaces=drive`
  );
  if (found.files[0]) return found.files[0].id;
  const made = await json<{ id: string }>(`${API}/files?fields=id`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "My Folio", mimeType: FOLDER_MIME, description: "Encrypted notes from the My Folio app. The files are unreadable without your passphrase." })
  });
  return made.id;
}

function multipart(meta: object, body: string) {
  const boundary = "folio" + Math.random().toString(36).slice(2);
  const payload = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${boundary}--`;
  return { body: payload, type: `multipart/related; boundary=${boundary}` };
}

interface DriveFile { id: string; name: string; modifiedTime: string }
const toRemote = (f: DriveFile): RemoteFile => ({ remoteId: f.id, name: f.name, modified: f.modifiedTime });

export class DriveRemote implements Remote {
  constructor(private folderId: string) {}

  async list(since?: string) {
    const out: RemoteFile[] = [];
    let pageToken = "";
    const filter = `'${this.folderId}' in parents and trashed=false and name != 'vault.json'` + (since ? ` and modifiedTime > '${since}'` : "");
    do {
      const r = await json<{ files: DriveFile[]; nextPageToken?: string }>(
        `${API}/files?q=${q(filter)}&fields=nextPageToken,files(id,name,modifiedTime)&pageSize=1000&orderBy=modifiedTime` + (pageToken ? `&pageToken=${pageToken}` : "")
      );
      out.push(...r.files.map(toRemote));
      pageToken = r.nextPageToken ?? "";
    } while (pageToken);
    return out;
  }
  async read(remoteId: string) { return (await call(`${API}/files/${remoteId}?alt=media`)).text(); }
  async create(name: string, body: string) {
    const m = multipart({ name, parents: [this.folderId], mimeType: "application/json" }, body);
    return toRemote(await json<DriveFile>(`${UPLOAD}/files?uploadType=multipart&fields=id,name,modifiedTime`, { method: "POST", headers: { "Content-Type": m.type }, body: m.body }));
  }
  async update(remoteId: string, body: string) {
    return toRemote(await json<DriveFile>(`${UPLOAD}/files/${remoteId}?uploadType=media&fields=id,name,modifiedTime`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body }));
  }

  async readVault(): Promise<{ vault: Vault; fileId: string } | null> {
    const r = await json<{ files: { id: string }[] }>(`${API}/files?q=${q(`'${this.folderId}' in parents and name='vault.json' and trashed=false`)}&fields=files(id)`);
    if (!r.files[0]) return null;
    return { vault: JSON.parse(await this.read(r.files[0].id)), fileId: r.files[0].id };
  }
  async writeVault(vault: Vault, fileId?: string) {
    const body = JSON.stringify(vault);
    return fileId ? (await this.update(fileId, body)).remoteId : (await this.create("vault.json", body)).remoteId;
  }
}
