import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useD } from "@/shared/i18n/lingua";

const CENTRO: L.LatLngTuple = [45.0, 9.0];

function casaIniziale(): L.LatLngTuple {
  try {
    const c = JSON.parse(localStorage.getItem("esempiopoli.casa") || "null");
    if (c?.lat && c?.lon) return [c.lat, c.lon];
  } catch {
    /* ignora */
  }
  return CENTRO;
}

/** Scelta del punto: tocca la mappa OPPURE usa la geolocalizzazione. Chiama onPick(lat, lon). */
export function MapPicker({
  value,
  onPick,
}: {
  value: { lat: number; lon: number } | null;
  onPick: (p: { lat: number; lon: number }) => void;
}) {
  const td = useD();
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.CircleMarker | null>(null);
  const [geo, setGeo] = useState<"idle" | "loading" | "errore">("idle");

  function setMarker(lat: number, lon: number) {
    const map = mapRef.current;
    if (!map) return;
    if (markerRef.current) {
      markerRef.current.setLatLng([lat, lon]);
    } else {
      markerRef.current = L.circleMarker([lat, lon], {
        radius: 9, color: "#fff", weight: 2, fillColor: "#b3261e", fillOpacity: 1,
      }).addTo(map);
    }
  }

  useEffect(() => {
    if (!ref.current || mapRef.current) return;
    const start = value ? ([value.lat, value.lon] as L.LatLngTuple) : casaIniziale();
    const map = L.map(ref.current).setView(start, 15);
    L.tileLayer("https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png", {
      attribution: "© OpenStreetMap, © CARTO",
      maxZoom: 19,
    }).addTo(map);
    mapRef.current = map;
    if (value) setMarker(value.lat, value.lon);

    map.on("click", (e: L.LeafletMouseEvent) => {
      setMarker(e.latlng.lat, e.latlng.lng);
      onPick({ lat: e.latlng.lat, lon: e.latlng.lng });
    });

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function geolocalizza() {
    if (!("geolocation" in navigator)) { setGeo("errore"); return; }
    setGeo("loading");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const lat = p.coords.latitude;
        const lon = p.coords.longitude;
        setMarker(lat, lon);
        mapRef.current?.setView([lat, lon], 17);
        onPick({ lat, lon });
        setGeo("idle");
      },
      () => setGeo("errore"),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  return (
    <>
      <button type="button" className="btn-primario geo-btn" onClick={geolocalizza} disabled={geo === "loading"}>
        {geo === "loading" ? td("Localizzo…", "Localizzo…") : `📍 ${td("Usa la mia posizione attuale", "Usa la mia posizione attuale")}`}
      </button>
      {geo === "errore" ? (
        <p className="onb-hint" style={{ margin: "0 0 8px" }}>
          {td(
            "Posizione non disponibile (permesso negato o GPS spento). Tocca la mappa per scegliere il punto.",
            "Posizione non disponibile (permesso negato o GPS spento). Tocca la mappa per scegliere il punto.",
          )}
        </p>
      ) : (
        <p className="onb-hint" style={{ margin: "0 0 8px" }}>
          {td("…oppure tocca la mappa per scegliere il punto a mano.", "…oppure tocca la mappa per scegliere il punto a mano.")}
        </p>
      )}
      <div ref={ref} className="map-picker" />
    </>
  );
}
