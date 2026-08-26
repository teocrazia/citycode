import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getLimitazioniAria, type LimitazioniAria } from "@/sections/aria/infoaria";

/**
 * Avviso in Home sulle limitazioni antismog: compare SOLO quando c'è davvero qualcosa da fare
 * (divieti in vigore, oppure che scattano domani / sono all'ultimo giorno). Con "nessuna
 * limitazione attiva" resta invisibile — in Home lo spazio va a ciò che cambia il comportamento
 * di chi legge, e da aprile a ottobre non ci sono misure attive.
 *
 * Il testo è quello ufficiale di Regione Lombardia, non riformulato; l'approfondimento con i
 * loghi E015/Regione e la data del dato sta in Protezione Civile.
 */
export function LimitazioniAriaHome() {
  const [d, setD] = useState<LimitazioniAria | null>(null);

  useEffect(() => {
    let vivo = true;
    getLimitazioniAria().then((x) => { if (vivo) setD(x); });
    return () => { vivo = false; };
  }, []);

  if (!d || d.livello === "nessuna") return null;

  return (
    <Link
      to="/protezione-civile"
      className={"aria-banner" + (d.livello === "attive" ? " is-attive" : "")}
    >
      <span className="aria-banner-icona" aria-hidden>🚗</span>
      <span className="aria-banner-testo">
        <strong>Limitazioni antismog</strong>
        <span>{d.testo}</span>
        <small>Fonte: InfoAria — Regione Lombardia via E015 · Dettagli →</small>
      </span>
    </Link>
  );
}
