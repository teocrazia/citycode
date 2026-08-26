import { useEffect, useState } from "react";
import {
  getTabellone, STAZIONI, STAZIONE_DEFAULT, type Tabellone, type Treno,
  FASCE_TRENI, pushSupportato, treniFasceScelte, treniDirezioneScelta, treniIscritto,
  seguiTreni, smettiTreni, type DirezioneNotifica,
} from "./data";

// ⚠️ Vincoli della policy Trenord rispettati (vedi docs/treni-e015/stato-auth-b2b.md):
//  - dati mostrati **senza manipolazioni** (ritardo in minuti, così com'è);
//  - **sempre esposto l'ultimo aggiornamento** dei dati;
//  - **nessuna pubblicità**, nessun uso comparativo con altri vettori.
//
// 🚧 Prima di pubblicare la sezione servono da Trenord/TMB: la **nota di scarico responsabilità**
// (obbligatoria), il **logo Trenord**, la **cadenza** concordata e il via libera al tabellone
// **multi-stazione** (nell'app originale la richiesta E015 mostrava la sola stazione cittadina). Finché mancano, la sezione resta
// fuori dal menu pubblico (tile `soon`, rotta solo in DEV).

const TZ = "Europe/Rome";
const FLAG = "treni_stazione"; // ultima stazione scelta su questo device

/** "05:15:00" → "05:15". Il GTFS usa ore ≥ 24 dopo mezzanotte: "24:23" → "00:23". */
function ora(t: string): string {
  const [h, m] = t.split(":");
  return `${String(Number(h) % 24).padStart(2, "0")}:${m}`;
}

function aggiornatoAlle(iso: string | null): string | null {
  if (!iso) return null;
  return new Date(iso).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
}

function Stato({ t }: { t: Treno }) {
  if (t.soppresso) return <span className="treni-stato treni-stato--major">Soppresso</span>;
  if (t.ritardo_min == null) return <span className="treni-stato treni-stato--noData">atteso</span>;
  if (t.ritardo_min <= 0) return <span className="treni-stato treni-stato--onTime">in orario</span>;
  const classe = t.ritardo_min > 15 ? "major" : "minor";
  return <span className={`treni-stato treni-stato--${classe}`}>+{t.ritardo_min} min</span>;
}

type Dir = "Tutte" | "Milano" | "Mortara";

