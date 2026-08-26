import { useEffect, useRef, useState } from "react";
import { useLingua } from "@/shared/i18n/lingua";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { POI_TURISTICI, CAT_GUIDA, fotoUrl, fotoCredito } from "./poi";
import type { GuidaCat, PoiTuristico } from "./poi";

const CENTRO: L.LatLngTuple = [45.0, 9.0];

// Audioguide pre-generate (ElevenLabs), hostate sul sito (cartella fuori da /app, non toccata dal deploy).
const AUDIO_BASE = "https://example.com/audioguida/"; // ⬅️ la cartella audioguide del TUO sito

export function GuidaSection() {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [filtro, setFiltro] = useState<GuidaCat | "tutti">("tutti");
  const [sel, setSel] = useState<PoiTuristico | null>(null);
  const { lingua, setLingua } = useLingua(); // lingua GLOBALE dell'app (toggle in Home o qui)
  const [parla, setParla] = useState(false);

  // crea la mappa una volta
  useEffect(() => {
    if (!ref.current || mapRef.current) return;
    const map = L.map(ref.current, { zoomControl: true }).setView(CENTRO, 16);
    L.tileLayer("https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png", {
      attribution: "© OpenStreetMap, © CARTO",
      maxZoom: 19,
    }).addTo(map);
    mapRef.current = map;
    return () => { map.remove(); mapRef.current = null; };
  }, []);

  // (ri)disegna i marker quando cambia il filtro
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const gruppo = L.layerGroup().addTo(map);
    const visibili = POI_TURISTICI.filter((p) => filtro === "tutti" || p.cat === filtro);
    for (const p of visibili) {
      const c = CAT_GUIDA[p.cat];
      const icon = L.divIcon({
        className: `segn-pin is-guida-${p.cat}`,
        html: `<span>${c.icon}</span>`,
        iconSize: [34, 34], iconAnchor: [17, 17],
      });
      L.marker([p.lat, p.lon], { icon, title: p.nome })
        .addTo(gruppo)
        .on("click", () => {
          setSel(p);
          map.panTo([p.lat, p.lon], { animate: true });
        });
    }
    return () => { gruppo.remove(); };
  }, [filtro]);

  // ferma l'audio (mp3 + sintesi) quando cambi POI/lingua o smonti
  function stopAudio() {
    if (audioRef.current) { audioRef.current.pause(); audioRef.current = null; }
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  }
  useEffect(() => () => stopAudio(), []);
  useEffect(() => { stopAudio(); setParla(false); }, [sel, lingua]);

  function testo(p: PoiTuristico): string | null {
    return lingua === "en" ? p.storia_en ?? null : p.storia;
  }

  function ascolta(p: PoiTuristico) {
    const file = lingua === "en" ? p.audio_en : p.audio_it;
    // Audio pre-generato (mp3 ElevenLabs): play / pausa.
    if (file) {
      const cur = audioRef.current;
      if (cur && !cur.paused) { cur.pause(); setParla(false); return; }
      let a = cur;
      if (!a) {
        a = new Audio(AUDIO_BASE + file);
        audioRef.current = a;
        a.addEventListener("ended", () => setParla(false));
        a.addEventListener("error", () => { setParla(false); audioRef.current = null; });
      }
      a.play().then(() => setParla(true)).catch(() => setParla(false));
      return;
    }
    // Fallback (es. inglese non ancora disponibile): sintesi vocale del browser.
    const t = testo(p);
    if (!t || !("speechSynthesis" in window)) return;
    if (parla) { window.speechSynthesis.cancel(); setParla(false); return; }
    const u = new SpeechSynthesisUtterance(t);
    u.lang = lingua === "en" ? "en-GB" : "it-IT";
    u.onend = () => setParla(false);
    setParla(true);
    window.speechSynthesis.speak(u);
  }

  const chips: { id: GuidaCat | "tutti"; label: string; icon: string }[] = [
    { id: "tutti", label: "Tutti", icon: "📍" },
    ...(Object.keys(CAT_GUIDA) as GuidaCat[]).map((k) => ({ id: k, label: CAT_GUIDA[k].label, icon: CAT_GUIDA[k].icon })),
  ];

  return (
    <div className="page guida-page">
      <h1 className="onb-title" style={{ marginTop: 4 }}>Guida turistica</h1>
      <p className="onb-sub">Musei, chiese e monumenti di Esempiopoli. Tocca un punto per scoprirne la storia.</p>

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
            <span className="guida-cat-badge" style={{ background: CAT_GUIDA[sel.cat].colore }}>
              {CAT_GUIDA[sel.cat].icon} {CAT_GUIDA[sel.cat].label.replace(/i$/, "o")}
            </span>
            <button className="guida-x" onClick={() => setSel(null)} aria-label="Chiudi">✕</button>
          </div>
          <h2 className="guida-nome">{sel.nome}</h2>
          <p className="guida-breve">{sel.breve}</p>

          {sel.foto && (
            <figure className="guida-foto">
              <img
                src={fotoUrl(sel.foto)}
                alt={sel.nome}
                loading="lazy"
                onError={(e) => { const f = e.currentTarget.closest("figure"); if (f) (f as HTMLElement).style.display = "none"; }}
              />
              {fotoCredito(sel.foto) ? (
                <figcaption>
                  <a href={fotoCredito(sel.foto)!} target="_blank" rel="noreferrer">Foto: Wikimedia Commons</a>
                </figcaption>
              ) : sel.credito ? (
                <figcaption>Foto: {sel.credito}</figcaption>
              ) : null}
            </figure>
          )}

          <div className="guida-lingua" role="tablist" aria-label="Lingua">
            <button className={"guida-lang" + (lingua === "it" ? " is-active" : "")} onClick={() => setLingua("it")}>🇮🇹 ITA</button>
            <button className={"guida-lang" + (lingua === "en" ? " is-active" : "")} onClick={() => setLingua("en")}>🇬🇧 ENG</button>
          </div>

          {testo(sel) ? (
            <>
              {(lingua === "en" ? sel.audio_en : sel.audio_it) ? (
                <button className="btn-primario guida-audio" onClick={() => ascolta(sel)}>
                  {parla ? "⏸️ Pausa audioguida" : "🔊 Ascolta l'audioguida"}
                </button>
              ) : (
                <span className="guida-audio-soon">🔊 Audioguida vocale in arrivo</span>
              )}
              <p className="guida-storia">{testo(sel)}</p>
            </>
          ) : (
            <p className="guida-storia muted">Versione in inglese in arrivo.</p>
          )}
          <p className="guida-foot">
            <a href={`https://www.google.com/maps/dir/?api=1&destination=${sel.lat},${sel.lon}`} target="_blank" rel="noreferrer">
              🧭 Come arrivare →
            </a>
          </p>
        </section>
      )}
      <p className="rif-nota" style={{ marginTop: 12 }}>
        Fonte: testi a cura della redazione (knowledge base locale sulla città); coordinate OpenStreetMap,
        foto Wikimedia Commons.
      </p>
    </div>
  );
}
