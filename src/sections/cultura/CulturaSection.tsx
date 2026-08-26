import { useEffect, useState } from "react";
import { SkeletonLista } from "@/shared/ui/Skeleton";
import { ErroreRete } from "@/shared/ui/ErroreRete";
import { LUOGHI_CULTURALI, type TipoLuogo } from "./luoghi";
import { getProgrammazione, perFilm } from "./data";

const ICONA: Record<TipoLuogo, string> = { cinema: "🎬", teatro: "🎭" };

function giornoBreve(iso: string): string {
  return new Date(`${iso}T12:00:00`).toLocaleDateString("it-IT", { weekday: "short", day: "numeric", month: "short" });
}

function Programmazione({ cinemaId }: { cinemaId: string }) {
  const [stato, setStato] = useState<"load" | "ok" | "err">("load");
  const [film, setFilm] = useState<ReturnType<typeof perFilm>>([]);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let vivo = true;
    setStato("load");
    getProgrammazione(cinemaId)
      .then((d) => { if (vivo) { setFilm(perFilm(d)); setStato("ok"); } })
      .catch(() => vivo && setStato("err"));
    return () => { vivo = false; };
  }, [cinemaId, tick]);

  if (stato === "load") return <SkeletonLista n={2} />;
  if (stato === "err") return <ErroreRete onRiprova={() => setTick((t) => t + 1)} />;
  if (film.length === 0) {
    return <p className="rif-nota">Programmazione non disponibile al momento.</p>;
  }

  return (
    <div style={{ marginTop: 10 }}>
      {film.map((f) => (
        <div key={f.film} className="card" style={{ padding: "10px 14px", marginBottom: 8 }}>
          <p style={{ margin: "0 0 6px", fontWeight: 700 }}>{f.film}</p>
          {f.giorni.map((g) => (
            <p key={g.giorno} className="rif-nota" style={{ margin: "2px 0" }}>
              <strong>{giornoBreve(g.giorno)}</strong> · {g.orari.join(" · ")}
            </p>
          ))}
        </div>
      ))}
    </div>
  );
}

export function CulturaSection() {
  return (
    <div className="page">
      <h2 className="rif-sub" style={{ marginTop: 4 }}>Cinema e teatri</h2>
      <p className="rif-nota" style={{ marginTop: 0 }}>
        I luoghi culturali di Esempiopoli e dintorni, con la programmazione dove disponibile.
      </p>

      {LUOGHI_CULTURALI.map((l) => (
        <section key={l.id} className="card" style={{ padding: "14px 16px", marginBottom: 14 }}>
          <p style={{ margin: "0 0 4px", fontWeight: 700, fontSize: 17 }}>
            {ICONA[l.tipo]} {l.nome}
          </p>
          <p className="rif-nota" style={{ margin: "0 0 4px" }}>📍 {l.indirizzo}</p>
          {l.telefono && (
            <p className="rif-nota" style={{ margin: "0 0 4px" }}>
              📞 <a href={`tel:${l.telefono.replace(/\s/g, "")}`}>{l.telefono}</a>
            </p>
          )}
          <p style={{ margin: "6px 0" }}>{l.descrizione}</p>

          {l.programmazioneLive ? (
            <Programmazione cinemaId={l.id} />
          ) : (
            l.nota && <p className="card avviso" style={{ marginTop: 8 }}>{l.nota}</p>
          )}

          <p style={{ marginTop: 10 }}>
            <a className="btn-secondario" href={l.sito} target="_blank" rel="noreferrer">
              🌐 Sito ufficiale
            </a>
          </p>
        </section>
      ))}

      <p className="rif-nota">
        Fonte: siti ufficiali dei singoli luoghi e del Comune di Esempiopoli.
      </p>
    </div>
  );
}