export function TreniSection() {
  const [stazione, setStazione] = useState<string>(() => {
    try { return localStorage.getItem(FLAG) || STAZIONE_DEFAULT; } catch { return STAZIONE_DEFAULT; }
  });
  const [dati, setDati] = useState<Tabellone | null | "loading">("loading");
  const [dir, setDir] = useState<Dir>("Tutte");

  const push = pushSupportato();
  const [notifOn, setNotifOn] = useState(treniIscritto());
  const [notifFasce, setNotifFasce] = useState<string[]>(treniFasceScelte());
  const [notifDir, setNotifDir] = useState<DirezioneNotifica>(treniDirezioneScelta());
  const [notifBusy, setNotifBusy] = useState(false);
  const [notifErr, setNotifErr] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    setDati("loading");
    const carica = () => getTabellone(stazione).then((d) => vivo && setDati(d)).catch(() => vivo && setDati(null));
    carica();
    const t = setInterval(carica, 60000); // il feed Trenord si muove ogni ~minuto
    return () => { vivo = false; clearInterval(t); };
  }, [stazione]);

  // Se il device è già iscritto e l'utente cambia stazione, sposta la sottoscrizione sulla nuova.
  useEffect(() => {
    if (!notifOn) return;
    seguiTreni(stazione, notifDir, notifFasce).catch(() => { /* riproverà al prossimo toggle */ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stazione]);

  function cambiaStazione(id: string) {
    setStazione(id);
    try { localStorage.setItem(FLAG, id); } catch { /* no storage */ }
  }

  async function toggleNotifiche() {
    setNotifBusy(true); setNotifErr(null);
    try {
      if (notifOn) { await smettiTreni(); setNotifOn(false); }
      else { await seguiTreni(stazione, notifDir, notifFasce); setNotifOn(true); }
    } catch (e) {
      setNotifErr(e instanceof Error ? e.message : "Operazione non riuscita.");
    } finally { setNotifBusy(false); }
  }

  async function toggleFascia(id: string) {
    const next = notifFasce.includes(id) ? notifFasce.filter((f) => f !== id) : [...notifFasce, id];
    if (next.length === 0) return; // almeno una fascia attiva
    setNotifFasce(next);
    if (notifOn) {
      try { await seguiTreni(stazione, notifDir, next); } catch { /* aggiornamento silenzioso */ }
    }
  }

  async function sceltaDirezione(d: DirezioneNotifica) {
    setNotifDir(d);
    if (notifOn) {
      try { await seguiTreni(stazione, d, notifFasce); } catch { /* aggiornamento silenzioso */ }
    }
  }

  const nomeStazione = STAZIONI.find((s) => s.id === stazione)?.nome ?? "";
  const tutti = dati !== "loading" && dati ? dati.treni : [];
  const righe = tutti.filter((t) => dir === "Tutte" || (dir === "Milano" ? t.versoMilano : !t.versoMilano));
  const agg = dati !== "loading" && dati ? aggiornatoAlle(dati.feedTs) : null;

  return (
    <div className="page">
      <div className="treni-head">
        <h1 className="treni-title">Treni · {nomeStazione}</h1>
      </div>

      <label className="treni-staz-label" htmlFor="treni-staz">Stazione</label>
      <select
        id="treni-staz"
        className="treni-staz"
        value={stazione}
        onChange={(e) => cambiaStazione(e.target.value)}
      >
        {STAZIONI.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
      </select>

      <div className="treni-filtri">
        {(["Tutte", "Milano", "Mortara"] as const).map((d) => (
          <button
            key={d}
            className={"treni-filtro" + (dir === d ? " is-active" : "")}
            onClick={() => setDir(d)}
          >
            {d === "Tutte" ? "Tutte" : `→ ${d}`}
          </button>
        ))}
      </div>

      {push && (
        <div className="card" style={{ padding: "12px 14px", marginBottom: 10 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <p style={{ margin: 0, fontWeight: 600 }}>🔔 Avvisami per {nomeStazione}</p>
            <button
              className={"traffico-bell" + (notifOn ? " is-on" : "")}
              onClick={toggleNotifiche}
              disabled={notifBusy}
              aria-pressed={notifOn}
              title={notifOn ? "Disattiva avvisi" : "Avvisami per questa stazione"}
            >
              {notifOn ? "🔔" : "🔕"}
            </button>
          </div>
          <p className="rif-nota" style={{ margin: "6px 0 8px" }}>Ritardi oltre 15 min o soppressioni, solo nei giorni feriali.</p>

          <p className="onb-hint" style={{ margin: "0 0 6px", fontWeight: 600 }}>Direzione</p>
          <div className="map-chips" style={{ marginBottom: 10 }}>
            {([["Entrambe", null], ["→ Milano", "milano"], ["→ Mortara", "mortara"]] as const).map(([label, val]) => (
              <button
                key={label}
                className={"map-chip" + (notifDir === val ? " is-on" : "")}
                onClick={() => sceltaDirezione(val)}
                aria-pressed={notifDir === val}
              >
                {label}
              </button>
            ))}
          </div>

          <p className="onb-hint" style={{ margin: "0 0 6px", fontWeight: 600 }}>Quando avvisarmi</p>
          <div className="map-chips">
            {FASCE_TRENI.map((f) => {
              const on = notifFasce.includes(f.id);
              return (
                <button
                  key={f.id}
                  className={"map-chip" + (on ? " is-on" : "")}
                  onClick={() => toggleFascia(f.id)}
                  aria-pressed={on}
                  title={`${f.label} (${f.orario})`}
                >
                  {f.label} · {f.orario}
                </button>
              );
            })}
          </div>
          {notifErr && <p className="onb-error" style={{ marginTop: 8 }}>{notifErr}</p>}
        </div>
      )}

      {dati === "loading" ? (
        <p className="rif-nota">Caricamento treni…</p>
      ) : !dati ? (
        <p className="rif-nota">
          Dati non disponibili al momento. Consulta{" "}
          <a href="https://www.trenord.it/" target="_blank" rel="noreferrer">trenord.it</a>.
        </p>
      ) : righe.length === 0 ? (
        <div className="card" style={{ marginTop: 10 }}>
          <p style={{ margin: 0 }}>Nessun altro treno in partenza da {nomeStazione} per oggi.</p>
        </div>
      ) : (
        <div className="card treni-board">
          {righe.map((t) => (
            <div key={t.trip_id} className={"treni-row" + (t.passato ? " treni-row--passato" : "")}>
              <span className="treni-ora">{ora(t.partenza)}</span>
              <span className="treni-mid">
                <span className="treni-dir">→ {t.destinazione}</span>
                <span className="treni-num">Treno {t.numero}</span>
              </span>
              <Stato t={t} />
            </div>
          ))}
        </div>
      )}

      <p className="treni-legenda">
        <span className="dot dot-green" /> in orario&nbsp;&nbsp;
        <span className="dot dot-yellow" /> 1–15 min&nbsp;&nbsp;
        <span className="dot dot-red" /> oltre 15 min o soppresso
      </p>

      <footer className="treni-fonte">
        <div className="fonte-badge">
          <img src={`${import.meta.env.BASE_URL}logo-trenord.png`} alt="Trenord" />
          <img src={`${import.meta.env.BASE_URL}logo-e015.png`} alt="E015 Digital Ecosystem" />
        </div>
        {/* La policy Trenord IMPONE di esporre all'utenza l'ultimo aggiornamento dei dati. */}
        <p>
          🕒 {agg ? <>Ultimo aggiornamento dei dati: <strong>{agg}</strong></> : "Ultimo aggiornamento non disponibile"}
          {" · "}Fonte: <strong>Trenord</strong> (via E015)
        </p>
        <p>
          Orari e tempo reale forniti da <strong>Trenord</strong> attraverso l'ecosistema{" "}
          <a href="https://www.e015.regione.lombardia.it/" target="_blank" rel="noreferrer">E015</a> di Regione
          Lombardia. Servizio informativo non ufficiale di Trenord.
        </p>
      </footer>
    </div>
  );
}
