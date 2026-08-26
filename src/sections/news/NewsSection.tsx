import { useEffect, useState } from "react";
import { SkeletonLista } from "@/shared/ui/Skeleton";
import { getNews } from "./data";
import type { News } from "./types";
import { ErroreRete } from "@/shared/ui/ErroreRete";

function quando(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("it-IT", { day: "numeric", month: "long" });
}

export function NewsSection() {
  const [items, setItems] = useState<News[]>([]);
  const [loading, setLoading] = useState(true);
  const [errore, setErrore] = useState(false);
  const [tick, setTick] = useState(0); // incrementato da "Riprova" per ricaricare

  useEffect(() => {
    let vivo = true;
    setLoading(true);
    setErrore(false);
    getNews()
      .then((d) => vivo && setItems(d))
      .catch(() => vivo && setErrore(true))
      .finally(() => vivo && setLoading(false));
    return () => {
      vivo = false;
    };
  }, [tick]);

  if (loading) return <SkeletonLista n={4} foto />;

  if (errore) {
    return <div className="page"><ErroreRete onRiprova={() => setTick((t) => t + 1)} /></div>;
  }

  if (items.length === 0) {
    return (
      <div className="page page-center">
        <div className="coming-soon">
          <div className="coming-soon-icon" aria-hidden>📰</div>
          <h1>Ancora nessuna news</h1>
          <p>Le notizie su Esempiopoli compariranno qui.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      {items.map((n) => (
        <article key={n.id} className="card segn-card">
          {n.image_url && <img className="segn-foto" src={n.image_url} alt={`Immagine dell'articolo: ${n.titolo}`} loading="lazy" />}
          <div className="news-body">
            {n.categoria && <span className="news-cat">{n.categoria}</span>}
            <h3 className="news-titolo">{n.titolo}</h3>
            <p className="news-riassunto">{n.riassunto}</p>
            <p className="news-meta">
              Fonte: {n.fonte}{n.pubblicato_il ? ` · ${quando(n.pubblicato_il)}` : ""}
            </p>
            <a className="news-leggi" href={n.url} target="_blank" rel="noreferrer">
              📖 Leggi l'articolo completo →
            </a>
          </div>
        </article>
      ))}
    </div>
  );
}
