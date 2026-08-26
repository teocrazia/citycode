/**
 * Tile "in arrivo" mostrate solo nella griglia della Home (non nella nav in basso).
 * Toccandole portano a una pagina ComingSoon. Quando una sarà pronta, diventerà una
 * sezione vera (in SECTIONS) con la sua route.
 */
export interface FutureTile {
  path: string;
  label: string;
  icon: string;
  color: string;
  description: string;
}

export const FUTURE_TILES: FutureTile[] = [
  {
    path: "/pronto-soccorso",
    label: "Stato Pronto Soccorso",
    icon: "🚑",
    color: "#b3261e",
    description:
      "Affollamento e persone in attesa nei Pronto Soccorso di Esempiopoli e dintorni, in tempo reale. In attivazione tramite l'ecosistema E015 di Regione Lombardia.",
  },
];
