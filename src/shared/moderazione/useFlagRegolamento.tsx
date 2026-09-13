import { useState } from "react";
import { useStatoUtente } from "./StatoUtente";
import { PUNTI_CHIAVE } from "./regolamento";

/**
 * Casella «Ho letto e accetto il regolamento» per i form di invio.
 *
 * Uso in un form:
 *   const reg = useFlagRegolamento();
 *   …{reg.elemento}…
 *   <button disabled={!reg.pronto}>
 *   async function invia() { const e = await reg.primaDiInviare(); if (e) { setErrore(e); return; } … }
 *   e nel catch dell'invio: reg.dopoErrore(messaggio)
 *
 * Si accetta una volta per versione del regolamento: già accettato, la casella non compare.
 */
export function useFlagRegolamento() {
  const { stato, accetta, ricarica } = useStatoUtente();
  const [spuntato, setSpuntato] = useState(false);
  const serve = !stato.regolamentoAccettato;

  const elemento = serve ? <FlagRegolamento spuntato={spuntato} onChange={setSpuntato} /> : null;

  async function primaDiInviare(): Promise<string | null> {
    if (!serve) return null;
    if (!spuntato) return "Per inviare devi leggere e accettare il regolamento.";
    return accetta();
  }

  /** Se il database ha rifiutato per il regolamento (es. appena aggiornato), rimostra la casella. */
  function dopoErrore(messaggio: string | null | undefined) {
    if (messaggio && /regolamento|sospeso/i.test(messaggio)) ricarica();
  }

  return { elemento, pronto: !serve || spuntato, primaDiInviare, dopoErrore };
}

function FlagRegolamento({ spuntato, onChange }: { spuntato: boolean; onChange: (v: boolean) => void }) {
  // Il testo completo si apre in una nuova scheda: navigare dentro l'app farebbe perdere il form.
  const urlCompleto = `${import.meta.env.BASE_URL}regolamento`;
  return (
    <div className="flag-regolamento" style={{ margin: "16px 0 8px", padding: "12px 14px", borderRadius: 12, background: "rgba(72,103,168,.08)" }}>
      <details style={{ marginBottom: 10 }}>
        <summary style={{ cursor: "pointer", fontWeight: 600 }}>Regolamento in breve</summary>
        <ul style={{ margin: "8px 0 4px", paddingLeft: 20 }}>
          {PUNTI_CHIAVE.map((p) => <li key={p}>{p}</li>)}
        </ul>
        <a href={urlCompleto} target="_blank" rel="noopener">Leggi il regolamento completo</a>
      </details>
      <label style={{ display: "flex", gap: 10, alignItems: "flex-start", cursor: "pointer" }}>
        <input
          type="checkbox"
          checked={spuntato}
          onChange={(e) => onChange(e.target.checked)}
          style={{ width: 20, height: 20, marginTop: 2, flexShrink: 0 }}
        />
        <span>
          Ho letto e accetto il regolamento di Esempiopoli.city. So che chi lo viola può essere sospeso.
          <span className="campo-req"> *</span>
        </span>
      </label>
    </div>
  );
}
