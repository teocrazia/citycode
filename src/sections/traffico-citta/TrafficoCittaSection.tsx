import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { aggiungiSfondo } from "@/shared/mappa/sfondo";
import { SkeletonLista } from "@/shared/ui/Skeleton";
import { CONFINE_COMUNE, datoVecchio, getEventiCitta, TIPI_EVENTO, type EventoCitta, type TipoEvento } from "./data";

const ROMA = "Europe/Rome";
const ora = (iso: string) => new Date(iso).toLocaleTimeString("it-IT", { timeZone: ROMA, hour: "2-digit", minute: "2-digit" });
function giornoOra(iso: string): string {
  const d = new Date(iso);
  const oggi = new Date().toLocaleDateString("it-IT", { timeZone: ROMA });
  const g = d.toLocaleDateString("it-IT", { timeZone: ROMA });
  return g === oggi ? `oggi alle ${ora(iso)}` : `${d.toLocaleDateString("it-IT", { timeZone: ROMA, day: "numeric", month: "short" })} alle ${ora(iso)}`;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);
const ORDINE: TipoEvento[] = ["incidente", "chiusura", "pericolo", "lavori"];

/** «📍 Corso Milano 12» oppure «↔️ tra Via X e Via Y». */
function dove(e: EventoCitta): string[] {
  const righe: string[] = [];
  if (e.luogo) righe.push(`📍 ${e.preciso ? "" : "vicino a "}${e.luogo}`);
  if (e.da && e.a) righe.push(`↔️ tra ${e.da} e ${e.a}`);
  else if (e.da) righe.push(`↔️ altezza ${e.da}`);
  return righe;
}

