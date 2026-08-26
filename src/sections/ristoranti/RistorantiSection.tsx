import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  getRistoranti, getDettaglio, apertoOra, CAT_RIST, prezzoLabel,
  type Ristorante, type DettaglioRist, type CategoriaRist,
} from "./data";

const CENTRO: L.LatLngTuple = [45.0, 9.0];

export function RistorantiSection() {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const [lista, setLista] = useState<Ristorante[]>([]);
  const [filtro, setFiltro] = useState<CategoriaRist | "tutti">("tutti");
  const [sel, setSel] = useState<Ristorante | null>(null);
  const [dett, setDett] = useState<DettaglioRist | null>(null);
  const [dettStato, setDettStato] = useState<"idle" | "loading" | "capped" | "error">("idle");

  useEffect(() => { getRistoranti().then(setLista); }, []);

  const visibili = useMemo(
    () => lista.filter((r) => filtro === "tutti" || r.categoria === filtro),
    [lista, filtro],
  );

  // crea la mappa una volta
  useEffect(() => {
    if (!ref.current || mapRef.current) return;
    const map = L.map(ref.current, { zoomControl: true }).setView(CENTRO, 15);
    L.tileLayer("https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png", {
      attribution: "© OpenStreetMap, © CARTO", maxZoom: 19,
    }).addTo(map);
    mapRef.current = map;
    return () => { map.remove(); mapRef.current = null; };
  }, []);

  // (ri)disegna i marker quando cambiano i visibili
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const gruppo = L.layerGroup().addTo(map);
    for (const r of visibili) {
      const cat = (CAT_RIST as Record<string, { icon: string }>)[r.categoria ?? ""];
      const icon = L.divIcon({
        className: "segn-pin is-rist",
        html: `<span>${cat?.icon ?? "🍽️"}</span>`,
        iconSize: [32, 32], iconAnchor: [16, 16],
      });
      L.marker([r.lat, r.lng], { icon, title: r.nome })
        .addTo(gruppo)
        .on("click", () => apri(r));
    }
    return () => { gruppo.remove(); };
  }, [visibili]);

  function apri(r: Ristorante) {
    setSel(r);
    setDett(null);
    setDettStato("loading");
    mapRef.current?.panTo([r.lat, r.lng], { animate: true });
    getDettaglio(r.place_id)
      .then(({ dettaglio, capped }) => {
        setDett(dettaglio);
        setDettStato(capped && !dettaglio ? "capped" : "idle");
      })
      .catch(() => setDettStato("error"));
  }

  const chips: { id: CategoriaRist | "tutti"; label: string; icon: string }[] = [
    { id: "tutti", label: "Tutti", icon: "📍" },
    ...(Object.keys(CAT_RIST) as CategoriaRist[]).map((k) => ({ id: k, label: CAT_RIST[k].label, icon: CAT_RIST[k].icon })),
  ];

  const aperto = dett ? apertoOra(dett.orari_periodi) : null;

  return (
    <div className="page guida-page">
      <h1 className="onb-title" style={{ marginTop: 4 }}>Bar e ristoranti</h1>
      <p className="onb-sub">Dove mangiare e bere a Esempiopoli. Tocca un locale per orari, telefono e indicazioni.</p>

      <div className="map-chips">
        {chips.map((c) => (
          <button
            key={c.id}
            className={"map-chip" + (filtro === c.id ? " is-on" : "")}
            onClick={() => setFiltro(c.id)}
            aria-pressed={filtro === c.id}
          >
            {c.icon} {c.label}
          </button>
        ))}
      </div>

      <div ref={ref} className="guida-map" />

      {sel && (
        <section className="card guida-detail">
          <div className="guida-detail-head">
            <span className="guida-cat-badge" style={{ background: (CAT_RIST as Record<string, { colore: string }>)[sel.categoria ?? ""]?.colore ?? "#be185d" }}>
              {(CAT_RIST as Record<string, { icon: string; label: string }>)[sel.categoria ?? ""]?.icon ?? "🍽️"}{" "}
              {(CAT_RIST as Record<string, { label: string }>)[sel.categoria ?? ""]?.label.replace(/[ie]$/, "e") ?? "Locale"}
            </span>
            <button className="guida-x" onClick={() => setSel(null)} aria-label="Chiudi">✕</button>
          </div>
          <h2 className="guida-nome">{sel.nome}</h2>

          <p className="rist-meta">
            {sel.valutazione != null && (
              <span className="rist-rating">⭐ {sel.valutazione.toFixed(1)}{sel.recensioni ? ` (${sel.recensioni})` : ""}</span>
            )}
            {sel.prezzo != null && <span className="rist-prezzo">{prezzoLabel(sel.prezzo)}</span>}
            {aperto != null && (
              <span className={"rist-aperto" + (aperto ? " is-open" : " is-closed")}>
                {aperto ? "🟢 Aperto ora" : "🔴 Chiuso ora"}
              </span>
            )}
          </p>
          {sel.indirizzo && <p className="guida-breve">{sel.indirizzo}</p>}

          {dettStato === "loading" && <p className="guida-storia muted">Carico orari e contatti…</p>}
          {dettStato === "error" && <p className="guida-storia muted">Dettaglio non disponibile al momento.</p>}
          {dettStato === "capped" && (
            <p className="guida-storia muted">Dettagli non disponibili ora. Apri su Google Maps qui sotto.</p>
          )}

          {dett && (
            <div className="rist-dett">
              {dett.orari_testo && dett.orari_testo.length > 0 && (
                <details className="rist-orari">
                  <summary>🕒 Orari di apertura</summary>
                  <ul>{dett.orari_testo.map((g, i) => <li key={i}>{g}</li>)}</ul>
                </details>
              )}
              <div className="rist-azioni">
                {dett.telefono && <a className="rist-az" href={`tel:${dett.telefono.replace(/\s/g, "")}`}>📞 Chiama</a>}
                {dett.sito && <a className="rist-az" href={dett.sito} target="_blank" rel="noreferrer">🌐 Sito</a>}
              </div>
            </div>
          )}

          <p className="guida-foot">
            <a
              href={dett?.maps_url ?? `https://www.google.com/maps/dir/?api=1&destination=${sel.lat},${sel.lng}`}
              target="_blank"
              rel="noreferrer"
            >
              🧭 Come arrivare →
            </a>
          </p>
        </section>
      )}

      <ul className="rist-lista">
        {visibili.map((r) => (
          <li key={r.place_id}>
            <button className="rist-row" onClick={() => apri(r)}>
              <span className="rist-row-ic" aria-hidden>
                {(CAT_RIST as Record<string, { icon: string }>)[r.categoria ?? ""]?.icon ?? "🍽️"}
              </span>
              <span className="rist-row-main">
                <span className="rist-row-nome">{r.nome}</span>
                {r.indirizzo && <span className="rist-row-ind">{r.indirizzo}</span>}
              </span>
              {r.valutazione != null && <span className="rist-row-rate">⭐ {r.valutazione.toFixed(1)}</span>}
            </button>
          </li>
        ))}
        {lista.length === 0 && <li className="rist-vuoto muted">Elenco in arrivo…</li>}
      </ul>
      <p className="rif-nota" style={{ marginTop: 12 }}>
        Fonte: Google Maps / Places.
      </p>
    </div>
  );
}
