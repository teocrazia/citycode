import { useMemo, useState } from "react";
import { useD } from "@/shared/i18n/lingua";
import { cercaRifiuto, BIN_META, RIFIUTOLOGO_COUNT } from "./rifiutologo";
import { Scanner } from "./ScanModal";

export function DoveLoButto() {
  const td = useD();
  const [q, setQ] = useState("");
  const [scan, setScan] = useState(false);
  const risultati = useMemo(() => cercaRifiuto(q), [q]);

  return (
    <div className="page rifiuti">
      <h2 className="rif-sub" style={{ marginTop: 4 }}>{td("Dove lo butto?", "Dove lo butto?")}</h2>
      <input
        className="butto-search"
        type="search"
        inputMode="search"
        placeholder={td("Scrivi un oggetto… (es. pannolino, lattina)", "Scrivi un oggetto… (es. pannolino, lattina)")}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        autoFocus
      />
      <button className="btn-secondario butto-scan-btn" onClick={() => setScan(true)}>
        📷 {td("Scansiona un prodotto", "Scansiona un prodotto")}
      </button>
      {scan && <Scanner onChiudi={() => setScan(false)} />}

      {q.trim().length < 2 ? (
        <p className="rif-nota">
          {td(
            "Cerca tra {n} oggetti del Rifiutologo del gestore locale per sapere dove buttarli.",
            "Cerca tra {n} oggetti del Rifiutologo del gestore locale per sapere dove buttarli.",
          ).replace("{n}", String(RIFIUTOLOGO_COUNT))}
        </p>
      ) : risultati.length === 0 ? (
        <div className="card avviso">
          {td("Nessun risultato per", "Nessun risultato per")} “{q}”. {td(
            "Prova con un'altra parola, o controlla la Piattaforma Ecologica per i rifiuti particolari.",
            "Prova con un'altra parola, o controlla la Piattaforma Ecologica per i rifiuti particolari.",
          )}
        </div>
      ) : (
        <ul className="butto-lista">
          {risultati.map((v) => {
            const m = BIN_META[v.b] ?? BIN_META.altro;
            return (
              <li key={v.o} className="butto-row">
                <span className="butto-oggetto">{v.o}</span>
                <span className="butto-bin" style={{ ["--c" as string]: m.colore }}>
                  <span aria-hidden>{m.icona}</span> {m.label}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      <p className="rif-nota">
        {td(
          "Fonte: Rifiutologo del gestore rifiuti locale. In caso di dubbio, n. verde 800 000000.",
          "Fonte: Rifiutologo del gestore rifiuti locale. In caso di dubbio, n. verde 800 000000.",
        )}
      </p>
    </div>
  );
}
