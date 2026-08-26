import { useEffect, useMemo, useState } from "react";
import type { OrarioStagione, Stagione } from "./urbano-orari";

// Etichette amichevoli dei codici STAR Mobility.
const LABEL: Record<string, string> = {
  V001: "Linea 1", V002: "Linea 2", V003: "Linea 3", V004: "Linea 4",
  VA: "Circolare A", VB: "Circolare B", VFRZ: "Frazioni",
};

type Day = "feriale" | "sabato" | "festivo";
const DAYS: { id: Day; label: string }[] = [
  { id: "feriale", label: "Feriale" },
  { id: "sabato", label: "Sabato" },
  { id: "festivo", label: "Festivi" },
];

/** La corsa con validità `v` circola nel giorno scelto? (LUN-SAB include sab; MER-SAB = frazioni). */
function dayMatch(v: string, day: Day): boolean {
  if (day === "feriale") return ["LUN-SAB", "LUN-VEN", "LUN-DOM", "FERIALE", "MER-SAB"].includes(v) || v === "";
  if (day === "sabato") return ["LUN-SAB", "SAB", "MER-SAB", "LUN-DOM"].includes(v);
  return ["DOM", "LUN-DOM", "FESTIVO"].includes(v);
}

/** Stagione in vigore oggi: estivo ~ 8 giu – 11 set, altrimenti invernale. */
function stagioneCorrente(): Stagione {
  const d = new Date();
  const m = d.getMonth() + 1, g = d.getDate();
  const estivo = (m > 6 && m < 9) || (m === 6 && g >= 8) || (m === 9 && g <= 11);
  return estivo ? "estivo" : "invernale";
}

/** Tipo di giorno di oggi (per default mostrare l'orario del giorno corrente). */
function giornoCorrente(): Day {
  const d = new Date().getDay(); // 0 = domenica … 6 = sabato
  if (d === 0) return "festivo";
  if (d === 6) return "sabato";
  return "feriale";
}

