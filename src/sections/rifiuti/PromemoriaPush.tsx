import { useEffect, useState } from "react";
import { attivaPromemoria, disattivaPromemoria, pushAttivo, pushSupportato } from "@/shared/push/push";
import { useD } from "@/shared/i18n/lingua";
import type { Utenza, Zona } from "./types";

type Stato = "carico" | "off" | "on" | "lavoro" | "errore";

/** Toggle promemoria rifiuti (Web Push) basato sulla zona/utenza dell'utente. */
export function PromemoriaPush({ zona, utenza }: { zona: Zona; utenza: Utenza }) {
  const td = useD();
  const [stato, setStato] = useState<Stato>("carico");
  const [msg, setMsg] = useState<string | null>(null);
  const supportato = pushSupportato();

  useEffect(() => {
    if (!supportato) { setStato("off"); return; }
    pushAttivo().then((a) => setStato(a ? "on" : "off"));
  }, [supportato]);

  if (!supportato) {
    return (
      <>
        <h2 className="rif-sub">{td("Promemoria rifiuti", "Promemoria rifiuti")}</h2>
        <section className="card servizio">
          <p className="servizio-ind">
            🔔 {td("Ricevi un avviso la sera prima di esporre. Su iPhone devi prima", "Ricevi un avviso la sera prima di esporre. Su iPhone devi prima")}
            <strong> {td("installare l'app", "installare l'app")}</strong> ({td("Condividi → Aggiungi a Home", "Condividi → Aggiungi a Home")}).
          </p>
        </section>
      </>
    );
  }

  async function attiva() {
    setStato("lavoro"); setMsg(null);
    try { await attivaPromemoria(zona, utenza); setStato("on"); }
    catch (e) {
      setStato("errore");
      setMsg((e as { message?: string })?.message || td("Operazione non riuscita.", "Operazione non riuscita."));
    }
  }
  async function disattiva() {
    setStato("lavoro"); setMsg(null);
    try { await disattivaPromemoria(); setStato("off"); }
    catch (e) {
      setStato("errore");
      setMsg((e as { message?: string })?.message || td("Operazione non riuscita.", "Operazione non riuscita."));
    }
  }

  return (
    <>
      <h2 className="rif-sub">{td("Promemoria rifiuti", "Promemoria rifiuti")}</h2>
      <section className="card servizio">
        <p className="servizio-ind">
          🔔 {td(
            "Un avviso la sera giusta con le frazioni da esporre, in base alla tua zona",
            "Un avviso la sera giusta con le frazioni da esporre, in base alla tua zona",
          )}
          {" "}
          ({zona === "citta" ? td("Città", "Città") : zona === "misto" ? td("Misto", "Misto") : td("Centro", "Centro")}).
        </p>
        {stato === "on" ? (
          <button className="btn-secondario" onClick={disattiva} disabled={false}>
            {td("Disattiva promemoria", "Disattiva promemoria")}
          </button>
        ) : (
          <button className="btn-primario" onClick={attiva} disabled={stato === "lavoro" || stato === "carico"}>
            {stato === "lavoro" ? td("Attivo…", "Attivo…") : td("Attiva promemoria", "Attiva promemoria")}
          </button>
        )}
        {stato === "on" && (
          <p className="servizio-orari">
            ✅ {td("Promemoria attivi su questo dispositivo.", "Promemoria attivi su questo dispositivo.")}
          </p>
        )}
        {stato === "errore" && <p className="onb-error">{msg}</p>}
      </section>
    </>
  );
}
