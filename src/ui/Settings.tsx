import { useState } from "react";
import { ExtrasSettings } from "./Extras";
import { connectDrive, lockNow, reconnect, removeImages, syncNow, unusedImages, useApp } from "../lib/store";
import { confirmBox, showToast } from "./overlays";
import { clientId, setClientId } from "../lib/drive";
import { setPrefs, usePrefs } from "../lib/prefs";
import { THEMES } from "../lib/themes";
import { FONTS } from "./PageMenu";
import { DEFAULT_ORDER, toolIcon, toolLabel } from "./editor/Toolbar";
import { Sortable, SortableList } from "./sortable";
import { Icon } from "./icons";

/** Choose which toolbar buttons show, and in what order (drag, or use the arrows). */
function ToolbarSettings({ back }: { back: () => void }) {
  const prefs = usePrefs();
  const order = [...(prefs.toolbar?.order?.length ? prefs.toolbar.order : DEFAULT_ORDER).filter((id) => DEFAULT_ORDER.includes(id)), ...DEFAULT_ORDER.filter((id) => !(prefs.toolbar?.order ?? []).includes(id) && (prefs.toolbar?.order?.length ?? 0) > 0)];
  const hidden = new Set(prefs.toolbar?.hidden ?? []);
  const save = (o: string[], h: Set<string>) => setPrefs({ toolbar: { order: o, hidden: [...h] } });
  const move = (id: string, step: number) => {
    const i = order.indexOf(id), j = i + step;
    if (j < 0 || j >= order.length) return;
    const o = [...order]; [o[i], o[j]] = [o[j], o[i]];
    save(o, hidden);
  };
  return (
    <div className="tb-settings">
      <div className="row"><button className="ibtn" aria-label="Back to settings" onClick={back}>{Icon.back()}</button><h3 style={{ margin: 0 }}>Toolbar buttons</h3></div>
      <p className="muted">Tick the buttons you want and drag them into your order. Buttons that don't fit go into the ••• menu.</p>
      <SortableList ids={order} axis="y" onReorder={(o) => save(o, hidden)}>
        <ul className="tb-list">
          {order.map((id, i) => (
            <Sortable key={id} id={id}>
              {({ ref, style, dragProps, dragging }) => (
                <li ref={ref} style={style} className={`${hidden.has(id) ? "off" : ""}${dragging ? " dragging" : ""}`}>
                  <span className="grip" {...dragProps} aria-label={`Drag ${toolLabel(id)}`} title="Drag to move">⠿</span>
                  <input type="checkbox" aria-label={`Show ${toolLabel(id)}`} checked={!hidden.has(id)} onChange={(e) => { const h = new Set(hidden); if (e.target.checked) h.delete(id); else h.add(id); save(order, h); }} />
                  <span className="tb-ic" aria-hidden="true">{toolIcon(id)}</span>
                  <span className="tb-name">{toolLabel(id)}</span>
                  <button className="ibtn" aria-label={`Move ${toolLabel(id)} up`} disabled={i === 0} onClick={() => move(id, -1)}>↑</button>
                  <button className="ibtn" aria-label={`Move ${toolLabel(id)} down`} disabled={i === order.length - 1} onClick={() => move(id, 1)}>↓</button>
                </li>
              )}
            </Sortable>
          ))}
        </ul>
      </SortableList>
      <div className="row"><button className="btn" onClick={() => setPrefs({ toolbar: undefined })}>Reset to the standard toolbar</button><span className="sp" /><button className="btn primary" onClick={back}>Done</button></div>
    </div>
  );
}

export function Settings({ onClose }: { onClose: () => void }) {
  const prefs = usePrefs();
  const [sub, setSub] = useState<null | "toolbar">(null);
  const { sync } = useApp();
  const [id, setId] = useState(clientId());
  const [err, setErr] = useState("");
  const local = sync.status === "local";

  return (
    <div className="scrim" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }} onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
      <div className="modal settings" role="dialog" aria-modal="true" aria-label="Settings">
        {sub === "toolbar" ? <ToolbarSettings back={() => setSub(null)} /> : <>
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
          <span>Off: the page you write on stays white while the rest of My Folio goes dark.</span>
        </label>

        <h4>Writing</h4>
        <label className="fld">Default page font
          <select value={prefs.pageFont ?? "inter"} onChange={(e) => setPrefs({ pageFont: e.target.value as typeof prefs.pageFont })} aria-label="Default page font">
            {FONTS.map((f) => <option key={f.id} value={f.id}>{f.name} — {f.note}</option>)}
          </select>
        </label>
        <div className="seg" role="radiogroup" aria-label="Default text size" style={{ marginTop: 8 }}>
          {(["s", "m", "l"] as const).map((z) => <button key={z} role="radio" aria-checked={(prefs.textSize ?? "m") === z} className={(prefs.textSize ?? "m") === z ? "on" : ""} onClick={() => setPrefs({ textSize: z })}>{{ s: "Small text", m: "Medium text", l: "Large text" }[z]}</button>)}
        </div>
        <p className="muted small">Each page can pick its own in the page menu (••• at the top).</p>
        <button className="btn wide" onClick={() => setSub("toolbar")}>Choose and arrange toolbar buttons…</button>
        <label className="chk">
          <input type="checkbox" checked={!!prefs.fixedToolbar} onChange={(e) => setPrefs({ fixedToolbar: e.target.checked })} />
          <b>Fixed toolbar on canvas pages too</b>
          <span>Off: on canvas pages the toolbar floats above the tile you're editing.</span>
        </label>

        <h4>Extras</h4>
        <p className="muted small">Extra panels in a slim strip on the right (on a phone, in the menu). All off until you turn them on.</p>
        <ExtrasSettings />

        <h4>Storage</h4>
        <Storage />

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
        <p className="muted">Lock My Folio on this device. You'll need your passphrase or recovery code to open it again.</p>
        <button className="btn" onClick={() => { onClose(); void lockNow(); }}>{Icon.lock()} Lock now</button>
        </>}
      </div>
    </div>
  );
}

/** Pictures that are no longer used anywhere (removed from pages, or in pages deleted from the Trash). */
function Storage() {
  const app = useApp();
  const unused = unusedImages(app);
  const bytes = unused.reduce((n, x) => n + x.bytes, 0);
  const mb = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
  if (!unused.length) return <p className="muted small">No unused pictures. Pictures you remove from pages (or pages you delete from the Trash) show up here to clean up, after two days.</p>;
  return (
    <div className="row" style={{ alignItems: "center", gap: 10 }}>
      <p className="muted" style={{ margin: 0, flex: 1 }}>{unused.length} unused {unused.length === 1 ? "picture" : "pictures"} ({mb(bytes)}). They aren't in any page, note, tile, template, cover or page version.</p>
      <button className="btn" onClick={async () => {
        if (!(await confirmBox(`Remove ${unused.length} unused ${unused.length === 1 ? "picture" : "pictures"}?`, `This frees ${mb(bytes)} on this device and in your Drive, and they're removed from your other devices too. Pictures still in a page are never touched. This can't be undone.`, "Remove"))) return;
        await removeImages(unused.map((x) => x.id));
        showToast("Unused pictures removed");
      }}>Remove…</button>
    </div>
  );
}
