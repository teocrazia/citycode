/**
 * Autobus — due reti: extraurbano di zona (nell'app originale: orari trascritti dai PDF
 * ufficiali del gestore) e urbano cittadino (percorsi + link agli orari ufficiali). Vedi data.ts.
 */
import {
  EXTRAURBANE,
  ORARI_VALIDITA,
  URBANO_STARMOBILITY,
  AUTOGUIDOVIE_TUTTE,
} from "./data";
import { UrbanoOrari } from "./UrbanoOrari";

export function AutobusSection() {
  return (
    <div className="page">
      <h1 className="onb-title" style={{ marginTop: 4 }}>Autobus</h1>
      <p className="onb-sub">Le due reti che servono Esempiopoli: collegamenti della zona e servizio urbano.</p>

      {/* --- Extraurbano di zona --- */}
      <h2 className="rif-sub" style={{ marginTop: 8 }}>🛣️ Sottorete extraurbana</h2>
      <p className="rif-nota" style={{ marginTop: 0 }}>{ORARI_VALIDITA}.</p>

      {EXTRAURBANE.map((l) => (
        <section key={l.numero} className="card" style={{ marginTop: 10 }}>
          <div className="bus-row" style={{ borderTop: "none", paddingTop: 0 }}>
            <span className="bus-num">{l.numero}</span>
            <span className="bus-perc">{l.nome}</span>
          </div>

          {l.direzioni.map((d) => (
            <div key={d.verso} style={{ marginTop: 10 }}>
              <p style={{ margin: "0 0 4px", fontWeight: 600 }}>
                {d.verso} <span style={{ color: "#6b7088", fontWeight: 400 }}>· da {d.da}</span>
              </p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {d.orari.map((o) => (
                  <span
                    key={o}
                    style={{
                      background: "#eef1f8",
                      color: "#2b3556",
                      borderRadius: 8,
                      padding: "3px 8px",
                      fontSize: 14,
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    {o}
                  </span>
                ))}
              </div>
              {d.nota && <p className="rif-nota" style={{ marginTop: 6 }}>{d.nota}</p>}
            </div>
          ))}

          <a className="btn-secondario" href={l.pdf} target="_blank" rel="noreferrer" style={{ marginTop: 12 }}>
            📄 Orario completo linea {l.numero} (PDF) →
          </a>
        </section>
      ))}

      <a className="btn-secondario" href={AUTOGUIDOVIE_TUTTE} target="_blank" rel="noreferrer" style={{ marginTop: 14 }}>
        Tutte le linee extraurbane e gli orari (sito del gestore) →
      </a>

      {/* --- Urbano cittadino --- */}
      <h2 className="rif-sub" style={{ marginTop: 22 }}>🚌 Urbano di Esempiopoli</h2>
      <p className="rif-nota" style={{ marginTop: 0 }}>
        Servizio cittadino gestito da STAR Mobility. Scegli stagione, giorno, linea e fermata per vedere
        gli orari di passaggio.
      </p>

      <UrbanoOrari />

      <a className="smartpark-btn" href={URBANO_STARMOBILITY} target="_blank" rel="noreferrer" style={{ marginTop: 12 }}>
        🕒 Orari ufficiali e avvisi (STAR Mobility) →
      </a>

      <p className="rif-nota">
        Gli orari in tempo reale arriveranno quando sarà disponibile il GTFS della rete urbana.
      </p>
    </div>
  );
}
