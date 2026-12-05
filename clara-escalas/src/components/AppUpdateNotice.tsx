import { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { useRegisterSW } from "virtual:pwa-register/react";
import "./app-update.css";

/** Updates are always a manager decision; another tab cannot reload an edit. */
export default function AppUpdateNotice({
  saving = false,
}: {
  saving?: boolean;
}) {
  const savingRef = useRef(saving);
  useEffect(() => {
    savingRef.current = saving;
  }, [saving]);
  const requested = useRef(false);
  const [activated, setActivated] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onNeedReload() {
      if (requested.current && !savingRef.current) {
        window.location.reload();
      } else {
        setActivated(true);
        setNeedRefresh(true);
        setBusy(false);
      }
    },
  });

  async function update() {
    if (savingRef.current || busy) return;
    setError("");
    setBusy(true);
    requested.current = true;
    if (activated) {
      window.location.reload();
      return;
    }
    try {
      await updateServiceWorker(true);
    } catch {
      requested.current = false;
      setBusy(false);
      setError(
        "Não foi possível atualizar agora. Tente novamente quando estiver conectado.",
      );
    }
  }

  if (!needRefresh || saving) return null;
  return (
    <section className="app-update" aria-label="Atualização do aplicativo">
      <span className="app-update__icon" aria-hidden="true">
        <RefreshCw size={18} />
      </span>
      <div className="app-update__message" role="status">
        <strong>Uma nova versão da Clara está pronta.</strong>
        <p>
          {error ||
            "Salve o que estiver editando antes de atualizar. As escalas salvas continuam aqui."}
        </p>
      </div>
      <div className="app-update__actions">
        <button
          className="button secondary small"
          disabled={busy}
          onClick={() => setNeedRefresh(false)}
        >
          Depois
        </button>
        <button
          className="button primary small"
          disabled={busy}
          onClick={() => void update()}
        >
          <RefreshCw size={15} /> {busy ? "Atualizando…" : "Atualizar agora"}
        </button>
      </div>
    </section>
  );
}
