import { useState } from "react";

// Webcam live della piazza principale — diretta YouTube.
// youtube-nocookie per non profilare finché l'utente non avvia la diretta.
const LIVE = "https://example.com/webcam-live"; // ⬅️ la webcam della TUA città, se ne hai una

/** Card in home: tocca per aprire la diretta della piazza (caricata solo su richiesta). */
export function WebcamHome() {
  const [on, setOn] = useState(false);

  if (on) {
    return (
      <div className="webcam-card">
        <div className="webcam-frame">
          <iframe
            src={LIVE}
            title="Webcam live — Piazza Grande, Esempiopoli"
            allow="autoplay; encrypted-media; picture-in-picture"
            allowFullScreen
            loading="lazy"
          />
        </div>
      </div>
    );
  }

  return (
    <button className="webcam-card webcam-btn" onClick={() => setOn(true)}>
      <span className="webcam-ic" aria-hidden>📹</span>
      <span className="webcam-txt">
        <strong>Webcam live · Piazza Grande</strong>
        <span className="webcam-cta">Tocca per la diretta ▶</span>
      </span>
    </button>
  );
}
