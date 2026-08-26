import { Link } from "react-router-dom";
import { useD } from "@/shared/i18n/lingua";
import { APPS, AppGlyph } from "@/app/apps";

/** Scorciatoie per intento: rimandano a sezioni già esistenti (nessun backend). */
type Intento = { emoji: string; label: string; to: string; cross?: boolean };

const FARMACIE_APP = APPS.find((a) => a.to === "/farmacie")!;

const INTENTI: Intento[] = [
  { emoji: "🗑️", label: "Cosa butto?", to: "/rifiuti" },
  { emoji: "💊", label: "Farmacia di turno", to: "/farmacie", cross: true },
  { emoji: "🎉", label: "Stasera", to: "/eventi" },
  { emoji: "🍽️", label: "Mangiare fuori", to: "/ristoranti" },
  { emoji: "🏛️", label: "Visitare", to: "/guida" },
  { emoji: "📍", label: "Segnala", to: "/segnalazioni" },
];

/** Fascia "Cosa vuoi fare oggi?" in cima alla Home: discovery per intento. */
export function CosaFareOggi() {
  const td = useD();
  return (
    <section className="cfo" aria-label={td("Cosa vuoi fare oggi", "Cosa vuoi fare oggi")}>
      <h2 className="cfo-title">{td("Cosa vuoi fare oggi?", "Cosa vuoi fare oggi?")}</h2>
      <div className="cfo-row">
        {INTENTI.map((i) => (
          <Link key={i.to} to={i.to} className="cfo-chip" viewTransition>
            <span className="cfo-emoji" aria-hidden>
              {i.cross ? <AppGlyph app={FARMACIE_APP} crossColor={FARMACIE_APP.color} /> : i.emoji}
            </span>
            <span className="cfo-label">{td(i.label, i.label)}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
