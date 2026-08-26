import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { getPubblicate } from "@/sections/segnalazioni/data";
import { CATEGORIE as SEG_CAT } from "@/sections/segnalazioni/types";
import { getPubblicati } from "@/sections/animali/data";
import { CATEGORIE as ANI_CAT, iconaSpecie } from "@/sections/animali/types";
import { getAria, ariaQualita } from "./layers";
import { TELECAMERE } from "./telecamere-data";
import { VARCHI_ZTL } from "./ztl-data";
import { CIMITERI, SUPERMERCATI, PARCHI, AREE_CANI, DAE, FONTANELLE } from "./servizi-data";

const CENTRO: L.LatLngTuple = [45.0, 9.0];
const SEG = Object.fromEntries(SEG_CAT.map((c) => [c.id, c]));
const ANI = Object.fromEntries(ANI_CAT.map((c) => [c.id, c]));

type LayerId =
  | "segnalazioni" | "animali"
  | "telecamere" | "ztl" | "aria" | "parchi" | "supermercati" | "cimiteri" | "aree_cani" | "dae" | "fontanelle";
const LAYERS: { id: LayerId; label: string; icon: string }[] = [
  { id: "segnalazioni", label: "Segnalazioni", icon: "📍" },
  { id: "animali", label: "Animali", icon: "🐾" },
  { id: "parchi", label: "Parchi", icon: "🌳" },
  { id: "supermercati", label: "Supermercati", icon: "🛒" },
  { id: "cimiteri", label: "Cimiteri", icon: "🪦" },
  { id: "aree_cani", label: "Aree cani", icon: "🐕" },
  { id: "dae", label: "Defibrillatori", icon: "❤️" },
  { id: "fontanelle", label: "Fontanelle", icon: "🚰" },
  { id: "telecamere", label: "Telecamere", icon: "📷" },
  { id: "ztl", label: "Varchi ZTL", icon: "🚧" },
  { id: "aria", label: "Aria", icon: "🌫️" },
];

function quando(iso: string): string {
  return new Date(iso).toLocaleDateString("it-IT", { day: "numeric", month: "long" });
}
function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);
}

