import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useD } from "@/shared/i18n/lingua";
import { CATEGORIE, iconaSpecie } from "./types";
import type { Animale } from "./types";

const CENTRO: L.LatLngTuple = [45.0, 9.0];
const CAT = Object.fromEntries(CATEGORIE.map((c) => [c.id, c]));

function quando(iso: string): string {
  return new Date(iso).toLocaleDateString("it-IT", { day: "numeric", month: "long" });
}

function esc(s: string): string {
  return s.replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c,
  );
}

/** Bacheca animali in versione mappa: un marker per annuncio. */
export function MappaAnimali({ items }: { items: Animale[] }) {
  const td = useD();
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);

  useEffect(() => {
    if (!ref.current || mapRef.current) return;
    const map = L.map(ref.current).setView(CENTRO, 14);
    L.tileLayer("https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png", {
      attribution: "© OpenStreetMap, © CARTO",
      maxZoom: 19,
    }).addTo(map);
    mapRef.current = map;

    const punti: L.LatLngTuple[] = [];
    for (const a of items) {
      if (a.lat == null || a.lon == null) continue;
      const cat = CAT[a.categoria];
      const icon = L.divIcon({
        className: "segn-pin is-animale",
        html: `<span>${iconaSpecie(a.specie)}</span>`,
        iconSize: [34, 34],
        iconAnchor: [17, 17],
        popupAnchor: [0, -16],
      });
      const etichettaCat = cat ? td(cat.label, cat.label) : a.categoria;
      const html =
        `<strong>${esc(etichettaCat)}</strong>` +
        (a.descrizione ? `<br>${esc(a.descrizione)}` : "") +
        (a.via ? `<br>📍 ${esc(a.via)}` : "") +
        `<br><span style="color:#6b7088">${quando(a.created_at)}</span>`;
      L.marker([a.lat, a.lon], { icon }).addTo(map).bindPopup(html);
      punti.push([a.lat, a.lon]);
    }
    if (punti.length) map.fitBounds(punti, { padding: [40, 40], maxZoom: 16 });

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [items, td]);

  return <div ref={ref} className="map-full" />;
}
