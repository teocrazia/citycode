import { useEffect, useState } from "react";
import {
  getAllerte, livelloInfo, testoSuColore,
  type DatiAllerte, type Livello,
} from "@/sections/allerta/allerta";
import { attivaAllerte, disattivaAllerte, pushSupportato } from "@/shared/push/push";
import { LimitazioniAriaCard } from "@/sections/aria/LimitazioniAriaCard";

// Questa sezione è vincolata dalle "Linee guida per l'integrazione della API Allerte di Protezione
// Civile" (Appendice A del manuale) e dalle condizioni d'uso di Regione Lombardia. In particolare:
//  - l'intestazione deve dire esattamente "Allerte di Protezione Civile" (mai "Allerta meteo");
//  - i loghi E015 e Regione Lombardia sono OBBLIGATORI nelle schermate che mostrano i dati;
//  - nomi dei rischi e colori dei livelli vanno mostrati così come li trasmette l'API (niente
//    rimaneggiamenti): per questo arrivano dal DB e non da costanti locali;
//  - accanto a ogni rischio va il codice della zona omogenea (varia col rischio: IM-12, NV-15, IB-14);
//  - sintetizzando le 36h va dichiarata la finestra temporale e mostrato il livello MASSIMO del periodo;
//  - servono legenda, data/ora dell'ultimo aggiornamento e i link ad allertaLOM e alla guida di lettura;
//  - è vietata qualsiasi pubblicità in questa pagina.

const FLAG = "allerte_push_on"; // opt-in per questo device (l'iscrizione vera è lato server)

const ALLERTALOM = "https://www.allertalom.regione.lombardia.it/allerta";
// Link ufficiale indicato dal TMB di E015 (10/07/2026): il precedente puntava alla home di
// Regione Lombardia invece che alla guida vera e propria.
const GUIDA = "https://www.allertalom.regione.lombardia.it/alertguide";

/** "2026-07-10" → "10/07". */
function dataBreve(iso: string): string {
  const [, m, g] = iso.split("-");
  return `${g}/${m}`;
}

function Badge({ liv, legenda }: { liv: number; legenda: Livello[] }) {
  const i = livelloInfo(legenda, liv);
  const sfondo = `#${i.colore}`;
  return (
    <span className="pc-badge" style={{ background: sfondo, color: testoSuColore(sfondo) }}>
      {i.denominazione}
    </span>
  );
}

