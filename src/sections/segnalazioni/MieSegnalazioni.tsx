import { useEffect, useState } from "react";
import { SkeletonLista } from "@/shared/ui/Skeleton";
import { Link } from "react-router-dom";
import type { User } from "@supabase/supabase-js";
import { ErroreRete } from "@/shared/ui/ErroreRete";
import { chiudiSegnalazione, getMie, linkSegnalazione } from "./data";
import { GalleriaMedia } from "@/shared/media/GalleriaMedia";
import { CATEGORIE, STATO_INFO } from "./types";
import type { Segnalazione } from "./types";
import { useD } from "@/shared/i18n/lingua";

const CAT = Object.fromEntries(CATEGORIE.map((c) => [c.id, c]));

function quando(iso: string): string {
  return new Date(iso).toLocaleDateString("it-IT", { day: "numeric", month: "long" });
}

/** Le segnalazioni inviate dall'utente, con lo stato di lavorazione (in verifica/pubblicata/…). */
export function MieSegnalazioni({ user }: { user: User }) {
  const td = useD();
  const [items, setItems] = useState<Segnalazione[] | null>(null);
  const [errore, setErrore] = useState(false);
  const [tick, setTick] = useState(0);
  const [copiato, setCopiato] = useState<string | null>(null);
  const [confermaId, setConfermaId] = useState<string | null>(null);
  const [chiudendoId, setChiudendoId] = useState<string | null>(null);
  const [erroreChiusura, setErroreChiusura] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    setItems(null);
    setErrore(false);
    getMie()
      .then((d) => vivo && setItems(d))
      .catch(() => vivo && setErrore(true));
    return () => { vivo = false; };
  }, [user.id, tick]);

  if (errore) {
    return <div className="page"><ErroreRete onRiprova={() => setTick((t) => t + 1)} /></div>;
  }

  async function copiaLink(id: string) {
    try {
      await navigator.clipboard.writeText(linkSegnalazione(id));
      setCopiato(id);
      setTimeout(() => setCopiato((c) => (c === id ? null : c)), 2000);
    } catch { /* clipboard non disponibile */ }
  }

  async function chiudi(id: string) {
    setChiudendoId(id);
    setErroreChiusura(null);
    try {
      await chiudiSegnalazione(id);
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
          <h1>{td("Nessuna segnalazione", "Nessuna segnalazione")}</h1>
          <p>{td("Le segnalazioni che invii compaiono qui, con il loro stato.", "Le segnalazioni che invii compaiono qui, con il loro stato.")}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <h2 className="rif-sub" style={{ marginTop: 4 }}>{td("Le mie segnalazioni", "Le mie segnalazioni")}</h2>
      {items.map((s) => {
        const cat = CAT[s.categoria];
        const st = STATO_INFO[s.stato];
        const mappa = `https://www.google.com/maps?q=${s.lat},${s.lon}`;
        return (
          <article key={s.id} className="card segn-card">
            <GalleriaMedia bucket="segnalazioni" id={s.id} fotoPath={s.foto_path} fotoExtra={s.foto_extra} videoPath={s.video_path} inAttesa={s.foto_in_attesa} alt={td("Foto della segnalazione", "Foto della segnalazione")} />
            <div className="segn-head">
              <span className="segn-cat">{cat?.icon} {cat ? td(cat.label, cat.label) : s.categoria}</span>
              <span className="segn-data">{quando(s.created_at)}</span>
            </div>
            <span className="segn-badge" data-tono={st.tono}>
              {st.icon} {td(st.label, st.label)}
            </span>
            {s.descrizione && <p className="segn-desc">{s.descrizione}</p>}
            <a className="segn-luogo" href={mappa} target="_blank" rel="noreferrer">
              📍 {s.via ?? td("Apri sulla mappa", "Apri sulla mappa")}
            </a>
            {s.risposta && (
              <div className="segn-risposta">
                <span className="segn-risposta-tit">🔔 {td("Aggiornamento", "Aggiornamento")}</span>
                <p>{s.risposta}</p>
              </div>
            )}
            <div className="segn-azioni">
              <Link className="segn-azione" to={`/segnalazioni/${s.id}`}>🔗 {td("Apri", "Apri")}</Link>
              <button className="segn-azione" onClick={() => copiaLink(s.id)}>
                {copiato === s.id ? `✓ ${td("Copiato", "Copiato")}` : `📋 ${td("Copia link", "Copia link")}`}
              </button>
              {(s.stato === "pubblicata" || s.stato === "in_carico") && (
                confermaId === s.id ? (
                  <>
                    <button className="segn-azione" disabled={chiudendoId === s.id} onClick={() => chiudi(s.id)}>
                      {chiudendoId === s.id ? td("Chiudo…", "Chiudo…") : `🏁 ${td("Conferma", "Conferma")}`}
                    </button>
                    <button className="segn-azione" onClick={() => setConfermaId(null)}>{td("Annulla", "Annulla")}</button>
                  </>
                ) : (
                  <button className="segn-azione" onClick={() => setConfermaId(s.id)}>
                    🏁 {td("Segna come risolta", "Segna come risolta")}
                  </button>
                )
              )}
            </div>
            {confermaId === s.id && erroreChiusura && <p className="onb-error">{erroreChiusura}</p>}
          </article>
        );
      })}
    </div>
  );
}
