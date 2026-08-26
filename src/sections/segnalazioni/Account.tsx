import { useState } from "react";
import type { User } from "@supabase/supabase-js";
import { logout } from "@/shared/auth/useAuth";
import { eliminaMieiDati } from "./data";
import { useD } from "@/shared/i18n/lingua";

export function Account({ user }: { user: User }) {
  const td = useD();
  const [stato, setStato] = useState<"idle" | "conferma" | "eliminazione" | "fatto" | "errore">("idle");
  const [msg, setMsg] = useState<string | null>(null);

  async function elimina() {
    setStato("eliminazione");
    setMsg(null);
    try {
      await eliminaMieiDati(user.id);
      setStato("fatto");
      await logout();
    } catch (e) {
      setStato("errore");
      setMsg(e instanceof Error ? e.message : td("Operazione non riuscita.", "Operazione non riuscita."));
    }
  }

  if (stato === "fatto") {
    return (
      <div className="page page-center">
        <div className="coming-soon">
          <div className="coming-soon-icon" aria-hidden>🧹</div>
          <h1>{td("Dati eliminati", "Dati eliminati")}</h1>
          <p>{td("Le tue segnalazioni e le foto sono state cancellate.", "Le tue segnalazioni e le foto sono state cancellate.")}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <h2 className="rif-sub" style={{ marginTop: 4 }}>{td("Account", "Account")}</h2>
      <section className="card servizio">
        <p className="servizio-ind">{td("Sei connesso come", "Sei connesso come")} <strong>{user.email}</strong></p>
        <button className="btn-secondario" onClick={() => void logout()}>{td("Esci", "Esci")}</button>
      </section>

      <h2 className="rif-sub">{td("Privacy e dati", "Privacy e dati")}</h2>
      <section className="card servizio">
        <p className="servizio-ind">
          {td(
            "Puoi eliminare tutte le tue segnalazioni e le relative foto (diritto all'oblio). L'operazione è irreversibile.",
            "Puoi eliminare tutte le tue segnalazioni e le relative foto (diritto all'oblio). L'operazione è irreversibile.",
          )}
        </p>
        {stato === "idle" || stato === "errore" ? (
          <button className="btn-secondario" onClick={() => setStato("conferma")}>
            {td("Elimina i miei dati", "Elimina i miei dati")}
          </button>
        ) : (
          <div className="servizio-azioni">
            <button
              className="btn-primario"
              style={{ background: "#b3261e" }}
              disabled={stato === "eliminazione"}
              onClick={elimina}
            >
              {stato === "eliminazione" ? td("Elimino…", "Elimino…") : td("Conferma eliminazione", "Conferma eliminazione")}
            </button>
            <button className="btn-secondario" onClick={() => setStato("idle")}>
              {td("Annulla", "Annulla")}
            </button>
          </div>
        )}
        {stato === "errore" && <p className="onb-error">{msg}</p>}
        <p className="servizio-note">
          {td("Per la cancellazione completa dell'account (email) scrivi a", "Per la cancellazione completa dell'account (email) scrivi a")}{" "}
          privacy@example.com.
        </p>
      </section>
    </div>
  );
}