/** Traffico in città: incidenti, chiusure, lavori e pericoli dentro il comune, su mappa e in elenco. */
export function TrafficoCittaSection() {
  const [dati, setDati] = useState<{ eventi: EventoCitta[]; aggiornato: string | null } | null>(null);
  const [errore, setErrore] = useState(false);
  const [filtro, setFiltro] = useState<Set<TipoEvento>>(new Set(ORDINE));
  const mappaEl = useRef<HTMLDivElement>(null);
  const mappa = useRef<L.Map | null>(null);
  const livello = useRef<L.LayerGroup | null>(null);
  const marker = useRef(new Map<string, L.Marker>());
  const inquadrato = useRef(false);

  useEffect(() => {
    let vivo = true;
    const carica = () => getEventiCitta().then((d) => { if (vivo) { setDati(d); setErrore(false); } }).catch(() => vivo && setErrore(true));
    carica();
    const t = setInterval(carica, 2 * 60_000); // la pagina aperta resta aggiornata
    return () => { vivo = false; clearInterval(t); };
  }, []);

  const visibili = useMemo(
    () => (dati?.eventi ?? [])
      .filter((e) => filtro.has(e.tipo))
      .sort((a, b) => ORDINE.indexOf(a.tipo) - ORDINE.indexOf(b.tipo)),
    [dati, filtro],
  );

  // Mappa: creata una volta, con il confine comunale.
  useEffect(() => {
    if (!dati || !mappaEl.current || mappa.current) return;
    const m = L.map(mappaEl.current, { scrollWheelZoom: false });
    aggiungiSfondo(m);
    const confine = L.polygon(CONFINE_COMUNE, { color: "#4867a8", weight: 2, dashArray: "6 6", fill: false }).addTo(m);
    m.fitBounds(confine.getBounds(), { padding: [10, 10] });
    livello.current = L.layerGroup().addTo(m);
    mappa.current = m;
    return () => { m.remove(); mappa.current = null; };
  }, [dati !== null]); // eslint-disable-line react-hooks/exhaustive-deps

  // Eventi sulla mappa: linea del tratto (se c'è) + segnaposto.
  useEffect(() => {
    const g = livello.current;
    if (!g) return;
    g.clearLayers();
    marker.current.clear();
    for (const e of visibili) {
      const t = TIPI_EVENTO[e.tipo];
      if (e.geometria && e.geometria.length > 1) {
        L.polyline(e.geometria, { color: t.colore, weight: 6, opacity: 0.75 }).addTo(g);
      }
      const icon = L.divIcon({
        className: "tc-pin",
        html: `<span style="border-color:${t.colore}">${t.icon}</span>`,
        iconSize: [34, 34], iconAnchor: [17, 17], popupAnchor: [0, -16],
      });
      const html = `<strong>${t.icon} ${esc(e.descrizione || t.label)}</strong>` +
        dove(e).map((r) => `<br>${esc(r)}`).join("") +
        `<br><span style="color:#6b7088">dal ${esc(giornoOra(e.inizio ?? e.visto_dal))}</span>`;
      marker.current.set(e.id, L.marker([e.lat, e.lng], { icon }).addTo(g).bindPopup(html));
    }
    // Al primo caricamento si inquadrano gli eventi (il comune intero li rende puntini); dopo, gli
    // aggiornamenti automatici non spostano la mappa sotto il dito di chi la sta guardando.
    if (!inquadrato.current && visibili.length && mappa.current) {
      inquadrato.current = true;
      mappa.current.fitBounds(visibili.map((e) => [e.lat, e.lng] as L.LatLngTuple), { padding: [40, 40], maxZoom: 15 });
    }
  }, [visibili, dati]);

  function mostra(e: EventoCitta) {
    const m = mappa.current;
    if (!m) return;
    mappaEl.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    m.flyTo([e.lat, e.lng], 17);
    setTimeout(() => marker.current.get(e.id)?.openPopup(), 600);
  }

  if (errore && !dati) return <div className="page"><div className="card avviso">Dati non disponibili al momento, riprova tra poco.</div></div>;
  if (!dati) return <SkeletonLista n={3} />;

  const conta = (t: TipoEvento) => dati.eventi.filter((e) => e.tipo === t).length;
  const cambia = (t: TipoEvento) => {
    const n = new Set(filtro);
    if (n.has(t)) n.delete(t); else n.add(t);
    setFiltro(n.size ? n : new Set(ORDINE));
  };

  return (
    <div className="page">
      <h2 className="rif-sub" style={{ marginTop: 4 }}>Traffico in città</h2>
      <p className="traffico-aggiorno">
        {dati.aggiornato ? <>🕒 Ultimo controllo: <strong>{ora(dati.aggiornato)}</strong> · </> : null}
        Incidenti, chiusure e lavori dentro il comune di Esempiopoli.
      </p>

      {datoVecchio(dati.aggiornato) && (
        <div className="card avviso" role="status">
          ⚠️ {dati.aggiornato
            ? `Dati non aggiornati: l'ultimo controllo riuscito è delle ${ora(dati.aggiornato)}.`
            : "Dati non ancora disponibili."}{" "}
          Quello che vedi potrebbe non corrispondere alla situazione attuale
          {typeof navigator !== "undefined" && !navigator.onLine ? " (sei offline)" : ""}. Di norma il
          controllo avviene ogni 10-30 minuti.
        </div>
      )}

      <div className="adm-chips" role="group" aria-label="Tipi di evento">
        {ORDINE.map((t) => (
          <button key={t} className={"adm-chip" + (filtro.has(t) ? " is-active" : "")} aria-pressed={filtro.has(t)} onClick={() => cambia(t)}>
            {TIPI_EVENTO[t].icon} {TIPI_EVENTO[t].plurale} · {conta(t)}
          </button>
        ))}
      </div>

      <div ref={mappaEl} className="map-full tc-mappa" style={{ marginTop: 12 }} />

      {visibili.length === 0 ? (
        <div className="card" style={{ color: "var(--ink)" }}>
          {datoVecchio(dati.aggiornato)
            ? "Nessun evento nell'ultimo controllo riuscito."
            : "✅ Nessun evento segnalato in città in questo momento."}
        </div>
      ) : (
        visibili.map((e) => {
          const t = TIPI_EVENTO[e.tipo];
          const ritardo = e.ritardo_s && e.ritardo_s >= 60 ? `${Math.round(e.ritardo_s / 60)} min di ritardo` : null;
          const km = e.lunghezza_m && e.lunghezza_m >= 100
            ? (e.lunghezza_m >= 1000 ? `${(e.lunghezza_m / 1000).toFixed(1).replace(".", ",")} km` : `${e.lunghezza_m} m`)
            : null;
          return (
            <article key={e.id} className="card tc-card" style={{ borderLeftColor: t.colore }}>
              <p className="tc-tipo" style={{ color: t.colore }}>{t.icon} {t.label}{e.strada ? ` · ${e.strada}` : ""}</p>
              {e.descrizione && e.descrizione !== t.label && <p className="tc-desc">{e.descrizione}</p>}
              {dove(e).map((r) => <p key={r} className="tc-riga">{r}</p>)}
              <p className="tc-meta">
                Dal {giornoOra(e.inizio ?? e.visto_dal)}
                {e.fine_prevista && new Date(e.fine_prevista) > new Date() ? ` · fine prevista ${giornoOra(e.fine_prevista)}` : ""}
                {[ritardo, km].filter(Boolean).map((x) => ` · ${x}`).join("")}
              </p>
              <div className="servizio-azioni" style={{ marginTop: 8 }}>
                <button className="btn-secondario" onClick={() => mostra(e)}>🗺️ Sulla mappa</button>
                <a className="btn-secondario" href={`https://www.google.com/maps?q=${e.lat},${e.lng}`} target="_blank" rel="noreferrer">
                  Apri in Maps
                </a>
              </div>
            </article>
          );
        })
      )}

      <p className="rif-nota">
        Dati TomTom, controllati ogni 10 minuti nelle ore di punta dei giorni feriali e ogni 30 negli altri
        momenti. Un evento sparisce quando TomTom lo dà per concluso. Per le strade verso Milano, Pavia e
        gli altri comuni c'è la sezione <Link to="/traffico">Traffico</Link>.
      </p>
    </div>
  );
}
