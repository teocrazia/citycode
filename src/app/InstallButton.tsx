import { useEffect, useState } from "react";
import { useD } from "@/shared/i18n/lingua";

/** Evento Chrome/Android per l'installazione PWA (non tipizzato nello standard DOM). */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function isIos(): boolean {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

/** Elenco benefici dell'installazione: componente proprio (non costante di modulo) perché usa
 * l'hook di traduzione `useD`, richiamabile solo dentro un componente React. */
function Benefici() {
  const td = useD();
  return (
    <ul className="install-benef">
      <li>🔔 <strong>{td("Promemoria rifiuti", "Promemoria rifiuti")}</strong>: {td("avviso la sera giusta su cosa esporre.", "avviso la sera giusta su cosa esporre.")}</li>
      <li>🚦 <strong>{td("Avvisi traffico", "Avvisi traffico")}</strong>: {td("notifica se c'è un incidente sulla tua strada.", "notifica se c'è un incidente sulla tua strada.")}</li>
      <li>⚡ <strong>{td("Accesso rapido", "Accesso rapido")}</strong>: {td("icona sulla Home, si apre a tutto schermo.", "icona sulla Home, si apre a tutto schermo.")}</li>
      <li>📶 {td("Funziona anche", "Funziona anche")} <strong>{td("offline", "offline")}</strong> {td("(calendario rifiuti, info utili).", "(calendario rifiuti, info utili).")}</li>
    </ul>
  );
}

/**
 * Installazione PWA, distinta per piattaforma:
 * - iPhone/iPad: niente prompt automatico → bottone che apre le istruzioni (Condividi → Aggiungi a Home).
 * - Android/Chrome/desktop: bottone di installazione DIRETTA (evento beforeinstallprompt, 1-tap).
 *   Se il prompt non è (ancora) disponibile, ripiego sulle istruzioni del menu browser.
 * - Già installata: niente pulsante.
 */
export function InstallButton() {
  const td = useD();
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(isStandalone());
  const [open, setOpen] = useState(false);
  const ios = isIos();

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferred(null);
      setOpen(false);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (installed) return null;

  async function installaOra() {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice;
    setDeferred(null);
  }

  // ANDROID/CHROME/DESKTOP con prompt disponibile → installazione diretta 1-tap.
  if (!ios && deferred) {
    return (
      <div className="install">
        <button className="install-btn" onClick={installaOra}>
          <span aria-hidden>⬇️</span> {td("Installa l'app", "Installa l'app")}
        </button>
      </div>
    );
  }

  // iPhone/iPad (e ripiego Android senza prompt) → bottone che apre le istruzioni.
  return (
    <div className="install">
      <button className="install-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span aria-hidden>{ios ? "📱" : "📲"}</span>{" "}
        {ios ? td("Installa su iPhone", "Installa su iPhone") : td("Come installare l'app", "Come installare l'app")}{" "}
        <span aria-hidden>{open ? "▲" : "▼"}</span>
      </button>

      {open && (
        <div className="install-help">
          <p className="install-sub" style={{ marginTop: 0 }}>
            {td("Gratis, in pochi secondi. Così puoi ricevere le", "Gratis, in pochi secondi. Così puoi ricevere le")}{" "}
            <strong>{td("notifiche", "notifiche")}</strong> {td("e aprirla come un'app vera.", "e aprirla come un'app vera.")}
          </p>
          <p className="install-perche">{td("Perché installarla:", "Perché installarla:")}</p>
          <Benefici />
          <p className="install-come">
            {ios ? (
              <>
                <strong>{td("Su iPhone/iPad:", "Su iPhone/iPad:")}</strong> {td("tocca il pulsante", "tocca il pulsante")}{" "}
                <strong>{td("Condividi", "Condividi")}</strong> {td(
                  "(il quadrato con la freccia verso l'alto, in fondo a Safari), scorri e tocca",
                  "(il quadrato con la freccia verso l'alto, in fondo a Safari), scorri e tocca",
                )}{" "}
                <strong>{td("Aggiungi a Home", "Aggiungi a Home")}</strong>, {td("poi", "poi")}{" "}
                <strong>{td("Aggiungi", "Aggiungi")}</strong>. {td("Apri l'app dall'icona e attiva le notifiche.", "Apri l'app dall'icona e attiva le notifiche.")}
              </>
            ) : (
              <>
                <strong>{td("Su Android:", "Su Android:")}</strong> {td("apri il", "apri il")}{" "}
                <strong>{td("menu del browser", "menu del browser")}</strong> (⋮) {td("e scegli", "e scegli")}{" "}
                <strong>{td("Installa app", "Installa app")}</strong> {td("o", "o")}{" "}
                <strong>{td("Aggiungi a schermata Home", "Aggiungi a schermata Home")}</strong>.
              </>
            )}
          </p>
        </div>
      )}
    </div>
  );
}
