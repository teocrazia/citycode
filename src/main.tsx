import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router-dom";
import { router } from "@/app/router";
import { LinguaProvider } from "@/shared/i18n/lingua";
import { StatoUtenteProvider } from "@/shared/moderazione/StatoUtente";
// Font self-hosted (no CDN Google → nessun trasferimento IP a terzi)
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/space-grotesk/500.css";
import "@fontsource/space-grotesk/600.css";
import "@fontsource/space-grotesk/700.css";
import "@/app/styles.css";

// Aggiornamento PWA: il SW custom fa skipWaiting()+clientsClaim(), ma la pagina già
// aperta continua a girare col JS vecchio finché non viene ricaricata. Senza questo,
// dopo un deploy l'app installata resta indietro (es. la push traffico falliva con
// codice cache vecchio). Qui ricarichiamo quando un NUOVO service worker prende il
// controllo, con guardia per non ricaricare alla primissima installazione.
if ("serviceWorker" in navigator) {
  const avevaController = Boolean(navigator.serviceWorker.controller);
  let ricaricando = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (ricaricando || !avevaController) return; // prima installazione: niente reload
    ricaricando = true;
    window.location.reload();
  });
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <LinguaProvider>
      {/* Stato moderazione dell'account: regolamento accettato e sospensione (migration 0076). */}
      <StatoUtenteProvider>
        <RouterProvider router={router} />
      </StatoUtenteProvider>
    </LinguaProvider>
  </StrictMode>,
);
