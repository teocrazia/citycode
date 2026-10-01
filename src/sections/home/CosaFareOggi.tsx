import { Link } from "react-router-dom";
import { useD } from "@/shared/i18n/lingua";
import { Icona } from "@/app/icone";

/**
 * «Per te»: quattro scorciatoie grandi per le cose che si fanno più spesso (proposta G1).
 * Rimandano a sezioni che esistono già: nessun backend, nessun dato in più.
 * Tutto il resto sta nella griglia dei servizi, che l'utente può riordinare.
 */
const INTENTI = [
  { ic: "rifiuti", label: "Cosa butto", to: "/rifiuti" },
  { ic: "segnala", label: "Segnala", to: "/segnalazioni" },
  { ic: "eventi", label: "Stasera", to: "/eventi" },
  { ic: "ristoranti", label: "Mangiare", to: "/ristoranti" },
];

export function CosaFareOggi() {
  const td = useD();
  return (
    <section aria-label={td("Scorciatoie", "Scorciatoie")}>
      <h2 className="pertile-titolo">{td("Per te", "Per te")}</h2>
      <div className="pertile-row">
        {INTENTI.map((i) => (
          <Link key={i.to} to={i.to} className="pertile" viewTransition>
            <span className="pertile-ic" aria-hidden><Icona nome={i.ic} size={28} /></span>
            <span>{td(i.label, i.label)}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
