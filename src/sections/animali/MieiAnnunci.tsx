import { useEffect, useState } from "react";
import { SkeletonLista } from "@/shared/ui/Skeleton";
import type { User } from "@supabase/supabase-js";
import { ErroreRete } from "@/shared/ui/ErroreRete";
import { chiudiAnnuncio, getMie } from "./data";
import { GalleriaMedia } from "@/shared/media/GalleriaMedia";
import { CATEGORIE, STATO_INFO, iconaSpecie } from "./types";
import type { Animale } from "./types";
import { useD } from "@/shared/i18n/lingua";

const CAT = Object.fromEntries(CATEGORIE.map((c) => [c.id, c]));

function quando(iso: string): string {
  return new Date(iso).toLocaleDateString("it-IT", { day: "numeric", month: "long" });
}

/** I miei annunci animali, con lo stato di lavorazione e la possibilità di chiuderli. */
export function MieiAnnunci({ user }: { user: User }) {
  const td = useD();
  const [items, setItems] = useState<Animale[] | null>(null);
  const [errore, setErrore] = useState(false);
  const [tick, setTick] = useState(0);
  const [confermaId, setConfermaId] = useState<string | null>(null);
  const [chiudendoId, setChiudendoId] = useState<string | null>(null);
  const [erroreChiusura, setErroreChiusura] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    setItems(null);
    setErrore(false);
    getMie(user.id)
      .then((d) => vivo && setItems(d))
      .catch(() => vivo && setErrore(true));
    return () => { vivo = false; };
  }, [user.id, tick]);

  if (errore) {
    return <div className="page"><ErroreRete onRiprova={() => setTick((t) => t + 1)} /></div>;
  }

  async function chiudi(id: string) {
    setChiudendoId(id);
    setErroreChiusura(null);
    try {
      await chiudiAnnuncio(id);
      setConfermaId(null);
      setTick((t) => t + 1);
    } catch (e) {
      setErroreChiusura(e instanceof Error ? e.message : "Operazione non riuscita.");
    } finally {
      setChiudendoId(null);
    }
  }

  if (items === null) return <SkeletonLista n={3} foto />;

  if (items.length === 0) {
    return (
      <div className="page page-center">
        <div className="coming-soon">
          <div className="coming-soon-icon" aria-hidden>📭</div>
          <h1>{td("Nessun annuncio", "Nessun annuncio")}</h1>
          <p>{td("Gli annunci che pubblichi compaiono qui, con il loro stato.", "Gli annunci che pubblichi compaiono qui, con il loro stato.")}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <h2 className="rif-sub" style={{ marginTop: 4 }}>{td("I miei annunci", "I miei annunci")}</h2>
      {items.map((a) => {
        const cat = CAT[a.categoria];
        const st = STATO_INFO[a.stato];
        const mappa = `https://www.google.com/maps?q=${a.lat},${a.lon}`;
        return (
          <article key={a.id} className="card segn-card">
            <GalleriaMedia bucket="animali" id={a.id} fotoPath={a.foto_path} fotoExtra={a.foto_extra} videoPath={a.video_path} inAttesa={a.foto_in_attesa} alt={td("Foto dell'animale", "Foto dell'animale")} />
            <div className="segn-head">
              <span className="segn-cat">
                {cat?.icon} {cat ? td(cat.label, cat.label) : a.categoria} · {iconaSpecie(a.specie)}
              </span>
              <span className="segn-data">{quando(a.created_at)}</span>
            </div>
            <span className="segn-badge" style={{ color: st.colore, borderColor: st.colore }}>
              {st.icon} {td(st.label, st.label)}
            </span>
            {a.descrizione && <p className="segn-desc">{a.descrizione}</p>}
            <a className="segn-luogo" href={mappa} target="_blank" rel="noreferrer">
              📍 {a.via ?? td("Apri sulla mappa", "Apri sulla mappa")}
            </a>
            {(a.stato === "pubblicata") && (
              <div className="segn-azioni">
                {confermaId === a.id ? (
                  <>
                    <button className="segn-azione" disabled={chiudendoId === a.id} onClick={() => chiudi(a.id)}>
                      {chiudendoId === a.id ? td("Chiudo…", "Chiudo…") : `🏁 ${td("Conferma", "Conferma")}`}
                    </button>
                    <button className="segn-azione" onClick={() => setConfermaId(null)}>{td("Annulla", "Annulla")}</button>
                  </>
                ) : (
                  <button className="segn-azione" onClick={() => setConfermaId(a.id)}>
                    🏁 {td("Segna come risolto", "Segna come risolto")}
                  </button>
                )}
              </div>
            )}
            {confermaId === a.id && erroreChiusura && <p className="onb-error">{erroreChiusura}</p>}
          </article>
        );
      })}
    </div>
  );
}
