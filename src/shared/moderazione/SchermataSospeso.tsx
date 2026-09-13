import { useEffect, useState } from "react";

// PERSONALIZZA: indirizzo a cui mandare un account sospeso dopo il messaggio (es. la pagina del
// regolamento sul sito della città). null = resta sul messaggio, nessun reindirizzamento.
const DESTINAZIONE: string | null = null;
const SECONDI = 10;

/** Account sospeso: sostituisce l'intera app con un messaggio, ed eventualmente reindirizza. */
export function SchermataSospeso() {
  const [restano, setRestano] = useState(SECONDI);

  useEffect(() => {
    if (!DESTINAZIONE) return;
    const id = window.setInterval(() => setRestano((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (DESTINAZIONE && restano === 0) window.location.replace(DESTINAZIONE);
  }, [restano]);

  return (
    <div className="page" role="alert" style={{ minHeight: "100dvh", display: "flex", flexDirection: "column", justifyContent: "center", textAlign: "center" }}>
      <div style={{ fontSize: 56 }} aria-hidden>🚫</div>
      <h1 className="onb-title">Account sospeso</h1>
      <p className="onb-sub">
        Il tuo account è stato sospeso per violazione del regolamento.
        Non puoi più inviare segnalazioni, annunci, proposte o comunicati.
      </p>
      {DESTINAZIONE && <p className="onb-hint" style={{ marginTop: 18 }}>Tra {restano} secondi verrai reindirizzato.</p>}
    </div>
  );
}
