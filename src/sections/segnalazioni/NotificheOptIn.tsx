import { useState } from "react";
import { attivaNotificheStato, pushSupportato } from "@/shared/push/push";
import { useD } from "@/shared/i18n/lingua";

/**
 * Invito (dopo l'invio di una segnalazione) ad attivare le notifiche push sui cambi di
 * stato. Compare solo se il device le supporta. Su iOS funziona solo da PWA installata.
 */
export function NotificheOptIn() {
  const td = useD();
  const [stato, setStato] = useState<"idle" | "invio" | "ok" | "errore">("idle");
  const [msg, setMsg] = useState("");

  if (!pushSupportato()) return null;

  if (stato === "ok") {
    return (
      <p className="onb-hint" style={{ marginTop: 12 }}>
        🔔 {td(
          "Notifiche attivate: ti avviseremo sugli aggiornamenti della tua segnalazione.",
          "Notifiche attivate: ti avviseremo sugli aggiornamenti della tua segnalazione.",
        )}
      </p>
    );
  }

  return (
    <div style={{ marginTop: 14 }}>
      <p className="rif-nota" style={{ marginTop: 0 }}>
        {td("Vuoi essere avvisato quando la tua segnalazione viene", "Vuoi essere avvisato quando la tua segnalazione viene")}{" "}
        <strong>{td("presa in carico", "presa in carico")}</strong> {td("o pubblicata?", "o pubblicata?")}
      </p>
      <button
        className="btn-secondario"
        disabled={stato === "invio"}
        onClick={async () => {
          setStato("invio");
          setMsg("");
          try {
            await attivaNotificheStato();
            setStato("ok");
          } catch (e) {
            setStato("errore");
            setMsg(e instanceof Error ? e.message : td("Attivazione non riuscita.", "Attivazione non riuscita."));
          }
        }}
      >
        {stato === "invio" ? td("Attivo…", "Attivo…") : `🔔 ${td("Attiva le notifiche", "Attiva le notifiche")}`}
      </button>
      {stato === "errore" && <p className="onb-error">{msg}</p>}
    </div>
  );
}
