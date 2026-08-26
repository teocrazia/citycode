import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  getColonnine,
  getColonnineRicaricaEV,
  getColonnineEvway,
  getCarburanti,
  prezzoFmt,
  brandColonnina,
  bandieraBenzinaio,
  statoColonnina,
  type Brand,
} from "./data";
import { PARCHEGGI, TARIFFA_INFO } from "@/sections/mappa/parcheggi-data";

const CENTRO: L.LatLngTuple = [45.0, 9.0];
// Posti liberi in tempo reale: nell'app originale era il widget ufficiale del gestore
// parcheggi locale (WeTraffic). ⬅️ metti l'URL del widget della TUA città, se esiste.
const SMARTPARK_URL = "https://example.com/parcheggi-live";

type Mode = "colonnine" | "benzinai" | "parcheggi";

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);
}
function quando(iso: string): string {
  return new Date(iso).toLocaleDateString("it-IT", { day: "numeric", month: "long" });
}

interface ColMarker {
  marker: L.Marker;
  brandId: string;
}
interface BenMarker {
  marker: L.Marker;
  bandiera: string;
}

/**
 * Mappa "Mobilità": colonnine di ricarica per brand + distributori per bandiera.
 * Due livelli alternati (toggle in alto): per ciascuno un filtro a chip (Tutte / singolo brand).
 * Dati: colonnine = Open Charge Map (EF `colonnine`); benzinai = MIMIT (tabella `carburanti`).
 */
