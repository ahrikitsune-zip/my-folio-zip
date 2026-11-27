// Screens before the notes: welcome, create a passphrase, recovery code, unlock.
import { useState, type FormEvent, type ReactNode } from "react";
import { chooseLocal, connectDrive, createNew, finishRecovery, getState, startOver, unlock, useApp } from "../lib/store";
import { clientId, setClientId } from "../lib/drive";
import { Logo } from "./icons";

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="gate">
      <div className="gate-card">
        <Logo size={40} />
        <h1>{title}</h1>
        {children}
      </div>
    </main>
  );
}

export function Welcome() {
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [showId, setShowId] = useState(!clientId());
  const [id, setId] = useState(clientId());
  const go = async () => {
    setErr(""); setBusy(true);
    try { if (id !== clientId()) setClientId(id); await connectDrive(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Card title="Welcome to My Folio">
      <p>Notebooks, sections and pages, locked with your passphrase and synced through your own Google Drive.</p>
      {err && <p className="err" role="alert">{err}</p>}
      {showId && (
        <label className="fld">Google client ID
          <input aria-label="Google client ID" aria-describedby="cid-hint" value={id} onChange={(e) => setId(e.target.value)} placeholder="1234-abc.apps.googleusercontent.com" spellCheck={false} />
          <span id="cid-hint" className="hint">Needed once so My Folio can use Google sign-in. See the setup steps in the plan.</span>
        </label>
      )}
      <button className="btn primary wide" onClick={go} disabled={busy || !id.trim()}>{busy ? "Connecting…" : "Sign in with Google"}</button>
      <button className="btn wide" onClick={chooseLocal} disabled={busy}>Use on this device only for now</button>
      {!showId && <button className="linkbtn" onClick={() => setShowId(true)}>Change Google client ID</button>}
      <p className="foot">My Folio only sees the files it creates, in one “My Folio” folder. Everything there is encrypted before it leaves this device.</p>
    </Card>
  );
}

export function CreatePassphrase() {
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const tooShort = a.length > 0 && a.length < 8;
  const mismatch = b.length > 0 && a !== b;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (a.length < 8 || a !== b) return;
    setBusy(true);
    await createNew(a, remember);
  };
  return (
    <Card title="Choose a passphrase">
      <p>It locks your notes. Nobody can open them without it, not even with access to your Google account.</p>
      <form onSubmit={submit}>
        <label className="fld">Passphrase
          <input type="password" aria-label="Passphrase" aria-describedby="pp-hint" autoFocus autoComplete="new-password" value={a} onChange={(e) => setA(e.target.value)} />
          <span id="pp-hint" className={tooShort ? "hint bad" : "hint"}>At least 8 characters. A short sentence is easy to remember.</span>
        </label>
        <label className="fld">Type it again
          <input type="password" aria-label="Type it again" autoComplete="new-password" value={b} onChange={(e) => setB(e.target.value)} />
          {mismatch && <span className="hint bad">Doesn't match yet.</span>}
        </label>
        <Remember on={remember} set={setRemember} />
        <button className="btn primary wide" disabled={busy || a.length < 8 || a !== b}>{busy ? "Locking…" : "Create"}</button>
      </form>
      <button className="linkbtn" onClick={startOver}>Back</button>
    </Card>
  );
}

export function ShowRecovery() {
  const { newRecovery } = useApp();
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  return (
    <Card title="Save your recovery code">
      <p>If you ever forget your passphrase, this code is the only way back in. Keep it somewhere safe, outside My Folio.</p>
      <div className="rcode" aria-label="Recovery code">{newRecovery}</div>
      <button className="btn wide" onClick={async () => { try { await navigator.clipboard.writeText(newRecovery ?? ""); setCopied(true); } catch { /* ignore */ } }}>{copied ? "Copied" : "Copy code"}</button>
      <label className="chk"><input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} /> <b>I saved it somewhere safe</b></label>
      <button className="btn primary wide" disabled={!saved} onClick={() => void finishRecovery()}>Open My Folio</button>
    </Card>
  );
}

export function Unlock() {
  const { phase, sync } = useApp();
  const [secret, setSecret] = useState("");
  const [useRecovery, setUseRecovery] = useState(false);
  const [remember, setRemember] = useState(true);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const fromDrive = phase === "remoteUnlock";
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr("");
    const ok = await unlock(secret, useRecovery, remember);
    if (!ok) { setErr(useRecovery ? "That recovery code doesn't match." : "That passphrase doesn't match."); setBusy(false); }
  };
  return (
    <Card title={fromDrive ? "Your notes are in Drive" : "My Folio is locked"}>
      <p>{fromDrive ? `Found your My Folio notes${sync.email ? ` in ${sync.email}` : ""}. Enter your passphrase to open them on this device.` : "Enter your passphrase to open your notes."}</p>
      {err && <p className="err" role="alert">{err}</p>}
      <form onSubmit={submit}>
        <label className="fld">{useRecovery ? "Recovery code" : "Passphrase"}
          <input aria-label={useRecovery ? "Recovery code" : "Passphrase"} type={useRecovery ? "text" : "password"} autoFocus autoComplete={useRecovery ? "off" : "current-password"} className={useRecovery ? "mono" : ""}
            value={secret} onChange={(e) => setSecret(e.target.value)} />
        </label>
        <Remember on={remember} set={setRemember} />
        <button className="btn primary wide" disabled={busy || !secret}>{busy ? "Unlocking…" : "Unlock"}</button>
      </form>
      <button className="linkbtn" onClick={() => { setUseRecovery(!useRecovery); setSecret(""); setErr(""); }}>
        {useRecovery ? "Use my passphrase instead" : "Forgot it? Use the recovery code"}
      </button>
      {fromDrive && <button className="linkbtn" onClick={startOver}>Back</button>}
      {getState().phase === "locked" && <p className="foot">Locking happens when you choose Lock, or when “remember” is off and My Folio is closed.</p>}
    </Card>
  );
}

function Remember({ on, set }: { on: boolean; set: (v: boolean) => void }) {
  return (
    <label className="chk">
      <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} />
      <b>Remember on this device</b>
      <span>Turn off on a shared computer: My Folio will ask for the passphrase each time.</span>
    </label>
  );
}
