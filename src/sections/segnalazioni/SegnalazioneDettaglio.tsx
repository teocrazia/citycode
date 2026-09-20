import { useEffect, useState } from "react";
import { SkeletonLista } from "@/shared/ui/Skeleton";
import { Link, useParams } from "react-router-dom";
import { getSegnalazione } from "./data";
import { GalleriaMedia } from "@/shared/media/GalleriaMedia";
import { CATEGORIE, etichettaStato } from "./types";
import type { Segnalazione } from "./types";
import { useD } from "@/shared/i18n/lingua";

const CAT = Object.fromEntries(CATEGORIE.map((c) => [c.id, c]));

function quando(iso: string): string {
  return new Date(iso).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" });
}

function socialUrl(base: string, v: string): string {
  const s = v.trim();
  return /^https?:\/\//i.test(s) ? s : `${base}${s.replace(/^@/, "")}`;
}

/** Pagina di una singola segnalazione, apribile via link diretto /segnalazioni/:id. */
export function SegnalazioneDettaglio() {
  const td = useD();
  const { id } = useParams<{ id: string }>();
  const [item, setItem] = useState<Segnalazione | null | undefined>(undefined);

  useEffect(() => {
    let vivo = true;
    if (!id) { setItem(null); return; }
    getSegnalazione(id)
      .then((d) => vivo && setItem(d))
      .catch(() => vivo && setItem(null));
    return () => { vivo = false; };
  }, [id]);

  if (item === undefined) return <SkeletonLista n={1} foto />;

  if (item === null) {
    return (
      <div className="page page-center">
        <div className="coming-soon">
          <div className="coming-soon-icon" aria-hidden>🔍</div>
          <h1>{td("Segnalazione non disponibile", "Segnalazione non disponibile")}</h1>
          <p>{td("Potrebbe essere scaduta, non ancora pubblicata o rimossa.", "Potrebbe essere scaduta, non ancora pubblicata o rimossa.")}</p>
          <Link className="btn-secondario" style={{ marginTop: 14 }} to="/segnalazioni">
            {td("Vai alle segnalazioni", "Vai alle segnalazioni")}
          </Link>
        </div>
      </div>
    );
  }

  const cat = CAT[item.categoria];
  const mappa = `https://www.google.com/maps?q=${item.lat},${item.lon}`;

  return (
    <div className="page">
      <Link className="segn-luogo" to="/segnalazioni" style={{ display: "inline-block", marginBottom: 8 }}>
        ← {td("Segnalazioni", "Segnalazioni")}
      </Link>
      <article className="card segn-card">
        <GalleriaMedia bucket="segnalazioni" id={item.id} fotoPath={item.foto_path} fotoExtra={item.foto_extra} videoPath={item.video_path} alt={td("Foto della segnalazione", "Foto della segnalazione")} />
        <div className="segn-head">
          <span className="segn-cat">{cat?.icon} {cat ? td(cat.label, cat.label) : item.categoria}</span>
          <span className="segn-data">{quando(item.created_at)}</span>
        </div>
        {(() => {
          const st = etichettaStato(item.stato);
          return (
            <span className="segn-badge" data-tono={st.tono}>
              {st.icon} {td(st.label, st.label)}
              {item.stato === "risolta" && item.moderato_at && ` · ${quando(item.moderato_at)}`}
            </span>
          );
        })()}
        {item.descrizione && <p className="segn-desc">{item.descrizione}</p>}
        <a className="segn-luogo" href={mappa} target="_blank" rel="noreferrer">
          📍 {item.via ?? td("Apri sulla mappa", "Apri sulla mappa")}
        </a>
        {item.nome && <p className="segn-autore">{td("Segnalato da", "Segnalato da")} {item.nome}</p>}
        {(item.facebook || item.instagram) && (
          <p className="segn-social" style={{ display: "flex", gap: 14, flexWrap: "wrap", marginTop: 4 }}>
            {item.facebook && (
              <a href={socialUrl("https://facebook.com/", item.facebook)} target="_blank" rel="noreferrer">
                📘 {td("Facebook", "Facebook")}
              </a>
            )}
            {item.instagram && (
              <a href={socialUrl("https://instagram.com/", item.instagram)} target="_blank" rel="noreferrer">
                📷 {td("Instagram", "Instagram")}
              </a>
            )}
          </p>
        )}
      </article>
      <p className="rif-nota">
        ℹ️ {td(
          "Le segnalazioni sono inviate dai cittadini come servizio informativo: non sono verificate né rappresentano una posizione ufficiale dell'App.",
          "Le segnalazioni sono inviate dai cittadini come servizio informativo: non sono verificate né rappresentano una posizione ufficiale dell'App.",
        )}
      </p>
    </div>
  );
}
