import { useEffect, useState } from "react";
import { SkeletonLista } from "@/shared/ui/Skeleton";
import { ErroreRete } from "@/shared/ui/ErroreRete";
import { getPubblicate } from "./data";
import { GalleriaMedia } from "@/shared/media/GalleriaMedia";
import { CATEGORIE, STATI_BACHECA, STATO_BACHECA, statoBacheca } from "./types";
import type { Segnalazione, StatoBacheca } from "./types";
import { MappaSegnalazioni } from "./MappaSegnalazioni";
import { useD } from "@/shared/i18n/lingua";

const CAT = Object.fromEntries(CATEGORIE.map((c) => [c.id, c]));

function quando(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString("it-IT", { day: "numeric", month: "long" });
}

/** Da handle/URL a link completo per FB/IG. */
function socialUrl(base: string, v: string): string {
  const s = v.trim();
  return /^https?:\/\//i.test(s) ? s : `${base}${s.replace(/^@/, "")}`;
}

export function Bacheca() {
  const td = useD();
  const [items, setItems] = useState<Segnalazione[]>([]);
  const [loading, setLoading] = useState(true);
  const [errore, setErrore] = useState(false);
  const [tick, setTick] = useState(0);
  const [tab, setTab] = useState<"lista" | "mappa">("lista");
  const [filtro, setFiltro] = useState<StatoBacheca | "tutte">("tutte");

  useEffect(() => {
    let vivo = true;
    setLoading(true);
    setErrore(false);
    getPubblicate()
      .then((d) => vivo && setItems(d))
      .catch(() => vivo && setErrore(true))
      .finally(() => vivo && setLoading(false));
    return () => {
      vivo = false;
    };
  }, [tick]);

  if (loading) return <SkeletonLista n={3} foto />;

  if (errore) {
    return <div className="page"><ErroreRete onRiprova={() => setTick((t) => t + 1)} /></div>;
  }

  const conteggi = STATI_BACHECA.map((s) => ({
    stato: s,
    n: items.filter((i) => statoBacheca(i.stato) === s).length,
  }));
  const mostrati = filtro === "tutte" ? items : items.filter((i) => statoBacheca(i.stato) === filtro);

  if (items.length === 0) {
    return (
      <div className="page page-center">
        <div className="coming-soon">
          <div className="coming-soon-icon" aria-hidden>📍</div>
          <h1>{td("Ancora nessuna segnalazione", "Ancora nessuna segnalazione")}</h1>
          <p>{td("Le segnalazioni approvate compariranno qui.", "Le segnalazioni approvate compariranno qui.")}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="segn-toggle" role="tablist">
        <button
          className={"segn-toggle-btn" + (tab === "lista" ? " is-active" : "")}
          onClick={() => setTab("lista")}
        >
          <span aria-hidden>📋</span> {td("Lista", "Lista")}
        </button>
        <button
          className={"segn-toggle-btn" + (tab === "mappa" ? " is-active" : "")}
          onClick={() => setTab("mappa")}
        >
          <span aria-hidden>🗺️</span> {td("Mappa", "Mappa")}
        </button>
      </div>

      <p className="rif-nota" style={{ marginTop: 0 }}>
        ℹ️ {td(
          "Le segnalazioni sono inviate dai cittadini e pubblicate come servizio informativo: non sono verificate né rappresentano una posizione ufficiale dell'App.",
          "Le segnalazioni sono inviate dai cittadini e pubblicate come servizio informativo: non sono verificate né rappresentano una posizione ufficiale dell'App.",
        )}
      </p>

      <div className="segn-filtri" role="group" aria-label={td("Filtra per stato", "Filtra per stato")}>
        <button
          className={"segn-filtro" + (filtro === "tutte" ? " is-active" : "")}
          aria-pressed={filtro === "tutte"}
          onClick={() => setFiltro("tutte")}
        >
          {td("Tutte", "Tutte")} <span className="segn-filtro-n">{items.length}</span>
        </button>
        {conteggi.map(({ stato, n }) => {
          const st = STATO_BACHECA[stato];
          return (
            <button
              key={stato}
              className={"segn-filtro" + (filtro === stato ? " is-active" : "")}
              aria-pressed={filtro === stato}
              disabled={n === 0}
              onClick={() => setFiltro(stato)}
              data-tono={st.tono}
            >
              <span aria-hidden>{st.icon}</span> {td(st.plurale, st.plurale)}{" "}
              <span className="segn-filtro-n">{n}</span>
            </button>
          );
        })}
      </div>

      {tab === "mappa" && <MappaSegnalazioni items={mostrati} />}

      {tab === "lista" && mostrati.length === 0 && (
        <p className="rif-nota">{td("Nessuna segnalazione in questo stato.", "Nessuna segnalazione in questo stato.")}</p>
      )}

      {tab === "lista" &&
        mostrati.map((s) => {
        const cat = CAT[s.categoria];
        const mappa = `https://www.google.com/maps?q=${s.lat},${s.lon}`;
        const st = STATO_BACHECA[statoBacheca(s.stato)];
        return (
          <article key={s.id} className="card segn-card">
            <GalleriaMedia bucket="segnalazioni" id={s.id} fotoPath={s.foto_path} fotoExtra={s.foto_extra} videoPath={s.video_path} alt={td("Foto della segnalazione", "Foto della segnalazione")} />
            <div className="segn-head">
              <span className="segn-cat">
                {cat?.icon} {cat ? td(cat.label, cat.label) : s.categoria}
              </span>
              <span className="segn-data">{quando(s.created_at)}</span>
            </div>
            <span className="segn-badge" data-tono={st.tono}>
              {st.icon} {td(st.label, st.label)}
              {s.stato === "risolta" && s.moderato_at && ` · ${quando(s.moderato_at)}`}
            </span>
            {s.descrizione && <p className="segn-desc">{s.descrizione}</p>}
            <a className="segn-luogo" href={mappa} target="_blank" rel="noreferrer">
              📍 {s.via ?? td("Apri sulla mappa", "Apri sulla mappa")}
            </a>
            {s.nome && <p className="segn-autore">{td("Segnalato da", "Segnalato da")} {s.nome}</p>}
            {(s.facebook || s.instagram) && (
              <p className="segn-social" style={{ display: "flex", gap: 14, flexWrap: "wrap", marginTop: 4 }}>
                {s.facebook && (
                  <a href={socialUrl("https://facebook.com/", s.facebook)} target="_blank" rel="noreferrer">
                    📘 {td("Facebook", "Facebook")}
                  </a>
                )}
                {s.instagram && (
                  <a href={socialUrl("https://instagram.com/", s.instagram)} target="_blank" rel="noreferrer">
                    📷 {td("Instagram", "Instagram")}
                  </a>
                )}
              </p>
            )}
          </article>
        );
      })}
    </div>
  );
}
