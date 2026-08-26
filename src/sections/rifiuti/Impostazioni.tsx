import { useEffect, useState } from "react";
import { useD } from "@/shared/i18n/lingua";
import { getEsposizioni, getImpostazione } from "./data";
import { PromemoriaPush } from "./PromemoriaPush";
import { UTENZE } from "./types";
import type { Casa, Esposizione, Utenza } from "./types";

interface Gestore {
  nome?: string;
  sito?: string;
  numero_verde?: string;
  whatsapp?: string;
}

interface Props {
  casa: Casa;
  utenza: Utenza;
  onUtenza: (u: Utenza) => void;
  onCambiaVia: () => void;
}

export function Impostazioni({ casa, utenza, onUtenza, onCambiaVia }: Props) {
  const td = useD();
  const [espo, setEspo] = useState<Esposizione[]>([]);
  const [gestore, setGestore] = useState<Gestore | null>(null);

  useEffect(() => {
    Promise.all([getEsposizioni(), getImpostazione<Gestore>("gestore")]).then(
      ([e, g]) => {
        setEspo(e);
        setGestore(g);
      },
    );
  }, []);

  const zonaLabel =
    casa.zona === "citta"
      ? td("Città", "Città")
      : casa.zona === "misto"
        ? td("Misto", "Misto")
        : td("Centro", "Centro");

  return (
    <div className="page">
      <h2 className="rif-sub" style={{ marginTop: 4 }}>{td("La tua casa", "La tua casa")}</h2>
      <section className="card servizio">
        <p className="servizio-ind">
          🏠 <strong>{casa.viaNome}</strong>{" "}
          <span className={`zona-chip zona-${casa.zona}`}>{zonaLabel}</span>
        </p>
        <button className="btn-secondario" onClick={onCambiaVia}>
          {td("Cambia via", "Cambia via")}
        </button>
      </section>

      <h2 className="rif-sub">{td("Utenza predefinita", "Utenza predefinita")}</h2>
      <div className="utenza-switch" role="tablist">
        {UTENZE.map((u) => (
          <button
            key={u.id}
            role="tab"
            aria-selected={u.id === utenza}
            className={"utenza-btn" + (u.id === utenza ? " is-active" : "")}
            onClick={() => onUtenza(u.id)}
          >
            {td(u.label, u.label)}
          </button>
        ))}
      </div>

      <PromemoriaPush zona={casa.zona} utenza={utenza} />

      <h2 className="rif-sub">{td("Orari di esposizione", "Orari di esposizione")}</h2>
      {espo.map((e) => (
        <section key={e.zona} className="card servizio">
          <h3 className="servizio-nome">{e.zona === "citta" ? td("Città", "Città") : td("Centro", "Centro")}</h3>
          <p className="servizio-ind">{e.testo_generale}</p>
          <p className="servizio-orari">{e.testo_vetro}</p>
        </section>
      ))}

      <h2 className="rif-sub">{td("Contatti", "Contatti")}</h2>
      {gestore && (
        <section className="card servizio">
          <p className="servizio-ind">{gestore.nome}</p>
          <div className="servizio-azioni">
            {gestore.numero_verde && (
              <a className="btn-primario" href={`tel:${gestore.numero_verde.replace(/[^0-9]/g, "")}`}>
                📞 {gestore.numero_verde}
              </a>
            )}
            {gestore.whatsapp && (
              <a
                className="btn-secondario"
                href={`https://wa.me/39${gestore.whatsapp.replace(/[^0-9]/g, "")}`}
                target="_blank"
                rel="noreferrer"
              >
                {td("WhatsApp", "WhatsApp")}
              </a>
            )}
            {gestore.sito && (
              <a className="btn-secondario" href={gestore.sito} target="_blank" rel="noreferrer">
                {td("Sito", "Sito")}
              </a>
            )}
          </div>
        </section>
      )}

      <p className="rif-nota">
        {td(
          "Esempiopoli.city · servizio gratuito. Dati raccolta: gestore rifiuti locale.",
          "Esempiopoli.city · servizio gratuito. Dati raccolta: gestore rifiuti locale.",
        )}
      </p>
    </div>
  );
}