/** Mappa unica con layer attivabili. `controls` mostra i chip e i layer extra (colonnine, aria). */
export function MappaUnica({ className = "map-full", controls = false }: { className?: string; controls?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const groupsRef = useRef<Record<LayerId, L.LayerGroup> | null>(null);
  const [visible, setVisible] = useState<Record<LayerId, boolean>>({
    segnalazioni: true, animali: true,
    telecamere: false, ztl: false, aria: controls,
    parchi: false, supermercati: false, cimiteri: false, aree_cani: false,
    dae: false, fontanelle: false,
  });

  useEffect(() => {
    if (!ref.current || mapRef.current) return;
    const map = L.map(ref.current).setView(CENTRO, controls ? 13 : 14);
    L.tileLayer("https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png", {
      attribution: "© OpenStreetMap, © CARTO",
      maxZoom: 19,
    }).addTo(map);
    mapRef.current = map;

    const groups: Record<LayerId, L.LayerGroup> = {
      segnalazioni: L.layerGroup(), animali: L.layerGroup(),
      telecamere: L.layerGroup(), ztl: L.layerGroup(), aria: L.layerGroup(),
      parchi: L.layerGroup(), supermercati: L.layerGroup(), cimiteri: L.layerGroup(), aree_cani: L.layerGroup(),
      dae: L.layerGroup(), fontanelle: L.layerGroup(),
    };
    groupsRef.current = groups;
    for (const l of LAYERS) if (visible[l.id]) groups[l.id].addTo(map);

    let alive = true;
    function pin(group: L.LayerGroup, lat: number, lon: number, classe: string, glifo: string, html: string) {
      const icon = L.divIcon({
        className: `segn-pin ${classe}`,
        html: `<span>${glifo}</span>`,
        iconSize: [32, 32], iconAnchor: [16, 16], popupAnchor: [0, -15],
      });
      L.marker([lat, lon], { icon }).addTo(group).bindPopup(html);
    }

    Promise.all([getPubblicate().catch(() => []), getPubblicati().catch(() => [])])
      .then(([segs, anis]) => {
        if (!alive) return;
        const punti: L.LatLngTuple[] = [];
        for (const s of segs) {
          if (s.lat == null || s.lon == null) continue;
          const cat = SEG[s.categoria];
          const html =
            `<strong>${esc(cat?.label ?? s.categoria)}</strong>` +
            (s.descrizione ? `<br>${esc(s.descrizione)}` : "") +
            (s.via ? `<br>📍 ${esc(s.via)}` : "") +
            `<br><span style="color:#6b7088">Segnalazione · ${quando(s.created_at)}</span>`;
          pin(groups.segnalazioni, s.lat, s.lon, "is-segnalazione", cat?.icon ?? "📍", html);
          punti.push([s.lat, s.lon]);
        }
        for (const a of anis) {
          if (a.lat == null || a.lon == null) continue;
          const cat = ANI[a.categoria];
          const html =
            `<strong>${esc(cat?.label ?? a.categoria)}</strong>` +
            (a.descrizione ? `<br>${esc(a.descrizione)}` : "") +
            (a.via ? `<br>📍 ${esc(a.via)}` : "") +
            `<br><span style="color:#6b7088">Animale · ${quando(a.created_at)}</span>`;
          pin(groups.animali, a.lat, a.lon, "is-animale", iconaSpecie(a.specie), html);
          punti.push([a.lat, a.lon]);
        }
        if (!controls && punti.length) map.fitBounds(punti, { padding: [36, 36], maxZoom: 16 });
      });

    if (controls) {
      for (const c of TELECAMERE) {
        pin(groups.telecamere, c.lat, c.lng, "is-telecamera", "📷",
          `<strong>📷 ${esc(c.nome)}</strong><br><span style="color:#6b7088">Videosorveglianza cittadina</span>`);
      }
      for (const v of VARCHI_ZTL) {
        const html =
          `<strong>🚧 Varco ZTL ${esc(v.nome)}</strong>` +
          `<br><span style="color:#6b7088">${v.soloUscita ? "Solo uscita" : "Controllo accessi ZTL"}</span>` +
          `<br><a href="https://example.com/regolamento-ztl" target="_blank" rel="noreferrer">Regolamento ZTL →</a>`;
        pin(groups.ztl, v.lat, v.lng, "is-ztl", "🚧", html);
      }
      getAria().then((a) => {
        if (!alive || !a) return;
        const q = ariaQualita(a.pm10);
        const html =
          `<strong>🌫️ Aria a Esempiopoli</strong>` +
          `<br>PM10 <strong style="color:${q.colore}">${a.pm10} µg/m³</strong> — ${q.testo}` +
          `<br><span style="color:#6b7088">Centralina ARPA · ${quando(a.data)}</span>`;
        pin(groups.aria, a.lat, a.lng, "is-aria", "🌫️", html);
      });

      for (const p of PARCHI) {
        pin(groups.parchi, p.lat, p.lng, "is-parco", "🌳", `<strong>🌳 ${esc(p.nome)}</strong>`);
      }
      for (const s of SUPERMERCATI) {
        const html = `<strong>🛒 ${esc(s.nome)}</strong>` +
          (s.orari ? `<br><span style="color:#6b7088">${esc(s.orari)}</span>` : "");
        pin(groups.supermercati, s.lat, s.lng, "is-super", "🛒", html);
      }
      for (const c of CIMITERI) {
        pin(groups.cimiteri, c.lat, c.lng, "is-cimitero", "🪦", `<strong>${esc(c.nome)}</strong>`);
      }
      for (const a of AREE_CANI) {
        pin(groups.aree_cani, a.lat, a.lng, "is-cane", "🐕", `<strong>🐕 ${esc(a.nome)}</strong>`);
      }
      for (const d of DAE) {
        const html = `<strong>❤️ ${esc(d.nome)}</strong>` +
          (d.nota ? `<br><span style="color:#6b7088">${esc(d.nota)}</span>` : "");
        pin(groups.dae, d.lat, d.lng, "is-dae", "❤️", html);
      }
      for (const f of FONTANELLE) {
        pin(groups.fontanelle, f.lat, f.lng, "is-fontanella", "🚰", `<strong>🚰 ${esc(f.nome)}</strong>`);
      }
    }

    return () => {
      alive = false;
      map.remove();
      mapRef.current = null;
      groupsRef.current = null;
    };
  }, []);

  // accendi/spegni i layer
  useEffect(() => {
    const map = mapRef.current;
    const groups = groupsRef.current;
    if (!map || !groups) return;
    for (const l of LAYERS) {
      const g = groups[l.id];
      if (visible[l.id] && !map.hasLayer(g)) g.addTo(map);
      else if (!visible[l.id] && map.hasLayer(g)) map.removeLayer(g);
    }
  }, [visible]);

  if (!controls) return <div ref={ref} className={className} />;

  return (
    <>
      <div className="map-chips">
        {LAYERS.map((l) => (
          <button
            key={l.id}
            className={"map-chip" + (visible[l.id] ? " is-on" : "")}
            onClick={() => setVisible((v) => ({ ...v, [l.id]: !v[l.id] }))}
            aria-pressed={visible[l.id]}
          >
            {l.icon} {l.label}
          </button>
        ))}
      </div>
      <div ref={ref} className={className} />
    </>
  );
}
