import { useEffect, useRef, useState } from "react";
import { BrowserMultiFormatReader, type IScannerControls } from "@zxing/browser";
import { BarcodeFormat, DecodeHintType } from "@zxing/library";
import { useD } from "@/shared/i18n/lingua";
import { scansionaEan, type ProdottoScansionato } from "./scanner";
import { BIN_META } from "./rifiutologo";

type Stato = "camera" | "manuale" | "loading" | "risultato" | "vuoto";

// Solo codici a barre di prodotto (1D) → scansione più veloce e precisa.
const HINTS = new Map();
HINTS.set(DecodeHintType.POSSIBLE_FORMATS, [
  BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E,
]);

export function Scanner({ onChiudi }: { onChiudi: () => void }) {
  const td = useD();
  const videoRef = useRef<HTMLVideoElement>(null);
  // ZXing decodifica i fotogrammi via JS → funziona ovunque ci sia la fotocamera web (iOS incluso).
  const supported = typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;

  const [stato, setStato] = useState<Stato>(supported ? "camera" : "manuale");
  const [prodotto, setProdotto] = useState<ProdottoScansionato | null>(null);
  const [manuale, setManuale] = useState("");

  async function cerca(ean: string) {
    setStato("loading");
    const r = await scansionaEan(ean.trim()).catch(() => null);
    if (r && r.imballi.length) { setProdotto(r); setStato("risultato"); }
    else { setProdotto(r); setStato("vuoto"); }
  }

  // fotocamera + decodifica barcode con ZXing (cross-browser, iOS compreso)
  useEffect(() => {
    if (stato !== "camera") return;
    let controls: IScannerControls | null = null;
    let annullato = false;
    const reader = new BrowserMultiFormatReader(HINTS);
    reader
      .decodeFromVideoDevice(undefined, videoRef.current!, (result, _err, ctrl) => {
        if (annullato) { ctrl.stop(); return; }
        controls = ctrl;
        if (result) { ctrl.stop(); cerca(result.getText()); }
      })
      .then((c) => { if (annullato) c.stop(); else controls = c; })
      .catch(() => setStato("manuale")); // permesso negato / niente fotocamera
    return () => {
      annullato = true;
      controls?.stop();
    };
  }, [stato]);

  return (
    <div className="scan-overlay" role="dialog" aria-label={td("Scansiona prodotto", "Scansiona prodotto")}>
      <div className="scan-panel">
        <div className="scan-head">
          <strong>📷 {td("Scansiona un prodotto", "Scansiona un prodotto")}</strong>
          <button className="scan-x" onClick={onChiudi} aria-label={td("Chiudi", "Chiudi")}>✕</button>
        </div>

        {stato === "camera" && (
          <>
            <video ref={videoRef} className="scan-video" muted playsInline />
            <p className="rif-nota">{td("Inquadra il codice a barre del prodotto.", "Inquadra il codice a barre del prodotto.")}</p>
          </>
        )}

        {stato === "loading" && <div className="card">{td("Cerco il prodotto…", "Cerco il prodotto…")}</div>}

        {stato === "risultato" && prodotto && (
          <div className="scan-result">
            <p className="scan-nome">{prodotto.nome ?? td("Prodotto", "Prodotto")}{prodotto.marca ? ` · ${prodotto.marca}` : ""}</p>
            <ul className="butto-lista">
              {prodotto.imballi.map((i, k) => {
                const m = BIN_META[i.bin] ?? BIN_META.altro;
                return (
                  <li key={k} className="butto-row">
                    <span className="butto-oggetto">{i.forma ? `${i.forma} · ` : ""}{i.materiale}</span>
                    <span className="butto-bin" style={{ ["--c" as string]: m.colore }}>
                      <span aria-hidden>{m.icona}</span> {m.label}
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="rif-nota">
              {td(
                "Separa i componenti (es. tappo e contenitore) se di materiali diversi.",
                "Separa i componenti (es. tappo e contenitore) se di materiali diversi.",
              )}
            </p>
          </div>
        )}

        {stato === "vuoto" && (
          <div className="card avviso">
            {prodotto
              ? td(
                  "Prodotto trovato ma senza dati sull'imballaggio.",
                  "Prodotto trovato ma senza dati sull'imballaggio.",
                )
              : td("Prodotto non in archivio.", "Prodotto non in archivio.")}{" "}
            {td("Cerca l'oggetto nel glossario “Dove lo butto?”.", "Cerca l'oggetto nel glossario “Dove lo butto?”.")}
          </div>
        )}

        {(stato === "manuale" || stato === "vuoto" || stato === "risultato") && (
          <form
            className="scan-manuale"
            onSubmit={(e) => { e.preventDefault(); if (manuale.trim().length >= 6) cerca(manuale); }}
          >
            <input
              className="butto-search"
              inputMode="numeric"
              placeholder={td("Inserisci il codice a barre (EAN)", "Inserisci il codice a barre (EAN)")}
              value={manuale}
              onChange={(e) => setManuale(e.target.value.replace(/[^0-9]/g, ""))}
            />
            <button className="btn-primario" type="submit">{td("Cerca", "Cerca")}</button>
          </form>
        )}

        {!supported && stato === "manuale" && (
          <p className="rif-nota">
            {td(
              "La scansione con fotocamera non è disponibile su questo browser: inserisci il codice a mano.",
              "La scansione con fotocamera non è disponibile su questo browser: inserisci il codice a mano.",
            )}
          </p>
        )}
      </div>
    </div>
  );
}