/** "HH:MM" dell'ora attuale, per evidenziare la prossima corsa. */
function oraOra(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function UrbanoOrari() {
  const [tutto, setTutto] = useState<Record<Stagione, OrarioStagione> | null>(null);
  const [stag, setStag] = useState<Stagione>(stagioneCorrente());
  const [day, setDay] = useState<Day>(giornoCorrente());
  const [codice, setCodice] = useState<string>("V001");
  const [fermata, setFermata] = useState<number>(0);

  useEffect(() => {
    let alive = true;
    import("./urbano-orari").then((m) => { if (alive) setTutto(m.URBANO); });
    return () => { alive = false; };
  }, []);

  const stagione = tutto?.[stag] ?? null;
  const linea = useMemo(
    () => stagione?.linee.find((l) => l.codice === codice) ?? stagione?.linee[0] ?? null,
    [stagione, codice],
  );

  // se la linea selezionata non esiste in questa stagione (es. Circolare A d'estate), ripiega
  useEffect(() => {
    if (stagione && !stagione.linee.some((l) => l.codice === codice)) {
      setCodice(stagione.linee[0]?.codice ?? "V001");
      setFermata(0);
    }
  }, [stagione, codice]);

  // orari per la fermata scelta, nel giorno scelto, ordinati
  const passaggi = useMemo(() => {
    if (!linea) return [];
    const out: { ora: string; dir: string | null; v: string }[] = [];
    for (const c of linea.corse) {
      if (!dayMatch(c.v, day)) continue;
      const ora = c.t[fermata];
      if (ora) out.push({ ora, dir: c.dir, v: c.v });
    }
    return out.sort((a, b) => a.ora.localeCompare(b.ora));
  }, [linea, day, fermata]);

  const haDirezioni = useMemo(() => passaggi.some((p) => p.dir), [passaggi]);

  // Se stiamo guardando proprio oggi (stagione + giorno correnti), evidenzia la prossima corsa.
  const oggi = stag === stagioneCorrente() && day === giornoCorrente();
  const prossima = useMemo(() => {
    if (!oggi) return null;
    const now = oraOra();
    return passaggi.map((p) => p.ora).filter((o) => o >= now).sort()[0] ?? null;
  }, [oggi, passaggi]);

  if (!stagione || !linea) {
    return <p className="rif-nota" style={{ marginTop: 8 }}>Caricamento orari urbani…</p>;
  }

  return (
    <div style={{ marginTop: 8 }}>
      {/* Stagione */}
      <div className="mob-toggle" style={{ marginBottom: 8 }}>
        {(["estivo", "invernale"] as Stagione[]).map((s) => (
          <button
            key={s}
            className={"mob-toggle-btn" + (stag === s ? " is-active" : "")}
            onClick={() => setStag(s)}
            aria-pressed={stag === s}
          >
            {s === "estivo" ? "☀️ Estivo" : "❄️ Invernale"}
          </button>
        ))}
      </div>
      <p className="rif-nota" style={{ margin: "0 0 8px" }}>
        Orari in vigore dal {stagione.validoDal.toLowerCase()}.
        {stag === "estivo" && " La Circolare A è sospesa in estate."}
      </p>

      {/* Linea */}
      <div className="map-chips" style={{ marginBottom: 8 }}>
        {stagione.linee.map((l) => (
          <button
            key={l.codice}
            className={"map-chip" + (l.codice === linea.codice ? " is-on" : "")}
            onClick={() => { setCodice(l.codice); setFermata(0); }}
            aria-pressed={l.codice === linea.codice}
          >
            {LABEL[l.codice] ?? l.codice}
          </button>
        ))}
      </div>
      <p className="rif-nota" style={{ margin: "0 0 8px", textTransform: "capitalize" }}>
        {linea.nome.toLowerCase()}
      </p>

      {/* Giorno */}
      <div className="mob-toggle" style={{ marginBottom: 8 }}>
        {DAYS.map((d) => (
          <button
            key={d.id}
            className={"mob-toggle-btn" + (day === d.id ? " is-active" : "")}
            onClick={() => setDay(d.id)}
            aria-pressed={day === d.id}
          >
            {d.label}
          </button>
        ))}
      </div>

      {/* Fermata */}
      <label style={{ display: "block", fontSize: 13, color: "#6b7088", margin: "0 0 4px" }}>
        Fermata
      </label>
      <select
        className="onb-input"
        value={fermata}
        onChange={(e) => setFermata(Number(e.target.value))}
        style={{ width: "100%", marginBottom: 12 }}
      >
        {linea.fermate.map((f, i) => (
          <option key={i} value={i}>{f}</option>
        ))}
      </select>

      {/* Passaggi */}
      {oggi && (
        <p className="rif-nota" style={{ margin: "0 0 6px" }}>
          Stai vedendo l’orario di <strong>oggi</strong>{prossima ? " · la prossima corsa è evidenziata" : " · per oggi non ci sono altre corse"}.
        </p>
      )}

      {passaggi.length === 0 ? (
        <p className="rif-nota">Nessuna corsa per questa fermata nei giorni «{DAYS.find((d) => d.id === day)!.label}».</p>
      ) : haDirezioni ? (
        ["Andata", "Ritorno"].map((dir) => {
          const orari = passaggi.filter((p) => p.dir === dir);
          if (!orari.length) return null;
          return (
            <div key={dir} style={{ marginBottom: 10 }}>
              <p style={{ margin: "0 0 4px", fontWeight: 600 }}>{dir}</p>
              <ChipOrari orari={orari.map((o) => o.ora)} prossima={prossima} />
            </div>
          );
        })
      ) : (
        <>
          <p style={{ margin: "0 0 4px", fontWeight: 600 }}>
            {passaggi.length} {passaggi.length === 1 ? "corsa" : "corse"}
          </p>
          <ChipOrari orari={passaggi.map((o) => o.ora)} prossima={prossima} />
        </>
      )}

      <p className="rif-nota" style={{ marginTop: 12 }}>
        Orari trascritti dai PDF ufficiali STAR Mobility. Per il dettaglio completo e gli eventuali
        avvisi consulta il sito ufficiale.
      </p>
    </div>
  );
}

function ChipOrari({ orari, prossima }: { orari: string[]; prossima?: string | null }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
      {orari.map((o, i) => {
        const next = prossima != null && o === prossima;
        return (
          <span
            key={o + i}
            title={next ? "Prossima corsa" : undefined}
            style={{
              background: next ? "#4867a8" : "#eef1f8",
              color: next ? "#fff" : "#2b3556",
              fontWeight: next ? 700 : 400,
              borderRadius: 8, padding: "3px 8px", fontSize: 14,
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {o}
          </span>
        );
      })}
    </div>
  );
}
