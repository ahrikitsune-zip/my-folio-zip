import { useState } from "react";
import { connectDrive, lockNow, reconnect, syncNow, useApp } from "../lib/store";
import { clientId, setClientId } from "../lib/drive";
import { setPrefs, usePrefs } from "../lib/prefs";
import { THEMES } from "../lib/themes";
import { Icon } from "./icons";

export function Settings({ onClose }: { onClose: () => void }) {
  const prefs = usePrefs();
  const { sync } = useApp();
  const [id, setId] = useState(clientId());
  const [err, setErr] = useState("");
  const local = sync.status === "local";

  return (
    <div className="scrim" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }} onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
      <div className="modal settings" role="dialog" aria-modal="true" aria-label="Settings">
        <div className="row"><h3>Settings</h3><span className="sp" /><button className="ibtn" aria-label="Close settings" onClick={onClose} autoFocus>{Icon.close()}</button></div>

        <h4>Theme</h4>
        <div className="themes" role="radiogroup" aria-label="Theme">
          {THEMES.map((t) => (
            <button key={t.id} role="radio" aria-checked={prefs.themeId === t.id} className={`theme-card${prefs.themeId === t.id ? " on" : ""}`} onClick={() => setPrefs({ themeId: t.id })}>
              <span className="theme-prev" aria-hidden="true">
                <span style={{ background: t.light.bg }}><i style={{ background: t.light.accent }} />{t.sections.light.map((c) => <b key={c} style={{ background: c }} />)}</span>
                <span style={{ background: t.dark.bg }}><i style={{ background: t.dark.accent }} />{t.sections.dark.map((c) => <b key={c} style={{ background: c }} />)}</span>
              </span>
              <span className="theme-name">{t.name}{t.id === THEMES[0].id && <em> · default</em>}</span>
            </button>
          ))}
        </div>

        <h4>Light or dark</h4>
        <div className="seg" role="radiogroup" aria-label="Light or dark">
          {(["system", "light", "dark"] as const).map((t) => (
            <button key={t} role="radio" aria-checked={prefs.theme === t} className={prefs.theme === t ? "on" : ""} onClick={() => setPrefs({ theme: t })}>
              {t === "system" ? "Match device" : t === "light" ? "Light" : "Dark"}
            </button>
          ))}
        </div>
        <h4>Page width</h4>
        <div className="seg" role="radiogroup" aria-label="Page width">
          {(["comfortable", "wide", "full"] as const).map((w) => (
            <button key={w} role="radio" aria-checked={prefs.pageWidth === w} className={prefs.pageWidth === w ? "on" : ""} onClick={() => setPrefs({ pageWidth: w })}>
              {w === "comfortable" ? "Comfortable" : w === "wide" ? "Wide" : "Full"}
            </button>
          ))}
        </div>
        <label className="chk">
          <input type="checkbox" checked={prefs.darkPage} onChange={(e) => setPrefs({ darkPage: e.target.checked })} />
          <b>Dark note page in dark mode</b>
          <span>Off: the page you write on stays white while the rest of Folio goes dark.</span>
        </label>

        <label className="chk">
          <input type="checkbox" checked={!!prefs.fixedToolbar} onChange={(e) => setPrefs({ fixedToolbar: e.target.checked })} />
          <b>Fixed toolbar on canvas pages too</b>
          <span>Off: on canvas pages the toolbar floats above the tile you're editing.</span>
        </label>

        <h4>Sync</h4>
        {local ? (
          <>
            <p className="muted">Notes are saved on this device only.</p>
            <label className="fld">Google client ID
              <input value={id} onChange={(e) => setId(e.target.value)} spellCheck={false} placeholder="1234-abc.apps.googleusercontent.com" />
            </label>
            {err && <p className="err" role="alert">{err}</p>}
            <button className="btn primary" disabled={!id.trim()} onClick={async () => { setErr(""); try { setClientId(id); await connectDrive(); } catch (e) { setErr((e as Error).message); } }}>
              {Icon.cloud()} Connect Google Drive
            </button>
          </>
        ) : (
          <>
            <p className="muted">Google Drive{sync.email ? `: ${sync.email}` : ""} · {sync.status === "idle" ? `synced${sync.last ? " " + new Date(sync.last).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : ""}` : sync.status}</p>
            {sync.message && <p className="err">{sync.message}</p>}
            <div className="row">
              {sync.status === "auth" ? <button className="btn primary" onClick={() => void reconnect()}>Sign in again</button> : <button className="btn" onClick={() => void syncNow()}>Sync now</button>}
            </div>
            <label className="fld">Google client ID
              <input value={id} onChange={(e) => setId(e.target.value)} onBlur={() => id.trim() && setClientId(id)} spellCheck={false} />
            </label>
          </>
        )}

        <h4>Security</h4>
        <p className="muted">Lock Folio on this device. You'll need your passphrase or recovery code to open it again.</p>
        <button className="btn" onClick={() => { onClose(); void lockNow(); }}>{Icon.lock()} Lock now</button>
      </div>
    </div>
  );
}