export function ProtezioneCivileSection() {
  const [d, setD] = useState<DatiAllerte | null | "loading">("loading");
  const [pushOn, setPushOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    getAllerte().then(setD).catch(() => setD(null));
    try { setPushOn(localStorage.getItem(FLAG) === "1"); } catch { /* no storage */ }
  }, []);

  async function togglePush() {
    setBusy(true);
    setMsg(null);
    try {
      if (pushOn) {
        await disattivaAllerte();
        try { localStorage.removeItem(FLAG); } catch { /* no storage */ }
        setPushOn(false);
      } else {
        await attivaAllerte();
        try { localStorage.setItem(FLAG, "1"); } catch { /* no storage */ }
        setPushOn(true);
        setMsg("Notifiche allerte attivate ✓");
      }
    } catch (e: any) {
      setMsg(e?.message ?? "Operazione non riuscita.");
    } finally {
      setBusy(false);
    }
  }

  const dati = d !== "loading" && d !== null ? d : null;
  const prima = dati?.righe[0];
  const avvisi = dati?.righe.filter((r) => r.link_avviso) ?? [];
  const linkLom = prima?.link_allertalom || ALLERTALOM;

  return (
    <div className="page">
      {/* L'intestazione deve riportare esattamente questa dicitura (linee guida). */}
      <h1 className="onb-title" style={{ marginTop: 4 }}>Allerte di Protezione Civile</h1>
      <p className="onb-sub">
        Livelli di allerta dei rischi naturali previsti sul territorio, emessi quotidianamente dalla
        Protezione Civile — Centro Funzionale Monitoraggio Rischi Naturali — di Regione Lombardia.
      </p>

      {/* Loghi ufficiali: obbligatori nelle schermate che mostrano i dati. */}
      <div className="fonte-badge">
        <img src={`${import.meta.env.BASE_URL}logo-e015.png`} alt="E015 Digital Ecosystem" />
        <img src={`${import.meta.env.BASE_URL}logo-regione.png`} alt="Regione Lombardia" />
        <span>
          Fonte ufficiale: <strong>Regione Lombardia</strong> · Protezione Civile — Centro Funzionale
          Monitoraggio Rischi Naturali. Dati via <strong>E015</strong>.
        </span>
      </div>

      <section className="card" style={{ marginTop: 10 }}>
        <h2 className="rif-sub" style={{ marginTop: 0 }}>Comune di Esempiopoli</h2>

        {d === "loading" ? (
          <p className="rif-nota">Caricamento allerte…</p>
        ) : !dati ? (
          <p className="rif-nota">
            Dati non disponibili al momento. Consulta{" "}
            <a href={ALLERTALOM} target="_blank" rel="noreferrer">allertaLOM</a>.
          </p>
        ) : (
          <>
            <div className="pc-tabella" role="table" aria-label="Livelli di allerta per rischio">
              <div className="pc-riga pc-intestazione" role="row">
                <span role="columnheader">Rischio</span>
                <span role="columnheader">Oggi<small>{dataBreve(dati.righe[0].giorno_oggi)}</small></span>
                <span role="columnheader">Domani<small>{dataBreve(dati.righe[0].giorno_domani)}</small></span>
              </div>
              {dati.righe.map((r) => (
                <div className="pc-riga" key={r.codice_rischio} role="row">
                  <span className="pc-rischio" role="cell">
                    {r.label} <span className="pc-zona">({r.zona_sigla})</span>
                  </span>
                  <span role="cell"><Badge liv={r.livello_oggi} legenda={dati.legenda} /></span>
                  <span role="cell"><Badge liv={r.livello_domani} legenda={dati.legenda} /></span>
                </div>
              ))}
            </div>

            {/* Va sempre dichiarata la finestra temporale della sintesi (linee guida). */}
            <p className="rif-nota" style={{ marginTop: 10 }}>
              Per ciascun giorno è indicato il <strong>livello massimo previsto nell'arco della
              giornata</strong> per la zona omogenea di riferimento.
            </p>

            {prima?.data_emissione && (
              <p className="rif-nota">
                🕒 Ultimo aggiornamento emesso da Regione Lombardia: <strong>{prima.data_emissione}</strong>.
                In giornata possono essere emesse nuove previsioni.
              </p>
            )}
          </>
        )}
      </section>

      {/* Notifiche push */}
      {pushSupportato() && (
        <section className="card" style={{ marginTop: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ fontWeight: 600, flex: 1 }}>🔔 Avvisami sulle allerte</span>
            <button className={"map-chip" + (pushOn ? " is-on" : "")} onClick={togglePush} disabled={busy}>
              {busy ? "…" : pushOn ? "Attive" : "Attiva"}
            </button>
          </div>
          <p className="rif-nota" style={{ margin: "8px 0 0" }}>
            Ricevi una notifica quando viene emessa un'allerta gialla o superiore per la zona di Esempiopoli.
          </p>
          {msg && <p className="rif-nota" style={{ margin: "6px 0 0", color: "var(--blue-deep)" }}>{msg}</p>}
        </section>
      )}

      {/* Legenda: obbligatoria, con i colori e i nomi esatti dell'API. */}
      {dati && (
        <section className="card" style={{ marginTop: 10 }}>
          <h3 className="rif-sub" style={{ marginTop: 0, fontSize: 15 }}>Legenda livelli di criticità</h3>
          <div className="pc-legenda">
            {dati.legenda.map((l) => (
              <span key={l.codice} className="pc-legenda-voce">
                <span className="pc-legenda-quadro" style={{ background: `#${l.colore}` }} />
                {l.denominazione}
              </span>
            ))}
          </div>
          <p className="rif-nota" style={{ margin: "10px 0 0" }}>
            Il colore indica il livello di allerta previsto per ciascun rischio (non ci si riferisce al
            fenomeno meteorologico ma agli effetti al suolo dello stesso).
          </p>
          <p className="rif-nota" style={{ margin: "6px 0 0", fontStyle: "italic" }}>
            Per il rischio temporali, il codice colore di allerta massimo è l'arancione.
          </p>
        </section>
      )}

      {avvisi.map((r) => (
        <a
          key={r.codice_rischio}
          className="btn-secondario"
          href={r.link_avviso as string}
          target="_blank"
          rel="noreferrer"
          style={{ marginTop: 8 }}
        >
          📄 Documento di allertamento — {r.label} →
        </a>
      ))}

      <a className="btn-secondario" href={linkLom} target="_blank" rel="noreferrer" style={{ marginTop: 10 }}>
        📄 Documenti di allertamento (allertaLOM) →
      </a>
      <a className="btn-secondario" href={GUIDA} target="_blank" rel="noreferrer" style={{ marginTop: 8 }}>
        📘 Guida alla lettura delle allerte →
      </a>

      <p className="rif-nota" style={{ marginTop: 12 }}>
        Il livello di ciascun rischio si riferisce all'<strong>intera zona omogenea</strong> in cui ricade il
        Comune di Esempiopoli (che varia in base al tipo di rischio), e non alla sola porzione di territorio
        comunale. In emergenza: <strong>112</strong>.
      </p>

      {/* Argomento distinto dalle allerte (fonte E015 diversa: InfoAria/ARIA), ma stessa natura:
          una misura di Regione Lombardia che cambia cosa può fare il cittadino oggi. */}
      <LimitazioniAriaCard />
    </div>
  );
}
