// Analytics privacy-first con GoatCounter (niente cookie, niente dati personali).
// Attivo solo se è configurato VITE_GOATCOUNTER (il codice del sito, es. "esempiopoli").
// Finché non è impostato, tutte le funzioni sono no-op (nessuno script caricato).

const CODE = import.meta.env.VITE_GOATCOUNTER as string | undefined;

declare global {
  interface Window {
    goatcounter?: { count?: (vars?: { path?: string; title?: string; event?: boolean }) => void };
  }
}

let caricato = false;

/** Carica lo script GoatCounter una sola volta (senza conteggio automatico al load). */
function assicuraScript(): boolean {
  if (!CODE || typeof document === "undefined") return false;
  if (caricato) return true;
  caricato = true;
  const s = document.createElement("script");
  s.async = true;
  s.dataset.goatcounter = `https://${CODE}.goatcounter.com/count`;
  s.dataset.goatcounterSettings = JSON.stringify({ no_onload: true });
  s.src = "//gc.zgo.at/count.js";
  document.head.appendChild(s);
  return true;
}

/** Registra una visualizzazione di pagina (da chiamare a ogni cambio route). */
export function tracciaPagina(path: string): void {
  if (!assicuraScript()) return;
  const invia = () => window.goatcounter?.count?.({ path });
  if (window.goatcounter?.count) invia();
  else setTimeout(invia, 800); // lo script potrebbe non essere ancora pronto al primo giro
}
