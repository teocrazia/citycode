import { useEffect, useState } from "react";
import { SkeletonLista } from "@/shared/ui/Skeleton";
import { ErroreRete } from "@/shared/ui/ErroreRete";
import { useD } from "@/shared/i18n/lingua";
import { getPubblicati } from "./data";
import { GalleriaMedia } from "@/shared/media/GalleriaMedia";
import { CATEGORIE, iconaSpecie } from "./types";
import type { Animale } from "./types";
import { MappaAnimali } from "./MappaAnimali";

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
  const [items, setItems] = useState<Animale[]>([]);
  const [loading, setLoading] = useState(true);
  const [errore, setErrore] = useState(false);
  const [tick, setTick] = useState(0);
  const [tab, setTab] = useState<"lista" | "mappa">("lista");

  useEffect(() => {
    let vivo = true;
    setLoading(true);
    setErrore(false);
    getPubblicati()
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

  if (items.length === 0) {
    return (
      <div className="page page-center">
        <div className="coming-soon">
          <div className="coming-soon-icon" aria-hidden>🐾</div>
          <h1>{td("Ancora nessun annuncio", "Ancora nessun annuncio")}</h1>
          <p>{td("Gli annunci approvati compariranno qui.", "Gli annunci approvati compariranno qui.")}</p>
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

      {tab === "mappa" && <MappaAnimali items={items} />}

      {tab === "lista" &&
        items.map((a) => {
          const cat = CAT[a.categoria];
          const mappa = `https://www.google.com/maps?q=${a.lat},${a.lon}`;
          return (
            <article key={a.id} className="card segn-card">
              <GalleriaMedia bucket="animali" id={a.id} fotoPath={a.foto_path} fotoExtra={a.foto_extra} videoPath={a.video_path} alt={td("Foto dell'animale", "Foto dell'animale")} />
              <div className="segn-head">
                <span className="segn-cat">
                  {cat?.icon} {cat ? td(cat.label, cat.label) : a.categoria} · {iconaSpecie(a.specie)}
                </span>
                <span className="segn-data">{quando(a.created_at)}</span>
              </div>
              {a.descrizione && <p className="segn-desc">{a.descrizione}</p>}
              <a className="segn-luogo" href={mappa} target="_blank" rel="noreferrer">
                📍 {a.via ?? td("Apri sulla mappa", "Apri sulla mappa")}
              </a>
              {a.nome && <p className="segn-autore">{td("Pubblicato da", "Pubblicato da")} {a.nome}</p>}
              {(a.facebook || a.instagram) && (
                <p className="segn-social" style={{ display: "flex", gap: 14, flexWrap: "wrap", marginTop: 4 }}>
                  {a.facebook && (
                    <a href={socialUrl("https://facebook.com/", a.facebook)} target="_blank" rel="noreferrer">
                      📘 {td("Facebook", "Facebook")}
                    </a>
                  )}
                  {a.instagram && (
                    <a href={socialUrl("https://instagram.com/", a.instagram)} target="_blank" rel="noreferrer">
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
