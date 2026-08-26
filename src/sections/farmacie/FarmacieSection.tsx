import { useEffect, useState } from "react";
import { SkeletonCard } from "@/shared/ui/Skeleton";
import { ErroreRete } from "@/shared/ui/ErroreRete";
import { useD } from "@/shared/i18n/lingua";
import { getFarmacieGiorni, type FarmacieGiorno } from "./data";

const GIORNO_LABEL: Record<FarmacieGiorno["chiave"], string> = {
  ieri: "Ieri",
  oggi: "Oggi",
  domani: "Domani",
};

export function FarmacieSection() {
  const td = useD();
  const [giorni, setGiorni] = useState<FarmacieGiorno[] | null>(null);
  const [errore, setErrore] = useState(false);
  const [tick, setTick] = useState(0);
  const [sel, setSel] = useState<"ieri" | "oggi" | "domani">("oggi");

  useEffect(() => {
    let vivo = true;
    setGiorni(null);
    setErrore(false);
    getFarmacieGiorni()
      .then((d) => vivo && setGiorni(d))
      .catch(() => vivo && setErrore(true));
    return () => { vivo = false; };
  }, [tick]);

  if (errore) {
    return (
      <div className="page">
        <h2 className="rif-sub" style={{ marginTop: 4 }}>{td("Farmacia di turno", "Farmacia di turno")}</h2>
        <ErroreRete onRiprova={() => setTick((t) => t + 1)} />
      </div>
    );
  }

  const attivo = giorni?.find((g) => g.chiave === sel);
  const items = attivo?.items ?? [];

  return (
    <div className="page">
      <h2 className="rif-sub" style={{ marginTop: 4 }}>{td("Farmacia di turno", "Farmacia di turno")}</h2>

      {giorni !== null && (
        <div className="segn-toggle" role="tablist" aria-label={td("Scegli il giorno", "Scegli il giorno")}>
          {giorni.map((g) => (
            <button
              key={g.chiave}
              className={"segn-toggle-btn" + (sel === g.chiave ? " is-active" : "")}
              onClick={() => setSel(g.chiave)}
              role="tab"
              aria-selected={sel === g.chiave}
            >
              {td(GIORNO_LABEL[g.chiave], GIORNO_LABEL[g.chiave])}
            </button>
          ))}
        </div>
      )}

      {giorni === null ? (
        <SkeletonCard />
      ) : items.length === 0 ? (
        <div className="card avviso">
          {td("Nessun dato disponibile per", "Nessun dato disponibile per")}{" "}
          {td(GIORNO_LABEL[attivo?.chiave ?? "oggi"], GIORNO_LABEL[attivo?.chiave ?? "oggi"]).toLowerCase()}.{" "}
          {td("Numero verde del gestore farmacie o n. unico 1100.", "Numero verde del gestore farmacie o n. unico 1100.")}
        </div>
      ) : (
        <div className="card farmacia-card">
          {items.map((f) => (
            <div key={f.nome} className="farmacia-item">
              <p className="farmacia-nome">{f.nome}</p>
              <p className="farmacia-indirizzo">
                {f.indirizzo}{f.localita ? ` · ${f.localita}` : ""}
              </p>
              {f.orario && <p className="farmacia-orario">🕒 {f.orario}</p>}
              {f.telefono && (
                <a className="farmacia-tel" href={`tel:${f.telefono.replace(/\s/g, "")}`}>
                  📞 {td("Chiama", "Chiama")} {f.telefono}
                </a>
              )}
            </div>
          ))}
        </div>
      )}

      <p className="rif-nota">
        {td("Fonte: Federfarma provinciale. Il turno va dalle 8:30 alle 8:30 del giorno dopo.",
          "Fonte: Federfarma provinciale. Il turno va dalle 8:30 alle 8:30 del giorno dopo.")}
      </p>
    </div>
  );
}
