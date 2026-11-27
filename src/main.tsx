import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import "@fontsource/lexend/400.css";
import "@fontsource/lexend/600.css";
import "@fontsource-variable/source-serif-4";
import "@fontsource/caveat/500.css";
import "./styles.css";
import { init, useApp } from "./lib/store";
import { applyTheme } from "./lib/prefs";
import { CreatePassphrase, ShowRecovery, Unlock, Welcome } from "./ui/Gate";
import { Shell } from "./ui/Shell";
import { Overlays } from "./ui/overlays";

applyTheme();

function App() {
  const { phase } = useApp();
  useEffect(() => { void init(); }, []);
  return (
    <>
      {phase === "loading" && <div className="loading" aria-busy="true">Opening My Folio…</div>}
      {phase === "welcome" && <Welcome />}
      {phase === "create" && <CreatePassphrase />}
      {phase === "showRecovery" && <ShowRecovery />}
      {(phase === "locked" || phase === "remoteUnlock") && <Unlock />}
      {phase === "ready" && <Shell />}
      <Overlays />
    </>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
