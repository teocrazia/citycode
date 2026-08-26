import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { CATEGORIE, STATO_BACHECA, statoBacheca } from "./types";
import type { Segnalazione } from "./types";
import { useD } from "@/shared/i18n/lingua";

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

/** Bacheca in versione mappa: un marker per ogni segnalazione pubblicata. */
export function MappaSegnalazioni({ items }: { items: Segnalazione[] }) {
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
    for (const s of items) {
      if (s.lat == null || s.lon == null) continue;
      const cat = CAT[s.categoria];
      // Il bordo del pin dice a colpo d'occhio a che punto è: ambra aperta, blu presa in carico,
      // verde-petrolio risolta. Sono gli stessi colori delle etichette in lista.
      const stato = statoBacheca(s.stato);
      const st = STATO_BACHECA[stato];
      const icon = L.divIcon({
        className: `segn-pin is-stato-${stato}`,
        html: `<span>${cat?.icon ?? "📍"}</span>`,
        iconSize: [34, 34],
        iconAnchor: [17, 17],
        popupAnchor: [0, -16],
      });
      const html =
        `<strong>${esc(cat ? td(cat.label, cat.label) : s.categoria)}</strong>` +
        `<br><span style="color:${st.colore};font-weight:600">${st.icon} ${esc(td(st.label, st.label))}</span>` +
        (s.descrizione ? `<br>${esc(s.descrizione)}` : "") +
        (s.via ? `<br>📍 ${esc(s.via)}` : "") +
        `<br><span style="color:#6b7088">${quando(s.created_at)}</span>`;
      L.marker([s.lat, s.lon], { icon }).addTo(map).bindPopup(html);
      punti.push([s.lat, s.lon]);
    }
    if (punti.length) map.fitBounds(punti, { padding: [40, 40], maxZoom: 16 });

    return () => {
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items]);

  return <div ref={ref} className="map-full" />;
}
