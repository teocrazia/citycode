import { useEffect, useState } from "react";
import { SkeletonLista } from "@/shared/ui/Skeleton";
import { getStoria } from "./data";
import type { Articolo } from "./data";

const TZ = "Europe/Rome";
function dataLabel(iso: string): string {
  return new Date(iso).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric", timeZone: TZ });
}

export function StoriaSection() {
  const [items, setItems] = useState<Articolo[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let vivo = true;
    getStoria()
      .then((d) => vivo && setItems(d))
      .catch(() => vivo && setItems([]))
      .finally(() => vivo && setLoading(false));
    return () => { vivo = false; };
  }, []);

  if (loading) return <SkeletonLista n={3} foto />;

  return (
    <div className="page">
      <h1 className="onb-title" style={{ marginTop: 4 }}>Storia di Esempiopoli</h1>
      <p className="onb-sub">Racconti e curiosità sulla città, dalle pagine del territorio.</p>

      {items.length === 0 ? (
        <div className="page-center" style={{ minHeight: "42vh" }}>
          <div className="coming-soon">
            <div className="coming-soon-icon" aria-hidden>🏰</div>
            <h1>Presto i primi racconti</h1>
            <p>Qui troverai storie e aneddoti su Esempiopoli, curati insieme alle pagine locali.</p>
          </div>
        </div>
      ) : (
        items.map((a) => {
          const foto = a.images && a.images.length ? a.images : a.image_url ? [a.image_url] : [];
          return (
          <article key={a.id} className="card storia-card">
            {foto.length > 0 && (
              <div className={"storia-gallery" + (foto.length > 1 ? " multi" : "")}>
                {foto.map((url, i) => (
                  <img key={i} className="storia-gimg" src={url} alt={`${a.titolo} — immagine ${i + 1}`} loading="lazy" />
                ))}
              </div>
            )}
            <div className="storia-body">
              <h2 className="storia-titolo">{a.titolo}</h2>
              <p className="storia-meta">{dataLabel(a.created_at)}{a.autore ? ` · ${a.autore}` : ""}</p>
              <p className="storia-testo">{a.contenuto}</p>
            </div>
          </article>
          );
        })
      )}
      <p className="rif-nota" style={{ marginTop: 12 }}>
        Fonte: contenuti a cura delle pagine locali del territorio.
      </p>
    </div>
  );
}
