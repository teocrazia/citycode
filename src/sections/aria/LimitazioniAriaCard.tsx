import { useEffect, useState } from "react";
import { dataEstesa, getLimitazioniAria, type LimitazioniAria } from "./infoaria";

/** L'API restituisce il nome del comune tutto maiuscolo (es. "ESEMPIOPOLI"): in pagina stona. */
function nomeComune(s: string): string {
  return s.charAt(0) + s.slice(1).toLowerCase();
}

/**
 * Scheda completa delle limitazioni antismog, pensata per una pagina di approfondimento
 * (oggi: Protezione Civile). A differenza del banner in Home, questa c'è sempre: chi apre la
 * pagina apposta vuole una risposta anche quando la risposta è "nessun divieto".
 *
 * Come per le Allerte, i loghi E015 + Regione Lombardia sono obbligatori nelle schermate che
 * mostrano dati E015, e il testo ufficiale non va riformulato.
 */
export function LimitazioniAriaCard() {
  const [d, setD] = useState<LimitazioniAria | null | "loading">("loading");

  useEffect(() => {
    let vivo = true;
    getLimitazioniAria().then((x) => { if (vivo) setD(x); });
    return () => { vivo = false; };
  }, []);

  if (d === "loading") {
    return (
      <section className="card" style={{ marginTop: 10 }}>
        <h2 className="rif-sub" style={{ marginTop: 0 }}>🚗 Limitazioni antismog</h2>
        <p className="rif-nota">Caricamento…</p>
      </section>
    );
  }

  if (!d) {
    return (
      <section className="card" style={{ marginTop: 10 }}>
        <h2 className="rif-sub" style={{ marginTop: 0 }}>🚗 Limitazioni antismog</h2>
        <p className="rif-nota">Dato non disponibile al momento.</p>
      </section>
    );
  }

  const attive = d.livello === "attive";
  const inArrivo = d.livello === "info";
  const agg = dataEstesa(d.aggiornato);

  return (
    <section className="card" style={{ marginTop: 10 }}>
      <h2 className="rif-sub" style={{ marginTop: 0 }}>🚗 Limitazioni antismog</h2>

      <p className={"aria-stato" + (attive ? " is-attive" : inArrivo ? " is-info" : "")}>
        {d.testo}
      </p>

      {/* L'adesione dice se il Comune è soggetto alle misure, NON se sono in vigore adesso: senza
          contesto, accanto a "nessuna limitazione attiva" si legge come una contraddizione. */}
      {d.adesione && (
        <p className="rif-nota" style={{ marginTop: 8 }}>
          {attive || inArrivo ? (
            <>Comune di {nomeComune(d.comune)}: <strong>{d.adesione}</strong>.</>
          ) : (
            <>
              {nomeComune(d.comune)} rientra tra i comuni in cui, quando le misure vengono attivate,{" "}
              <strong>{d.adesione}</strong>.
            </>
          )}
        </p>
      )}

      {!attive && !inArrivo && (
        <p className="rif-nota" style={{ marginTop: 8 }}>
          Le misure temporanee dell'Accordo di Bacino Padano vengono attivate nella stagione fredda,
          quando le concentrazioni di PM10 superano i limiti per più giorni consecutivi.
        </p>
      )}

      {agg && (
        <p className="rif-nota" style={{ marginTop: 8 }}>
          🕒 Ultimo aggiornamento del dato: <strong>{agg}</strong>.
        </p>
      )}

      {/* Loghi ufficiali: obbligatori nelle schermate che mostrano dati E015. */}
      <div className="fonte-badge">
        <img src={`${import.meta.env.BASE_URL}logo-e015.png`} alt="E015 Digital Ecosystem" />
        <img src={`${import.meta.env.BASE_URL}logo-regione.png`} alt="Regione Lombardia" />
        <span>
          Fonte: <strong>InfoAria</strong> — ARIA S.p.A. / <strong>Regione Lombardia</strong>.
          Dati via <strong>E015</strong>.
        </span>
      </div>
    </section>
  );
}
