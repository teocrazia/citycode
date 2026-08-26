import { useEffect, useState } from "react";
import { SkeletonCard } from "@/shared/ui/Skeleton";
import { useD } from "@/shared/i18n/lingua";
import { getCentri, getImpostazione } from "./data";
import type { Centro } from "./types";

interface Ingombranti {
  prenotazione_url?: string;
  numero_verde?: string;
  orari_numero_verde?: string;
  richiede?: string;
  costo?: string;
  max_pezzi?: number;
  esposizione?: string;
}

const GIORNI: Record<string, string> = {
  lun: "Lun", mar: "Mar", mer: "Mer", gio: "Gio",
  ven: "Ven", sab: "Sab", dom: "Dom",
};

export function Servizi() {
  const td = useD();
  const [centri, setCentri] = useState<Centro[]>([]);
  const [ing, setIng] = useState<Ingombranti | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let vivo = true;
    Promise.all([getCentri(), getImpostazione<Ingombranti>("ingombranti")])
      .then(([c, i]) => {
        if (!vivo) return;
        setCentri(c);
        setIng(i);
      })
      .finally(() => vivo && setLoading(false));
    return () => {
      vivo = false;
    };
  }, []);

  return (
    <div className="page">
      <h2 className="rif-sub" style={{ marginTop: 4 }}>{td("Isole ecologiche", "Isole ecologiche")}</h2>
      {loading && <SkeletonCard />}
      {centri.map((c) => (
        <section key={c.id} className="card servizio">
          <h3 className="servizio-nome">{c.nome}</h3>
          {c.indirizzo && <p className="servizio-ind">📍 {c.indirizzo}</p>}
          {c.orari && (
            <p className="servizio-orari">
              🕒{" "}
              {Object.entries(c.orari)
                .map(([g, o]) => `${td(GIORNI[g] ?? g, GIORNI[g] ?? g)} ${o}`)
                .join(" · ")}
            </p>
          )}
          {c.materiali.length > 0 && (
            <div className="materiali">
              {c.materiali.map((m) => (
                <span key={m} className="materiale">{m}</span>
              ))}
            </div>
          )}
          {c.accesso && <p className="servizio-accesso">🪪 {c.accesso}</p>}
          {c.note && <p className="servizio-note">{c.note}</p>}
        </section>
      ))}

      <h2 className="rif-sub">{td("Ritiro ingombranti", "Ritiro ingombranti")}</h2>
      {ing && (
        <section className="card servizio">
          <p className="servizio-ind">
            {td("Fino a", "Fino a")} <strong>{ing.max_pezzi} {td("pezzi", "pezzi")}</strong> {td("per ritiro.", "per ritiro.")}
            {ing.costo && <> {ing.costo}.</>}
          </p>
          {ing.esposizione && <p className="servizio-orari">🕒 {td("Esposizione", "Esposizione")} {ing.esposizione}.</p>}
          {ing.richiede && <p className="servizio-accesso">{td("Serve", "Serve")}: {ing.richiede}.</p>}
          <div className="servizio-azioni">
            {ing.prenotazione_url && (
              <a className="btn-primario" href={ing.prenotazione_url} target="_blank" rel="noreferrer">
                {td("Prenota online", "Prenota online")}
              </a>
            )}
            {ing.numero_verde && (
              <a className="btn-secondario" href={`tel:${ing.numero_verde.replace(/[^0-9]/g, "")}`}>
                📞 {ing.numero_verde}
              </a>
            )}
          </div>
          {ing.orari_numero_verde && (
            <p className="servizio-note">{td("Numero verde", "Numero verde")}: {ing.orari_numero_verde}</p>
          )}
        </section>
      )}
    </div>
  );
}