export function MobilitaSection() {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const colGroupRef = useRef<L.LayerGroup | null>(null);
  const benGroupRef = useRef<L.LayerGroup | null>(null);
  const parkGroupRef = useRef<L.LayerGroup | null>(null);
  const colMarkersRef = useRef<ColMarker[]>([]);
  const benMarkersRef = useRef<BenMarker[]>([]);

  const [mode, setMode] = useState<Mode>("colonnine");
  const [parkLive, setParkLive] = useState(false);
  const [brandFiltro, setBrandFiltro] = useState<string>("all");
  const [bandieraFiltro, setBandieraFiltro] = useState<string>("all");
  // brand/bandiere effettivamente presenti nei dati (per costruire i chip senza voci vuote)
  const [brands, setBrands] = useState<{ brand: Brand; n: number }[]>([]);
  const [bandiere, setBandiere] = useState<{ nome: string; n: number }[]>([]);
  const [caricato, setCaricato] = useState(false);

  useEffect(() => {
    if (!ref.current || mapRef.current) return;
    const map = L.map(ref.current).setView(CENTRO, 13);
    L.tileLayer("https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png", {
      attribution: "© OpenStreetMap, © CARTO",
      maxZoom: 19,
    }).addTo(map);
    mapRef.current = map;

    const colGroup = L.layerGroup().addTo(map);
    const benGroup = L.layerGroup();
    const parkGroup = L.layerGroup();
    colGroupRef.current = colGroup;
    benGroupRef.current = benGroup;
    parkGroupRef.current = parkGroup;

    // Parcheggi: dato curato statico (nessun filtro), un marker per parcheggio.
    for (const p of PARCHEGGI) {
      const t = TARIFFA_INFO[p.tipo];
      const html =
        `<strong>🅿️ ${esc(p.nome)}</strong>` +
        `<br><span style="color:${t.colore};font-weight:700">${t.label}</span>` +
        `<br><span style="color:#6b7088">${esc(p.note)}</span>`;
      L.marker([p.lat, p.lng], { icon: pinIcon("is-parcheggio", "🅿️", t.colore) })
        .bindPopup(html)
        .addTo(parkGroup);
    }

    function pinIcon(classe: string, glifo: string, color: string): L.DivIcon {
      return L.divIcon({
        className: `segn-pin ${classe}`,
        html: `<span style="border-color:${color}">${glifo}</span>`,
        iconSize: [32, 32],
        iconAnchor: [16, 16],
        popupAnchor: [0, -15],
      });
    }
    // Distributori con GPL: pin ⛽ con badge "GPL" verde sotto.
    function pinIconGpl(color: string): L.DivIcon {
      return L.divIcon({
        className: "segn-pin is-carburante mob-gpl",
        html: `<span style="border-color:${color}">⛽</span><b class="mob-gpl-badge">GPL</b>`,
        iconSize: [44, 48],
        iconAnchor: [22, 17],
        popupAnchor: [0, -16],
      });
    }

    let alive = true;

    // Tre fonti: Open Charge Map (raggio cittadino) + RicaricaEV ed evway via E015 (raggio EV,
    // con stato real-time). Gli OCM entro ~60 m da una stazione E015 si scartano: il pin E015
    // vince perché ha lo stato in tempo reale.
    Promise.all([getColonnineRicaricaEV(), getColonnineEvway(), getColonnine()]).then(([rev, evw, ocm]) => {
      if (!alive) return;
      const vicino = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) =>
        Math.abs(a.lat - b.lat) < 6e-4 && Math.abs(a.lng - b.lng) < 8e-4;
      const e015 = [...rev, ...evw];
      const ocmUnici = ocm.filter((o) => !e015.some((r) => vicino(o, r)));
      const cols = [...e015, ...ocmUnici];

      const conta: Record<string, { brand: Brand; n: number }> = {};
      for (const c of cols) {
        const b = brandColonnina(c);
        let html =
          `<strong>🔌 ${esc(c.nome)}</strong>` +
          (b.id !== "altro" ? `<br><span style="color:${b.color};font-weight:700">${esc(b.label)}</span>` : "");
        if (c.stato || c.disponibile != null) {
          const st = statoColonnina(c.stato, c.disponibile);
          html += `<br><span style="color:${st.colore};font-weight:700">● ${esc(st.testo)}</span> <span style="color:#6b7088">in tempo reale</span>`;
        }
        html += `<br>${c.punti} punti di ricarica${c.maxKw ? ` · fino a ${c.maxKw} kW` : ""}`;
        if (c.prese && c.prese.length) html += `<br><span style="color:#6b7088">Prese: ${esc(c.prese.join(", "))}</span>`;
        if (c.rinnovabile) html += `<br><span style="color:#1a7f37">🌱 Energia rinnovabile</span>`;
        if (c.comune) html += `<br><span style="color:#6b7088">${esc(c.comune)}</span>`;
        html += `<br><a href="${esc(c.url)}" target="_blank" rel="noreferrer">Dettagli →</a>`;
        const marker = L.marker([c.lat, c.lng], { icon: pinIcon("is-colonnina", "🔌", b.color) }).bindPopup(html);
        marker.addTo(colGroup);
        colMarkersRef.current.push({ marker, brandId: b.id });
        conta[b.id] = { brand: b, n: (conta[b.id]?.n ?? 0) + 1 };
      }
      setBrands(Object.values(conta).sort((a, z) => z.n - a.n));
      setCaricato(true);
    });

    getCarburanti().then((carb) => {
      if (!alive) return;
      const conta: Record<string, number> = {};
      for (const c of carb) {
        if (c.lat == null || c.lng == null) continue;
        const band = bandieraBenzinaio(c);
        const riga = (lab: string, self: number | null, serv: number | null) =>
          self == null && serv == null
            ? ""
            : `<br>${lab}: <strong>${prezzoFmt(self)}</strong>${serv != null ? ` <span style="color:#6b7088">(serv. ${prezzoFmt(serv)})</span>` : ""}`;
        const html =
          `<strong>⛽ ${esc(c.bandiera || c.nome || "Distributore")}</strong>` +
          (c.indirizzo ? `<br><span style="color:#6b7088">${esc(c.indirizzo)}</span>` : "") +
          riga("Benzina", c.benzina, c.benzina_servito) +
          riga("Gasolio", c.gasolio, c.gasolio_servito) +
          (c.gpl != null ? `<br>GPL: <strong>${prezzoFmt(c.gpl)}</strong>` : "") +
          (c.metano != null ? `<br>Metano: <strong>${prezzoFmt(c.metano)}</strong>` : "") +
          (c.aggiornato ? `<br><span style="color:#6b7088">€/litro · agg. ${quando(c.aggiornato)}</span>` : "");
        const icon = c.gpl != null ? pinIconGpl("#c2410c") : pinIcon("is-carburante", "⛽", "#c2410c");
        const marker = L.marker([c.lat, c.lng], { icon }).bindPopup(html);
        marker.addTo(benGroup);
        benMarkersRef.current.push({ marker, bandiera: band });
        conta[band] = (conta[band] ?? 0) + 1;
      }
      setBandiere(
        Object.entries(conta)
          .map(([nome, n]) => ({ nome, n }))
          .sort((a, z) => z.n - a.n),
      );
    });

    return () => {
      alive = false;
      map.remove();
      mapRef.current = null;
      colGroupRef.current = null;
      benGroupRef.current = null;
      parkGroupRef.current = null;
      colMarkersRef.current = [];
      benMarkersRef.current = [];
    };
  }, []);

  // toggle livello colonnine/benzinai/parcheggi
  useEffect(() => {
    const map = mapRef.current;
    const groups: Record<Mode, L.LayerGroup | null> = {
      colonnine: colGroupRef.current,
      benzinai: benGroupRef.current,
      parcheggi: parkGroupRef.current,
    };
    if (!map || !groups.colonnine || !groups.benzinai || !groups.parcheggi) return;
    for (const [id, g] of Object.entries(groups)) {
      if (!g) continue;
      if (id === mode) { if (!map.hasLayer(g)) g.addTo(map); }
      else if (map.hasLayer(g)) map.removeLayer(g);
    }
  }, [mode]);

  // filtro brand colonnine
  useEffect(() => {
    const col = colGroupRef.current;
    if (!col) return;
    col.clearLayers();
    for (const m of colMarkersRef.current) {
      if (brandFiltro === "all" || m.brandId === brandFiltro) m.marker.addTo(col);
    }
  }, [brandFiltro, caricato]);

  // filtro bandiera benzinai
  useEffect(() => {
    const ben = benGroupRef.current;
    if (!ben) return;
    ben.clearLayers();
    for (const m of benMarkersRef.current) {
      if (bandieraFiltro === "all" || m.bandiera === bandieraFiltro) m.marker.addTo(ben);
    }
  }, [bandieraFiltro, bandiere.length]);

  const totColonnine = colMarkersRef.current.length;
  const totBenzinai = benMarkersRef.current.length;
  const fonte = useMemo(
    () =>
      mode === "colonnine"
        ? "Colonnine: Open Charge Map (dati pubblici) + RicaricaEV (S&H) ed evway (Route220) via E015 (stato in tempo reale, Regione Lombardia)."
        : mode === "benzinai"
          ? "Carburanti: MIMIT Osservaprezzi. Prezzi €/litro indicativi, verifica in stazione."
          : "Parcheggi: dato curato dalle regole del Comune. Tariffe indicative, verifica la segnaletica sul posto.",
    [mode],
  );

  return (
    <div className="page mobilita-page">
      <h2 className="rif-sub" style={{ marginTop: 4 }}>Mobilità</h2>
      <p className="rif-nota" style={{ marginTop: 0 }}>
        Colonnine di ricarica, distributori di carburante e parcheggi a Esempiopoli. Cambia livello in alto.
      </p>

      <div className="mob-toggle">
        <button
          className={"mob-toggle-btn" + (mode === "colonnine" ? " is-active" : "")}
          onClick={() => setMode("colonnine")}
          aria-pressed={mode === "colonnine"}
        >
          🔌 Colonnine
        </button>
        <button
          className={"mob-toggle-btn" + (mode === "benzinai" ? " is-active" : "")}
          onClick={() => setMode("benzinai")}
          aria-pressed={mode === "benzinai"}
        >
          ⛽ Benzinai
        </button>
        <button
          className={"mob-toggle-btn" + (mode === "parcheggi" ? " is-active" : "")}
          onClick={() => setMode("parcheggi")}
          aria-pressed={mode === "parcheggi"}
        >
          🅿️ Parcheggi
        </button>
      </div>

      {mode === "colonnine" && (
        <a className="fonte-badge" href="https://www.e015.regione.lombardia.it/" target="_blank" rel="noreferrer">
          <img src={`${import.meta.env.BASE_URL}logo-e015.png`} alt="E015 Digital Ecosystem" />
          <span>Stato colonnine <strong>in tempo reale</strong> via <strong>E015</strong> · Regione Lombardia (RicaricaEV / S&amp;H · evway / Route220)</span>
        </a>
      )}

      {mode === "colonnine" && (
        <div className="map-chips" style={{ marginBottom: 10 }}>
          <button
            className={"map-chip" + (brandFiltro === "all" ? " is-on" : "")}
            onClick={() => setBrandFiltro("all")}
            aria-pressed={brandFiltro === "all"}
          >
            Tutte{totColonnine ? ` · ${totColonnine}` : ""}
          </button>
          {brands.map(({ brand, n }) => (
            <button
              key={brand.id}
              className={"map-chip" + (brandFiltro === brand.id ? " is-on" : "")}
              onClick={() => setBrandFiltro(brand.id)}
              aria-pressed={brandFiltro === brand.id}
            >
              <span className="mob-dot" style={{ background: brand.color }} /> {brand.label} · {n}
            </button>
          ))}
        </div>
      )}

      {mode === "benzinai" && (
        <div className="map-chips" style={{ marginBottom: 10 }}>
          <button
            className={"map-chip" + (bandieraFiltro === "all" ? " is-on" : "")}
            onClick={() => setBandieraFiltro("all")}
            aria-pressed={bandieraFiltro === "all"}
          >
            Tutte{totBenzinai ? ` · ${totBenzinai}` : ""}
          </button>
          {bandiere.map(({ nome, n }) => (
            <button
              key={nome}
              className={"map-chip" + (bandieraFiltro === nome ? " is-on" : "")}
              onClick={() => setBandieraFiltro(nome)}
              aria-pressed={bandieraFiltro === nome}
            >
              {nome} · {n}
            </button>
          ))}
        </div>
      )}

      {mode === "parcheggi" && (
        <>
          <button
            className={"smartpark-btn" + (parkLive ? " is-on" : "")}
            onClick={() => setParkLive((p) => !p)}
            aria-expanded={parkLive}
            style={{ marginBottom: 10 }}
          >
            🅿️ Posti liberi in tempo reale {parkLive ? "▲" : "▼"}
          </button>
          {parkLive && (
            <div className="smartpark-embed" style={{ marginBottom: 10 }}>
              <iframe
                src={SMARTPARK_URL}
                title="Parcheggi smart — posti liberi in tempo reale"
                loading="lazy"
                allowFullScreen
              />
              <p className="rif-nota" style={{ margin: "6px 2px 0" }}>
                Dati del gestore parcheggi locale, aggiornati in tempo reale.
              </p>
            </div>
          )}
        </>
      )}

      <div ref={ref} className="map-full" />
      <p className="rif-nota">
        Tocca un marker per i dettagli. {fonte} Le mappe richiedono connessione.
      </p>
    </div>
  );
}
