import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getAllerta, testoSuColore, type Allerta } from "@/sections/allerta/allerta";

/**
 * Banner allerta Protezione Civile in home. Compare SOLO se c'è un'allerta gialla o superiore.
 * Porta alla sezione dedicata (non ad allertaLOM): lì ci sono legenda, loghi ufficiali e il dettaglio
 * per rischio, come richiedono le linee guida di Regione Lombardia.
 */
export function AllertaHome() {
  const [a, setA] = useState<Allerta | null>(null);

  useEffect(() => {
    let vivo = true;
    getAllerta().then((d) => vivo && setA(d));
    return () => { vivo = false; };
  }, []);

  if (!a) return null;

  return (
    <Link
      className="allerta-banner"
      style={{ background: a.colore, color: testoSuColore(a.colore) }}
      to="/protezione-civile"
    >
      <span className="allerta-ic" aria-hidden>⚠️</span>
      <span className="allerta-txt">
        <strong>{a.label}</strong> — Allerte di Protezione Civile, {a.quando} a Esempiopoli
        <span className="allerta-cta">Dettagli →</span>
      </span>
    </Link>
  );
}
