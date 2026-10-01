import type { ReactNode } from "react";

/**
 * Le icone dell'app, un set unico (proposta G2, settembre 2026).
 *
 * Prima erano emoji: le disegna il telefono, quindi cambiavano tra iPhone e Android, mescolavano
 * illustrazioni e simboli piatti e da piccole si leggevano male. Ora sono disegni dentro l'app:
 * uguali ovunque, anche senza rete, e prendono il colore del testo che le contiene.
 *
 * Fonte: Tabler Icons (https://tabler.io/icons), licenza MIT — i tracciati sono copiati qui per
 * non dipendere da un pacchetto o da un CDN. Per aggiungerne una: prendi il contenuto del file
 * SVG «outline» e incollalo qui con la sua chiave.
 */
const TRACCIATI: Record<string, ReactNode> = {
  "segnala": <><path d='M9 11a3 3 0 1 0 6 0a3 3 0 0 0 -6 0'/><path d='M17.657 16.657l-4.243 4.243a2 2 0 0 1 -2.827 0l-4.244 -4.243a8 8 0 1 1 11.314 0z'/></>,
  "animali": <><path d='M14.7 13.5c-1.1 -2 -1.441 -2.5 -2.7 -2.5c-1.259 0 -1.736 .755 -2.836 2.747c-.942 1.703 -2.846 1.845 -3.321 3.291c-.097 .265 -.145 .677 -.143 .962c0 1.176 .787 2 1.8 2c1.259 0 3 -1 4.5 -1s3.241 1 4.5 1c1.013 0 1.8 -.823 1.8 -2c0 -.285 -.049 -.697 -.146 -.962c-.475 -1.451 -2.512 -1.835 -3.454 -3.538z'/><path d='M20.188 8.082a1.039 1.039 0 0 0 -.406 -.082h-.015c-.735 .012 -1.56 .75 -1.993 1.866c-.519 1.335 -.28 2.7 .538 3.052c.129 .055 .267 .082 .406 .082c.739 0 1.575 -.742 2.011 -1.866c.516 -1.335 .273 -2.7 -.54 -3.052z'/><path d='M9.474 9c.055 0 .109 0 .163 -.011c.944 -.128 1.533 -1.346 1.32 -2.722c-.203 -1.297 -1.047 -2.267 -1.932 -2.267c-.055 0 -.109 0 -.163 .011c-.944 .128 -1.533 1.346 -1.32 2.722c.204 1.293 1.048 2.267 1.933 2.267z'/><path d='M16.456 6.733c.214 -1.376 -.375 -2.594 -1.32 -2.722a1.164 1.164 0 0 0 -.162 -.011c-.885 0 -1.728 .97 -1.93 2.267c-.214 1.376 .375 2.594 1.32 2.722c.054 .007 .108 .011 .162 .011c.885 0 1.73 -.974 1.93 -2.267z'/><path d='M5.69 12.918c.816 -.352 1.054 -1.719 .536 -3.052c-.436 -1.124 -1.271 -1.866 -2.009 -1.866c-.14 0 -.277 .027 -.407 .082c-.816 .352 -1.054 1.719 -.536 3.052c.436 1.124 1.271 1.866 2.009 1.866c.14 0 .277 -.027 .407 -.082z'/></>,
  "eventi": <><path d='M4 5h2'/><path d='M5 4v2'/><path d='M11.5 4l-.5 2'/><path d='M18 5h2'/><path d='M19 4v2'/><path d='M15 9l-1 1'/><path d='M18 13l2 -.5'/><path d='M18 19h2'/><path d='M19 18v2'/><path d='M14 16.518l-6.518 -6.518l-4.39 9.58a1 1 0 0 0 1.329 1.329l9.579 -4.39z'/></>,
  "rifiuti": <><path d='M12 17l-2 2l2 2'/><path d='M10 19h9a2 2 0 0 0 1.75 -2.75l-.55 -1'/><path d='M8.536 11l-.732 -2.732l-2.732 .732'/><path d='M7.804 8.268l-4.5 7.794a2 2 0 0 0 1.506 2.89l1.141 .024'/><path d='M15.464 11l2.732 .732l.732 -2.732'/><path d='M18.196 11.732l-4.5 -7.794a2 2 0 0 0 -3.256 -.14l-.591 .976'/></>,
  "news": <><path d='M16 6h3a1 1 0 0 1 1 1v11a2 2 0 0 1 -4 0v-13a1 1 0 0 0 -1 -1h-10a1 1 0 0 0 -1 1v12a3 3 0 0 0 3 3h11'/><path d='M8 8l4 0'/><path d='M8 12l4 0'/><path d='M8 16l4 0'/></>,
  "traffico": <><path d='M7 2m0 5a5 5 0 0 1 5 -5h0a5 5 0 0 1 5 5v10a5 5 0 0 1 -5 5h0a5 5 0 0 1 -5 -5z'/><path d='M12 7m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0'/><path d='M12 12m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0'/><path d='M12 17m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0'/></>,
  "traffico-citta": <><path d='M4 20l16 0'/><path d='M9.4 10l5.2 0'/><path d='M7.8 15l8.4 0'/><path d='M6 20l5 -15h2l5 15'/></>,
  "mappa": <><path d='M12 18.5l-3 -1.5l-6 3v-13l6 -3l6 3l6 -3v7.5'/><path d='M9 4v13'/><path d='M15 7v5.5'/><path d='M21.121 20.121a3 3 0 1 0 -4.242 0c.418 .419 1.125 1.045 2.121 1.879c1.051 -.89 1.759 -1.516 2.121 -1.879z'/><path d='M19 18v.01'/></>,
  "comunicati": <><path d='M18 8a3 3 0 0 1 0 6'/><path d='M10 8v11a1 1 0 0 1 -1 1h-1a1 1 0 0 1 -1 -1v-5'/><path d='M12 8h0l4.524 -3.77a.9 .9 0 0 1 1.476 .692v12.156a.9 .9 0 0 1 -1.476 .692l-4.524 -3.77h-8a1 1 0 0 1 -1 -1v-4a1 1 0 0 1 1 -1h8'/></>,
  "mobilita": <><path d='M7 17m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0'/><path d='M17 17m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0'/><path d='M5 17h-2v-6l2 -5h9l4 5h1a2 2 0 0 1 2 2v4h-2m-4 0h-6m-6 -6h15m-6 0v-5'/></>,
  "pronto-soccorso": <><path d='M3 21l18 0'/><path d='M5 21v-16a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v16'/><path d='M9 21v-4a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2v4'/><path d='M10 9l4 0'/><path d='M12 7l0 4'/></>,
  "numeri": <><path d='M5 4h4l2 5l-2.5 1.5a11 11 0 0 0 5 5l1.5 -2.5l5 2v4a2 2 0 0 1 -2 2a16 16 0 0 1 -15 -15a2 2 0 0 1 2 -2'/></>,
  "protezione-civile": <><path d='M12 9v4'/><path d='M10.363 3.591l-8.106 13.534a1.914 1.914 0 0 0 1.636 2.871h16.214a1.914 1.914 0 0 0 1.636 -2.87l-8.106 -13.536a1.914 1.914 0 0 0 -3.274 0z'/><path d='M12 16h.01'/></>,
  // libro aperto: la guida della città si "sfoglia"
  "guida": <><path d='M3 19a9 9 0 0 1 9 0a9 9 0 0 1 9 0'/><path d='M3 6a9 9 0 0 1 9 0a9 9 0 0 1 9 0'/><path d='M3 6l0 13'/><path d='M12 6l0 13'/><path d='M21 6l0 13'/></>,
  "bussola": <><path d='M8 16l2 -6l6 -2l-2 6l-6 2'/><path d='M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0'/><path d='M12 3l0 2'/><path d='M12 19l0 2'/><path d='M3 12l2 0'/><path d='M19 12l2 0'/></>,
  "storia": <><path d='M15 19v-2a3 3 0 0 0 -6 0v2a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1v-14h4v3h3v-3h4v3h3v-3h4v14a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z'/><path d='M3 11l18 0'/></>,
  "ristoranti": <><path d='M19 3v12h-5c-.023 -3.681 .184 -7.406 5 -12zm0 12v6h-1v-3m-10 -14v17m-3 -17v3a3 3 0 1 0 6 0v-3'/></>,
  "comunita": <><path d='M19.5 12.572l-7.5 7.428l-7.5 -7.428a5 5 0 1 1 7.5 -6.566a5 5 0 1 1 7.5 6.572'/><path d='M12 6l-3.293 3.293a1 1 0 0 0 0 1.414l.543 .543c.69 .69 1.81 .69 2.5 0l1 -1a3.182 3.182 0 0 1 4.5 0l2.25 2.25'/><path d='M12.5 15.5l2 2'/><path d='M15 13l2 2'/></>,
  "autobus": <><path d='M6 17m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0'/><path d='M18 17m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0'/><path d='M4 17h-2v-11a1 1 0 0 1 1 -1h14a5 7 0 0 1 5 7v5h-2m-4 0h-8'/><path d='M16 5l1.5 7l4.5 0'/><path d='M2 10l15 0'/><path d='M7 5l0 5'/><path d='M12 5l0 5'/></>,
  "treni": <><path d='M21 13c0 -3.87 -3.37 -7 -10 -7h-8'/><path d='M3 15h16a2 2 0 0 0 2 -2'/><path d='M3 6v5h17.5'/><path d='M3 10l0 4'/><path d='M8 11l0 -5'/><path d='M13 11l0 -4.5'/><path d='M3 19l18 0'/></>,
  "sport": <><path d='M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0'/><path d='M5.65 5.65l12.7 12.7'/><path d='M5.65 18.35l12.7 -12.7'/><path d='M12 3a9 9 0 0 0 9 9'/><path d='M3 12a9 9 0 0 1 9 9'/></>,
  "cultura": <><path d='M4 4m0 2a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2z'/><path d='M8 4l0 16'/><path d='M16 4l0 16'/><path d='M4 8l4 0'/><path d='M4 16l4 0'/><path d='M4 12l16 0'/><path d='M16 8l4 0'/><path d='M16 16l4 0'/></>,
  "rassegna": <><path d='M5 4m0 1a1 1 0 0 1 1 -1h2a1 1 0 0 1 1 1v14a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1z'/><path d='M9 4m0 1a1 1 0 0 1 1 -1h2a1 1 0 0 1 1 1v14a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1z'/><path d='M5 8h4'/><path d='M9 16h4'/><path d='M13.803 4.56l2.184 -.53c.562 -.135 1.133 .19 1.282 .732l3.695 13.418a1.02 1.02 0 0 1 -.634 1.219l-.133 .041l-2.184 .53c-.562 .135 -1.133 -.19 -1.282 -.732l-3.695 -13.418a1.02 1.02 0 0 1 .634 -1.219l.133 -.041z'/><path d='M14 9l4 -1'/><path d='M16 16l3.923 -.98'/></>,
  "festival": <><path d='M10 12.057a1.9 1.9 0 0 0 .614 .743c1.06 .713 2.472 .112 3.043 -.919c.839 -1.513 -.022 -3.368 -1.525 -4.08c-2 -.95 -4.371 .154 -5.24 2.086c-1.095 2.432 .29 5.248 2.71 6.246c2.931 1.208 6.283 -.418 7.438 -3.255c1.36 -3.343 -.557 -7.134 -3.896 -8.41c-3.855 -1.474 -8.2 .68 -9.636 4.422c-1.63 4.253 .823 9.024 5.082 10.576c4.778 1.74 10.118 -.941 11.833 -5.59a9.354 9.354 0 0 0 .577 -2.813'/></>,
  "home": <><path d='M5 12l-2 0l9 -9l9 9l-2 0'/><path d='M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-7'/><path d='M9 21v-6a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2v6'/></>,
  "servizi": <><path d='M4 4m0 1a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z'/><path d='M14 4m0 1a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z'/><path d='M4 14m0 1a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z'/><path d='M14 14m0 1a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z'/></>,
  "aria": <><path d='M5 8h8.5a2.5 2.5 0 1 0 -2.34 -3.24'/><path d='M3 12h15.5a2.5 2.5 0 1 1 -2.34 3.24'/><path d='M4 16h5.5a2.5 2.5 0 1 1 -2.34 3.24'/></>,
  "farmacia": <><path d='M8 8v-2a2 2 0 0 1 2 -2h4a2 2 0 0 1 2 2v2'/><path d='M4 8m0 2a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2z'/><path d='M10 14h4'/><path d='M12 12v4'/></>,
  "cestino": <><path d='M4 7l16 0'/><path d='M10 11l0 6'/><path d='M14 11l0 6'/><path d='M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2 -2l1 -12'/><path d='M9 7v-3a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v3'/></>,
  // Croce bianca piena: il segno universale del pronto soccorso.
  "croce": <path fill='currentColor' stroke='none' d='M9.5 3h5v6h6v5h-6v6h-5v-6h-6v-5h6z'/>,
  // M della metropolitana, come la segnaletica milanese.
  "milano": <path d='M5 18.5V6.5l7 7l7 -7v12' strokeWidth={2.4}/>,
  // cassetta della posta: «La mia posta», con il pallino delle novità
  "posta": <><path d='M4 4m0 2a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2z'/><path d='M4 13h3l3 3h4l3 -3h3'/></>,
  "freccia": <><path d='M9 6l6 6l-6 6'/></>,
};

export type NomeIcona = keyof typeof TRACCIATI;

/** Disegna un'icona del set. Prende dimensione e colore dal testo intorno. */
export function Icona({ nome, size = 24, className }: { nome: string; size?: number | string; className?: string }) {
  const tracciato = TRACCIATI[nome];
  if (!tracciato) return null;
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
    >
      {tracciato}
    </svg>
  );
}
