import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useD } from "@/shared/i18n/lingua";
import { getCentri, getVieConCoord, getZoneGeo, norm } from "./data";
import type { Casa, Via, Zona } from "./types";

const CENTRO: L.LatLngTuple = [45.0, 9.0];

function zonaLabel(z: Zona, td: (chiave: string, itFallback: string) => string): string {
  return z === "citta"
    ? td("Città", "Città")
    : z === "misto"
      ? td("Misto", "Misto")
      : td("Centro", "Centro");
}

function distanza(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const dLat = aLat - bLat;
  const dLon = (aLon - bLon) * Math.cos((aLat * Math.PI) / 180);
  return dLat * dLat + dLon * dLon; // sufficiente per confronto "più vicina"
}

export function Mappa({
  casa,
  onSetCasa,
}: {
  casa?: Casa | null;
  onSetCasa: (c: Casa) => void;
}) {
  const td = useD();
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const vieRef = useRef<Via[]>([]);
  const popupRef = useRef<L.Popup | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [vie, setVie] = useState<Via[]>([]);
  const [q, setQ] = useState("");

  function viaToCasa(v: Via): Casa {
    return { viaId: v.id, viaNome: v.nome, zona: v.zona, note: v.note, lat: v.lat, lon: v.lon };
  }
  function viaPiuVicina(lat: number, lon: number): Via | null {
    let best: Via | null = null, bestD = Infinity;
    for (const v of vieRef.current) {
      if (v.lat == null || v.lon == null) continue;
      const d = distanza(lat, lon, v.lat, v.lon);
      if (d < bestD) { bestD = d; best = v; }
    }
    return best;
  }
  function apriPopupVia(v: Via, latlng: L.LatLngExpression) {
    const map = mapRef.current;
    if (!map) return;
    const id = `imposta-${v.id}`;
    popupRef.current?.remove();
    popupRef.current = L.popup()
      .setLatLng(latlng)
      .setContent(
        `<div style="text-align:center">
           <strong>${v.nome}</strong><br>
           <span style="color:#6b7088">${zonaLabel(v.zona, td)}</span><br>
           <button id="${id}" style="margin-top:6px;background:#4867a8;color:#fff;border:none;border-radius:8px;padding:6px 12px;font-weight:600">${td("Imposta come casa", "Imposta come casa")}</button>
         </div>`,
      )
      .openOn(map);
    setTimeout(() => {
      document.getElementById(id)?.addEventListener("click", () => {
        onSetCasa(viaToCasa(v));
        popupRef.current?.remove();
      });
    }, 0);
  }
  function usaGps() {
    if (!navigator.geolocation) {
      setErrore(td("GPS non disponibile su questo dispositivo.", "GPS non disponibile su questo dispositivo."));
      return;
    }
    setGpsBusy(true);
    setErrore(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsBusy(false);
        const best = viaPiuVicina(pos.coords.latitude, pos.coords.longitude);
        if (!best) { setErrore(td("Nessuna via vicina trovata.", "Nessuna via vicina trovata.")); return; }
        if (best.lat != null && best.lon != null) mapRef.current?.setView([best.lat, best.lon], 16);
        onSetCasa(viaToCasa(best));
      },
      () => {
        setGpsBusy(false);
        setErrore(
          td(
            "Posizione non disponibile: consenti l'accesso al GPS.",
            "Posizione non disponibile: consenti l'accesso al GPS.",
          ),
        );
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  function localizza(v: Via) {
    if (v.lat == null || v.lon == null || !mapRef.current) return;
    const latlng = L.latLng(v.lat, v.lon);
    mapRef.current.setView(latlng, 17);
    apriPopupVia(v, latlng);
    setQ("");
  }

  const suggerimenti =
    q.trim().length < 2
      ? []
      : vie
          .filter((v) => norm(v.nome).includes(norm(q)))
          .sort((a, b) => a.nome.localeCompare(b.nome))
          .slice(0, 8);

  useEffect(() => {
    if (!ref.current || mapRef.current) return;
    const map = L.map(ref.current).setView(
      casa?.lat && casa?.lon ? [casa.lat, casa.lon] : CENTRO,
      14,
    );
    L.tileLayer("https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png", {
      attribution: "© OpenStreetMap, © CARTO",
      maxZoom: 19,
    }).addTo(map);
    mapRef.current = map;

    let alive = true;

    Promise.all([getZoneGeo(), getCentri(), getVieConCoord()])
      .then(([zone, centri, vieData]) => {
        if (!alive) return;
        vieRef.current = vieData;
        setVie(vieData);

        // zona centro (poligono)
        const centro = zone.find((z) => z.zona === "centro");
        if (centro) {
          L.geoJSON(centro.poligono as never, {
            style: {
              color: "#4867a8",
              weight: 2,
              fillColor: "#4867a8",
              fillOpacity: 0.12,
            },
          }).addTo(map);
        }

        // isole ecologiche (verde)
        for (const c of centri) {
          if (c.lat == null || c.lon == null) continue;
          L.circleMarker([c.lat, c.lon], {
            radius: 9,
            color: "#fff",
            weight: 2,
            fillColor: "#2e8b4f",
            fillOpacity: 1,
          })
            .addTo(map)
            .bindPopup(
              `<strong>${c.nome}</strong>${c.indirizzo ? `<br>${c.indirizzo}` : ""}`,
            );
        }

        // casa
        if (casa?.lat && casa.lon) {
          L.circleMarker([casa.lat, casa.lon], {
            radius: 8,
            color: "#fff",
            weight: 2,
            fillColor: "#36508a",
            fillOpacity: 1,
          })
            .addTo(map)
            .bindPopup(`🏠 ${casa.viaNome}`);
        }

        // tap → via più vicina
        map.on("click", (e: L.LeafletMouseEvent) => {
          const { lat, lng } = e.latlng;
          let best: Via | null = null;
          let bestD = Infinity;
          for (const v of vieRef.current) {
            if (v.lat == null || v.lon == null) continue;
            const d = distanza(lat, lng, v.lat, v.lon);
            if (d < bestD) {
              bestD = d;
              best = v;
            }
          }
          if (!best) return;
          apriPopupVia(best, e.latlng);
        });
      })
      .catch(() => {
        if (alive) setErrore(td("Impossibile caricare la mappa.", "Impossibile caricare la mappa."));
      });

    return () => {
      alive = false;
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="page mappa-page">
      {errore && <div className="card avviso">{errore}</div>}
      <button className="btn-primario" onClick={usaGps} disabled={gpsBusy} style={{ marginBottom: 10 }}>
        📍 {gpsBusy
          ? td("Trovo la posizione…", "Trovo la posizione…")
          : td("Usa la mia posizione (GPS)", "Usa la mia posizione (GPS)")}
      </button>

      <input
        className="onb-input"
        type="search"
        inputMode="search"
        placeholder={`🔎 ${td("Cerca una via da localizzare sulla mappa…", "Cerca una via da localizzare sulla mappa…")}`}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        style={{ marginBottom: suggerimenti.length > 0 ? 8 : 10 }}
      />
      {suggerimenti.length > 0 && (
        <ul className="via-list" style={{ marginBottom: 10 }}>
          {suggerimenti.map((v) => (
            <li key={v.id}>
              <button className="via-item" onClick={() => localizza(v)}>
                <span className="via-nome">{v.nome}</span>
                <span className={`zona-chip zona-${v.zona}`}>{zonaLabel(v.zona, td)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {q.trim().length >= 2 && suggerimenti.length === 0 && vie.length > 0 && (
        <p className="onb-hint" style={{ marginTop: -4 }}>{td("Nessuna via trovata.", "Nessuna via trovata.")}</p>
      )}

      <div ref={ref} className="map-full" />
      <p className="rif-nota">
        {td(
          "Usa il GPS, cerca una via qui sopra oppure tocca un punto sulla mappa per localizzarla. 🟦 zona centro · 🟢 isole ecologiche. Le mappe richiedono connessione.",
          "Usa il GPS, cerca una via qui sopra oppure tocca un punto sulla mappa per localizzarla. 🟦 zona centro · 🟢 isole ecologiche. Le mappe richiedono connessione.",
        )}
      </p>
    </div>
  );
}
