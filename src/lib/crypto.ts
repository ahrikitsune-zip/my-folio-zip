// End-to-end encryption for My Folio.
//
// A random 256-bit data key (DEK, AES-GCM) encrypts every record. The DEK is
// never stored in the clear: the vault keeps two wrapped copies of it, one
// wrapped with a key derived from the passphrase and one wrapped with a key
// derived from the recovery code (both PBKDF2-SHA256). The vault itself holds
// no note content, so it can sit next to the encrypted files in Google Drive.

const TE = new TextEncoder();
const TD = new TextDecoder();
const ITERATIONS = 600_000;

export interface Wrapped { salt: string; iv: string; ct: string; iter: number }
export interface Vault {
  v: 1;
  vaultId: string;
  created: number;
  byPassphrase: Wrapped;
  byRecovery: Wrapped;
  check: { iv: string; ct: string };
}
export interface Envelope { iv: string; ct: string }

export const b64 = (buf: ArrayBuffer | Uint8Array) => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
};
export const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const rand = (n: number) => crypto.getRandomValues(new Uint8Array(n));

async function deriveKek(secret: string, salt: Uint8Array, iter: number) {
  const base = await crypto.subtle.importKey("raw", TE.encode(secret.normalize("NFC")), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: iter },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["wrapKey", "unwrapKey"]
  );
}

async function wrap(dek: CryptoKey, secret: string): Promise<Wrapped> {
  const salt = rand(16), iv = rand(12);
  const kek = await deriveKek(secret, salt, ITERATIONS);
  const ct = await crypto.subtle.wrapKey("raw", dek, kek, { name: "AES-GCM", iv });
  return { salt: b64(salt), iv: b64(iv), ct: b64(ct), iter: ITERATIONS };
}

async function unwrap(w: Wrapped, secret: string): Promise<CryptoKey> {
  const kek = await deriveKek(secret, unb64(w.salt), w.iter);
  // Not extractable: once unlocked, the key can be used but never read back out.
  return crypto.subtle.unwrapKey("raw", unb64(w.ct), kek, { name: "AES-GCM", iv: unb64(w.iv) },
    { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

/** Recovery code: 24 characters from an unambiguous alphabet, grouped in fours. */
export function makeRecoveryCode() {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = rand(24);
  let out = "";
  for (let i = 0; i < 24; i++) out += alphabet[bytes[i] % alphabet.length];
  return out.match(/.{4}/g)!.join("-");
}
export const normalizeRecovery = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "").match(/.{1,4}/g)?.join("-") ?? "";

export async function createVault(passphrase: string) {
  const extractable = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
  const recovery = makeRecoveryCode();
  const [byPassphrase, byRecovery] = await Promise.all([wrap(extractable, passphrase), wrap(extractable, recovery)]);
  const checkIv = rand(12);
  const check = { iv: b64(checkIv), ct: b64(await crypto.subtle.encrypt({ name: "AES-GCM", iv: checkIv }, extractable, TE.encode("folio"))) };
  const vault: Vault = { v: 1, vaultId: crypto.randomUUID(), created: Date.now(), byPassphrase, byRecovery, check };
  // Re-import as non-extractable for day-to-day use.
  const dek = await unwrap(byPassphrase, passphrase);
  return { vault, dek, recovery };
}

/** Unlock with the passphrase, or with the recovery code when `useRecovery` is set. */
export async function unlockVault(vault: Vault, secret: string, useRecovery = false): Promise<CryptoKey | null> {
  try {
    const dek = await unwrap(useRecovery ? vault.byRecovery : vault.byPassphrase, useRecovery ? normalizeRecovery(secret) : secret);
    await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(vault.check.iv) }, dek, unb64(vault.check.ct));
    return dek;
  } catch {
    return null;
  }
}

/** After unlocking with the recovery code, set a new passphrase (needs an extractable copy of the key). */
export async function resetPassphrase(vault: Vault, recovery: string, newPassphrase: string): Promise<Vault | null> {
  try {
    const w = vault.byRecovery;
    const kek = await deriveKek(normalizeRecovery(recovery), unb64(w.salt), w.iter);
    const dek = await crypto.subtle.unwrapKey("raw", unb64(w.ct), kek, { name: "AES-GCM", iv: unb64(w.iv) },
      { name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
    return { ...vault, byPassphrase: await wrap(dek, newPassphrase) };
  } catch {
    return null;
  }
}

export async function encryptJson(dek: CryptoKey, obj: unknown): Promise<Envelope> {
  const iv = rand(12);
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, dek, TE.encode(JSON.stringify(obj)));
  return { iv: b64(iv), ct: b64(ct) };
}

export async function decryptJson<T>(dek: CryptoKey, env: Envelope): Promise<T> {
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(env.iv) }, dek, unb64(env.ct));
  return JSON.parse(TD.decode(pt)) as T;
}
