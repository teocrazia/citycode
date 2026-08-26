import { MappaUnica } from "./MappaUnica";

export function MappaSection() {
  return (
    <div className="page mappa-page">
      <h2 className="rif-sub" style={{ marginTop: 4 }}>Mappa</h2>

      <MappaUnica className="map-full" controls />
      <p className="rif-nota">
        Attiva/disattiva i layer coi pulsanti sopra. Tocca un marker per i dettagli.
        Fonti: Telecamere e Varchi ZTL — gestore smart city locale · Aria (PM10) — ARPA Lombardia · DAE — registro
        AREU Lombardia · aree cani e fontanelle — fonti pubbliche geocodificate.
        Colonnine, distributori e parcheggi sono nella sezione <strong>Mobilità</strong>.
        Le mappe richiedono connessione.
      </p>
    </div>
  );
}
