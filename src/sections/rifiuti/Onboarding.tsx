import { useEffect, useRef, useState } from "react";
import { useD } from "@/shared/i18n/lingua";
import { cercaVie } from "./data";
import { Mappa } from "./Mappa";
import type { Casa, Via, Zona } from "./types";

const ZONA_LABEL: Record<Zona, string> = {
  centro: "Centro",
  citta: "Città",
  misto: "Misto",
};

export function Onboarding({ onSalva }: { onSalva: (c: Casa) => void }) {
  const td = useD();
  const [modo, setModo] = useState<"cerca" | "mappa">("cerca");
  const [q, setQ] = useState("");
  const [risultati, setRisultati] = useState<Via[]>([]);
  const [loading, setLoading] = useState(false);
  const [errore, setErrore] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    window.clearTimeout(timer.current);
    if (q.trim().length < 2) {
      setRisultati([]);
      return;
    }
    timer.current = window.setTimeout(async () => {
      setLoading(true);
      setErrore(null);
      try {
        setRisultati(await cercaVie(q));
      } catch {
        setErrore(
          td(
            "Impossibile cercare le vie. Controlla la connessione.",
            "Impossibile cercare le vie. Controlla la connessione.",
          ),
        );
      } finally {
        setLoading(false);
      }
    }, 250);
    return () => window.clearTimeout(timer.current);
  }, [q]);

  function scegli(v: Via) {
    onSalva({
      viaId: v.id,
      viaNome: v.nome,
      zona: v.zona,
      note: v.note,
      lat: v.lat,
      lon: v.lon,
    });
  }

  return (
    <div className="page onboarding">
      <div className="brand">
        <img
          className="brand-logo"
          src={`${import.meta.env.BASE_URL}favicon.png`}
          alt=""
          width={40}
          height={40}
        />
        <h1>Esempiopoli.city</h1>
      </div>
      <h2 className="onb-title">{td("Dove abiti?", "Dove abiti?")}</h2>
      <p className="onb-sub">
        {td(
          "Imposta la tua zona per sapere cosa esporre e quando. La impostiamo una volta sola.",
          "Imposta la tua zona per sapere cosa esporre e quando. La impostiamo una volta sola.",
        )}
      </p>

      <div className="segn-toggle" role="tablist" style={{ marginBottom: 12 }}>
        <button
          className={"segn-toggle-btn" + (modo === "cerca" ? " is-active" : "")}
          onClick={() => setModo("cerca")}
        >
          <span aria-hidden>🔎</span> {td("Cerca via", "Cerca via")}
        </button>
        <button
          className={"segn-toggle-btn" + (modo === "mappa" ? " is-active" : "")}
          onClick={() => setModo("mappa")}
        >
          <span aria-hidden>🗺️</span> {td("Mappa / GPS", "Mappa / GPS")}
        </button>
      </div>

      {modo === "cerca" ? (
        <>
          <input
            className="onb-input"
            type="search"
            inputMode="search"
            autoFocus
            placeholder={td("Cerca la via… (es. Via Dante)", "Cerca la via… (es. Via Dante)")}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />

          {loading && <p className="onb-hint">{td("Cerco…", "Cerco…")}</p>}
          {errore && <p className="onb-error">{errore}</p>}
          {!loading && q.trim().length >= 2 && risultati.length === 0 && !errore && (
            <p className="onb-hint">{td("Nessuna via trovata.", "Nessuna via trovata.")}</p>
          )}

          <ul className="via-list">
            {risultati.map((v) => (
              <li key={v.id}>
                <button className="via-item" onClick={() => scegli(v)}>
                  <span className="via-nome">{v.nome}</span>
                  <span className={`zona-chip zona-${v.zona}`}>{td(ZONA_LABEL[v.zona], ZONA_LABEL[v.zona])}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <Mappa casa={null} onSetCasa={onSalva} />
      )}
    </div>
  );
}
