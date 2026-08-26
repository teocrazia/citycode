import { useEffect, useState } from "react";
import { SkeletonLista } from "@/shared/ui/Skeleton";
import {
  getTraffico, pushSupportato, seguiTratta, smettiTratta, tratteSeguite,
  FASCE, fasceScelte, aggiornaFasce, type Tratta,
} from "./data";

const LIV: Record<number, { testo: string; colore: string }> = {
  [-1]: { testo: "n/d", colore: "#9aa0ab" },
  0: { testo: "Scorrevole", colore: "#1a7f37" },
  1: { testo: "Medio", colore: "#caa800" },
  2: { testo: "Traffico intenso", colore: "#cf222e" },
};

function quando(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" });
}

export function TrafficoSection() {
  const [items, setItems] = useState<Tratta[] | null>(null);
  const [seguite, setSeguite] = useState<Set<string>>(tratteSeguite());
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [fasce, setFasce] = useState<string[]>(fasceScelte());
  const push = pushSupportato();
  const seguoQualcosa = seguite.size > 0;

  async function toggleFascia(id: string) {
    const next = fasce.includes(id) ? fasce.filter((f) => f !== id) : [...fasce, id];
    if (next.length === 0) return; // almeno una fascia attiva
    setFasce(next);
    try {
      await aggiornaFasce(next);
    } catch (e) {
      setErr((e as { message?: string })?.message || "Operazione non riuscita.");
    }
  }

  useEffect(() => {
    let vivo = true;
    getTraffico().then((d) => vivo && setItems(d)).catch(() => vivo && setItems([]));
    return () => { vivo = false; };
  }, []);

  async function toggle(id: string) {
    setBusy(id); setErr(null);
    try {
      if (seguite.has(id)) await smettiTratta(id);
      else await seguiTratta(id);
      setSeguite(new Set(tratteSeguite()));
    } catch (e) {
      setErr((e as { message?: string })?.message || "Operazione non riuscita.");
    } finally { setBusy(null); }
  }

  if (items === null) return <SkeletonLista n={3} />;

  const ultimo = items
    .map((t) => t.updated_at)
    .filter((d): d is string => Boolean(d))
    .sort()
    .at(-1);

  return (
    <div className="page">
      <h2 className="rif-sub" style={{ marginTop: 4 }}>Traffico strade provinciali</h2>
      {ultimo && (
        <p className="traffico-aggiorno">🕒 Ultimo aggiornamento: <strong>{quando(ultimo)}</strong></p>
      )}
      {items.length === 0 && <div className="card avviso">Dati traffico non disponibili al momento.</div>}

      {push && (
        <div className="card" style={{ padding: "12px 14px" }}>
          <p style={{ margin: "0 0 8px", fontWeight: 600 }}>🕑 Quando avvisarti</p>
          <div className="map-chips">
            {FASCE.map((f) => {
              const on = fasce.includes(f.id);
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
          <p className="rif-nota" style={{ marginTop: 8, marginBottom: 0 }}>
            Ricevi le notifiche traffico solo nelle fasce scelte.
            {seguoQualcosa ? "" : " Attiva la campanella su una strada per iniziare."}
          </p>
        </div>
      )}

      {items.map((t) => {
        const liv = LIV[t.livello] ?? LIV[-1];
        const seguo = seguite.has(t.id);
        const segs = t.stato_segmenti ?? [];
        return (
          <article key={t.id} className="card traffico-card">
            <div className="traffico-top">
              <span className="traffico-sem" style={{ background: liv.colore }} aria-hidden />
              <div className="traffico-body">
                <p className="traffico-nome">{t.nome}</p>
                <p className="traffico-stato">
                  <span style={{ color: liv.colore, fontWeight: 700 }}>{t.descrizione || liv.testo}</span>
                </p>
              </div>
              {push && (
                <button
                  className={"traffico-bell" + (seguo ? " is-on" : "")}
                  onClick={() => toggle(t.id)}
                  disabled={busy === t.id}
                  aria-pressed={seguo}
                  title={seguo ? "Disattiva avvisi" : "Avvisami per questa strada"}
                >
                  {seguo ? "🔔" : "🔕"}
                </button>
              )}
            </div>

            {segs.length > 1 && (
              <>
                <div className="traffico-segbar" role="img" aria-label="Stato per tratto">
                  {segs.map((s, i) => (
                    <span
                      key={i}
                      className="traffico-seg"
                      style={{ background: (LIV[s.livello] ?? LIV[-1]).colore }}
                      title={`${s.nome}: ${s.descrizione}`}
                    />
                  ))}
                </div>
                <ul className="traffico-seglist">
                  {segs.map((s, i) => {
                    const sl = LIV[s.livello] ?? LIV[-1];
                    // Dov'è l'evento: visibile a TUTTI, non solo a chi ha attivato le notifiche.
                    const pos = s.evento && s.lat != null && s.lng != null ? s : null;
                    return (
                      <li key={i}>
                        <span className="traffico-segdot" style={{ background: sl.colore }} />
                        <span className="traffico-segnome">{s.nome}</span>
                        <span className="traffico-segstato" style={{ color: sl.colore }}>{s.descrizione}</span>
                        {pos && (
                          <a
                            className="traffico-segdove"
                            href={`https://www.google.com/maps?q=${pos.lat!.toFixed(5)},${pos.lng!.toFixed(5)}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            📍 {pos.luogo
                              ? `${pos.preciso ? "" : "vicino a "}${pos.luogo}`
                              : `${pos.lat!.toFixed(4)}, ${pos.lng!.toFixed(4)}`}
                            {pos.tra && <span className="traffico-segtratto"> · {pos.tra}</span>}
                            <span className="traffico-segmappa"> · apri nella mappa →</span>
                          </a>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </article>
        );
      })}

      {err && <p className="onb-error">{err}</p>}
      <p className="rif-nota">
        🔴 <strong>Chiuso</strong> = strada interrotta. 🟡 <strong>Lavori in corso</strong> = cantiere
        attivo (spesso a un bivio/incrocio): la tratta resta percorribile, in genere con una deviazione.
      </p>
      <p className="rif-nota">
        🔔 Tocca la campanella per ricevere una notifica quando su quella strada c'è un incidente o
        si forma coda. {push ? "" : "Su iPhone installa prima l'app (Aggiungi a Home)."}
        Dati: TomTom Traffic.
      </p>
    </div>
  );
}
