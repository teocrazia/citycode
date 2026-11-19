import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import { aggiungiSfondo } from "@/shared/mappa/sfondo";
import "leaflet/dist/leaflet.css";
import { useSonoAdmin } from "@/sections/admin/data";
import {
  getLocali, CAT_RIST, indirizzo, linkGoogleMaps, linkPortamiLi, posizioneIndicativa,
  orariLeggibili, spostaLocale, nascondiLocale, type Locale, type CategoriaRist,
} from "./data";

// PERSONALIZZA: centro della mappa (coordinate della tua città).
const CENTRO: L.LatLngTuple = [45.0, 9.0]; // DATI D'ESEMPIO

export function RistorantiSection() {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const admin = useSonoAdmin();
  const [lista, setLista] = useState<Locale[]>([]);
  const [caricato, setCaricato] = useState(false);
  const [filtro, setFiltro] = useState<CategoriaRist | "tutti">("tutti");
  const [cerca, setCerca] = useState("");
  const [sel, setSel] = useState<Locale | null>(null);
  const [sposta, setSposta] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => { getLocali().then((l) => { setLista(l); setCaricato(true); }); }, []);

  const visibili = useMemo(() => {
    const q = cerca.trim().toLowerCase();
    return lista.filter((r) =>
      (filtro === "tutti" || r.categoria === filtro) &&
      (!q || r.nome.toLowerCase().includes(q) || indirizzo(r).toLowerCase().includes(q)));
  }, [lista, filtro, cerca]);

  // crea la mappa una volta
  useEffect(() => {
    if (!ref.current || mapRef.current) return;
    const map = L.map(ref.current, { zoomControl: true }).setView(CENTRO, 15);
    aggiungiSfondo(map);
    mapRef.current = map;
    return () => { map.remove(); mapRef.current = null; };
  }, []);

  // (ri)disegna i marker quando cambiano i visibili
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const gruppo = L.layerGroup().addTo(map);
    for (const r of visibili) {
      const icon = L.divIcon({
        className: "segn-pin is-rist",
        html: `<span>${CAT_RIST[r.categoria]?.icon ?? "🍽️"}</span>`,
        iconSize: [32, 32], iconAnchor: [16, 16],
      });
      L.marker([r.lat, r.lng], { icon, title: r.nome }).addTo(gruppo).on("click", () => apri(r));
    }
    return () => { gruppo.remove(); };
  }, [visibili]);

  // admin: in modalità «sposta», il prossimo tocco sulla mappa diventa la nuova posizione
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !sposta || !sel) return;
    const el = map.getContainer();
    el.style.cursor = "crosshair";
    const onClick = (e: L.LeafletMouseEvent) => {
      const { lat, lng } = e.latlng;
      spostaLocale(sel.id, lat, lng)
        .then(() => {
          const agg = { ...sel, lat, lng, precisione: "manuale" };
          setLista((ls) => ls.map((x) => (x.id === sel.id ? agg : x)));
          setSel(agg);
          setMsg("Posizione salvata.");
        })
        .catch((err: Error) => setMsg(err.message))
        .finally(() => setSposta(false));
    };
    map.on("click", onClick);
    return () => { map.off("click", onClick); el.style.cursor = ""; };
  }, [sposta, sel]);

  function apri(r: Locale) {
    setSel(r);
    setSposta(false);
    setMsg(null);
    mapRef.current?.panTo([r.lat, r.lng], { animate: true });
  }

  async function nascondi(r: Locale) {
    if (!confirm(`Nascondere «${r.nome}» dall'elenco (chiuso)?`)) return;
    try {
      await nascondiLocale(r.id);
      setLista((ls) => ls.filter((x) => x.id !== r.id));
      setSel(null);
    } catch (e) { setMsg((e as Error).message); }
  }

  const chips: { id: CategoriaRist | "tutti"; label: string; icon: string }[] = [
    { id: "tutti", label: "Tutti", icon: "📍" },
    ...(Object.keys(CAT_RIST) as CategoriaRist[]).map((k) => ({ id: k, label: CAT_RIST[k].label, icon: CAT_RIST[k].icon })),
  ];
  const orari = sel ? orariLeggibili(sel.orari_osm) : null;

  return (
    <div className="page guida-page">
      <h1 className="onb-title" style={{ marginTop: 4 }}>Bar e ristoranti</h1>
      <p className="onb-sub">Dove mangiare e bere in città. Tocca un locale: per orari, foto e recensioni si apre Google Maps.</p>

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
            <span className="guida-cat-badge" style={{ background: CAT_RIST[sel.categoria]?.colore ?? "#be185d" }}>
              {CAT_RIST[sel.categoria]?.icon ?? "🍽️"} {CAT_RIST[sel.categoria]?.singolare ?? "Locale"}
            </span>
            <button className="guida-x" onClick={() => setSel(null)} aria-label="Chiudi">✕</button>
          </div>
          <h2 className="guida-nome">{sel.nome}</h2>
          {indirizzo(sel) && <p className="guida-breve">{indirizzo(sel)}</p>}
          {posizioneIndicativa(sel) && (
            <p className="guida-storia muted">📍 Sulla mappa la posizione è indicativa (lungo la via).</p>
          )}
          {orari && <p className="guida-storia">🕒 {orari}</p>}

          <div className="rist-azioni">
            <a className="rist-az" href={linkGoogleMaps(sel)} target="_blank" rel="noreferrer">ℹ️ Orari e recensioni su Google Maps</a>
            <a className="rist-az" href={linkPortamiLi(sel)} target="_blank" rel="noreferrer">🧭 Portami lì</a>
            {sel.telefono && <a className="rist-az" href={`tel:${sel.telefono.replace(/\s/g, "")}`}>📞 Chiama</a>}
            {sel.sito && <a className="rist-az" href={sel.sito} target="_blank" rel="noreferrer">🌐 Sito</a>}
          </div>

          {admin && (
            <div className="rist-azioni" style={{ marginTop: 8 }}>
              <button className="rist-az" onClick={() => { setSposta((s) => !s); setMsg(null); }}>
                {sposta ? "✋ Annulla" : "📌 Sposta il pallino"}
              </button>
              <button className="rist-az" onClick={() => nascondi(sel)}>🚫 Chiuso: nascondi</button>
            </div>
          )}
          {admin && sposta && <p className="guida-storia muted">Tocca sulla mappa il punto esatto del locale.</p>}
          {msg && <p className="guida-storia muted">{msg}</p>}
        </section>
      )}

      <input
        className="rist-cerca"
        type="search"
        placeholder="Cerca un locale o una via"
        value={cerca}
        onChange={(e) => setCerca(e.target.value)}
        aria-label="Cerca un locale o una via"
      />

      <ul className="rist-lista">
        {visibili.map((r) => (
          <li key={r.id}>
            <button className="rist-row" onClick={() => apri(r)}>
              <span className="rist-row-ic" aria-hidden>{CAT_RIST[r.categoria]?.icon ?? "🍽️"}</span>
              <span className="rist-row-main">
                <span className="rist-row-nome">{r.nome}</span>
                {indirizzo(r) && <span className="rist-row-ind">{indirizzo(r)}</span>}
              </span>
            </button>
          </li>
        ))}
        {!caricato && <li className="rist-vuoto muted">Elenco in arrivo…</li>}
        {caricato && visibili.length === 0 && <li className="rist-vuoto muted">Nessun locale trovato.</li>}
      </ul>
      <p className="rif-nota" style={{ marginTop: 12 }}>
        Dati © OpenStreetMap contributors. Manca un locale o è chiuso? Scrivici dal Feedback, o correggilo direttamente su openstreetmap.org.
      </p>
    </div>
  );
}
