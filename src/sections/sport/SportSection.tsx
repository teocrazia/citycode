import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import { ProponiLuogo } from "@/shared/proponi/ProponiLuogo";
import { useAuth } from "@/shared/auth/useAuth";
import { Login } from "@/sections/segnalazioni/Login";
import "leaflet/dist/leaflet.css";
import { IMPIANTI, SOCIETA, SPORT_EMOJI, getSocietaProposte, getImpiantiProposti } from "./data";
import type { Societa, Impianto } from "./data";

const SUPA = import.meta.env.VITE_SUPABASE_URL as string | undefined;
// ⬇️ PERSONALIZZA: questo blocco segue la "squadra di punta" della città (nell'app originale,
// il basket di Serie A2 via scoreboard LNP). Adatta lega/link alla tua squadra, o rimuovilo.
const LNP_A2 = "https://www.legapallacanestro.com/serie-a2";
const LNP_LIVE = "https://lnppass.legapallacanestro.com/seriea2";
const CENTRO: L.LatLngTuple = [45.0, 9.0];

interface Partita {
  casa: string;
  ospite: string;
  casaScore: number | null;
  ospiteScore: number | null;
  testoPunteggio: string;
  link: string | null;
  inCasa: boolean;
}

type Cat = "societa" | "impianti";
const CHIPS: { id: Cat; label: string; icon: string }[] = [
  { id: "societa", label: "Società", icon: "🏆" },
  { id: "impianti", label: "Impianti", icon: "🏟️" },
];

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);
}
function rigaTel(tel?: string): string {
  return tel ? `<div style="margin-top:4px">📞 <a href="tel:${esc(tel.replace(/\s/g, ""))}">${esc(tel)}</a></div>` : "";
}
function rigaEmail(email?: string): string {
  return email ? `<div style="margin-top:2px">✉️ <a href="mailto:${esc(email)}">${esc(email)}</a></div>` : "";
}
function rigaLink(url: string | undefined, etichetta: string, emoji: string): string {
  if (!url) return "";
  const href = /^https?:\/\//.test(url) ? url : `https://${url}`;
  return `<div style="margin-top:2px">${emoji} <a href="${esc(href)}" target="_blank" rel="noopener">${esc(etichetta)}</a></div>`;
}
function popupSocieta(s: Societa): string {
  const emoji = SPORT_EMOJI[s.sport] ?? "🏆";
  const sub = [s.sportLabel, s.categoria].filter(Boolean).join(" · ");
  const sottotitolo = sub ? `<div style="color:#6b7088">${esc(sub)}</div>` : "";
  const impianto = s.impianto ? `<div style="margin-top:4px;color:#6b7088">📍 ${esc(s.impianto)}</div>` : "";
  const descr = s.descrizione ? `<div style="margin-top:6px">${esc(s.descrizione)}</div>` : "";
  const contatti = rigaTel(s.tel) + rigaEmail(s.email)
    + rigaLink(s.sito, "Sito", "🌐") + rigaLink(s.fb, "Facebook", "📘") + rigaLink(s.ig, "Instagram", "📸");
  const nota = s.nota ? `<div style="margin-top:6px;color:#6b7088;font-size:12px">${esc(s.nota)}</div>` : "";
  const approx = s.approssimativa
    ? `<div style="margin-top:4px;color:#9a6a00;font-size:12px">⚠️ Posizione approssimativa</div>` : "";
  return `<strong>${emoji} ${esc(s.nome)}</strong>${sottotitolo}${impianto}${descr}${contatti}${nota}${approx}`;
}

export function SportSection() {
  const { user } = useAuth();
  const [stato, setStato] = useState<"load" | "ok" | "err">("load");
  const [partita, setPartita] = useState<Partita | null>(null);

  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const groupsRef = useRef<Record<Cat, L.LayerGroup> | null>(null);
  const [visible, setVisible] = useState<Record<Cat, boolean>>({ societa: true, impianti: true });
  const [proponi, setProponi] = useState<null | "societa" | "impianto">(null);
  const [proposteSoc, setProposteSoc] = useState<Societa[]>([]);
  const [proposteImp, setProposteImp] = useState<Impianto[]>([]);

  useEffect(() => {
    let vivo = true;
    getSocietaProposte().then((d) => vivo && setProposteSoc(d)).catch(() => {});
    getImpiantiProposti().then((d) => vivo && setProposteImp(d)).catch(() => {});
    return () => { vivo = false; };
  }, []);

  // Aggiunge al layer "società" i pin delle proposte approvate (uniti ai dati statici).
  useEffect(() => {
    const groups = groupsRef.current;
    if (!groups || !proposteSoc.length) return;
    const added: L.Marker[] = [];
    for (const s of proposteSoc) {
      const icon = L.divIcon({
        className: "segn-pin is-societa",
        html: `<span>${SPORT_EMOJI[s.sport] ?? "🏆"}</span>`,
        iconSize: [32, 32], iconAnchor: [16, 16], popupAnchor: [0, -15],
      });
      added.push(L.marker([s.lat, s.lng], { icon }).addTo(groups.societa).bindPopup(popupSocieta(s)));
    }
    return () => { for (const m of added) m.remove(); };
  }, [proposteSoc]);

  // Aggiunge al layer "impianti" i pin degli impianti proposti e approvati.
  useEffect(() => {
    const groups = groupsRef.current;
    if (!groups || !proposteImp.length) return;
    const added: L.Marker[] = [];
    for (const i of proposteImp) {
      const icon = L.divIcon({
        className: "segn-pin is-impianto", html: "<span>🏟️</span>",
        iconSize: [32, 32], iconAnchor: [16, 16], popupAnchor: [0, -15],
      });
      const html = `<strong>🏟️ ${esc(i.nome)}</strong>`
        + (i.sport ? `<br><span style="color:#6b7088">${esc(i.sport)}</span>` : "")
        + (i.descrizione ? `<div style="margin-top:6px">${esc(i.descrizione)}</div>` : "");
      added.push(L.marker([i.lat, i.lng], { icon }).addTo(groups.impianti).bindPopup(html));
    }
    return () => { for (const m of added) m.remove(); };
  }, [proposteImp]);

  useEffect(() => {
    let vivo = true;
    async function carica() {
      if (!SUPA) { setStato("err"); return; }
      try {
        const r = await fetch(`${SUPA}/functions/v1/sport-basket`);
        const d = await r.json();
        if (!vivo) return;
        setPartita(d.partita ?? null);
        setStato("ok");
      } catch {
        if (vivo) setStato("err");
      }
    }
    carica();
    const t = setInterval(carica, 60000); // si aggiorna ogni 60s (come il feed LNP)
    return () => { vivo = false; clearInterval(t); };
  }, []);

  useEffect(() => {
    if (!ref.current || mapRef.current) return;
    const map = L.map(ref.current).setView(CENTRO, 14);
    L.tileLayer("https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png", {
      attribution: "© OpenStreetMap, © CARTO",
      maxZoom: 19,
    }).addTo(map);
    mapRef.current = map;

    const groups: Record<Cat, L.LayerGroup> = { societa: L.layerGroup(), impianti: L.layerGroup() };
    groupsRef.current = groups;
    for (const c of CHIPS) if (visible[c.id]) groups[c.id].addTo(map);

    function pin(group: L.LayerGroup, lat: number, lon: number, classe: string, glifo: string, html: string) {
      const icon = L.divIcon({
        className: `segn-pin ${classe}`,
        html: `<span>${glifo}</span>`,
        iconSize: [32, 32], iconAnchor: [16, 16], popupAnchor: [0, -15],
      });
      L.marker([lat, lon], { icon }).addTo(group).bindPopup(html);
    }

    for (const s of SOCIETA) {
      pin(groups.societa, s.lat, s.lng, "is-societa", SPORT_EMOJI[s.sport] ?? "🏆", popupSocieta(s));
    }
    for (const i of IMPIANTI) {
      pin(groups.impianti, i.lat, i.lng, "is-impianto", "🏟️",
        `<strong>🏟️ ${esc(i.nome)}</strong>`
        + (i.sport ? `<br><span style="color:#6b7088">${esc(i.sport)}</span>` : "")
        + (i.descrizione ? `<div style="margin-top:6px">${esc(i.descrizione)}</div>` : ""));
    }

    return () => {
      map.remove();
      mapRef.current = null;
      groupsRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const groups = groupsRef.current;
    if (!map || !groups) return;
    for (const c of CHIPS) {
      const g = groups[c.id];
      if (visible[c.id] && !map.hasLayer(g)) g.addTo(map);
      else if (!visible[c.id] && map.hasLayer(g)) map.removeLayer(g);
    }
  }, [visible]);

  const haPunti = partita && partita.casaScore != null && partita.ospiteScore != null;

  if (proponi) {
    return user
      ? <ProponiLuogo user={user} tipo={proponi} onChiudi={() => setProponi(null)} />
      : (
        <div className="page">
          <button className="smartpark-btn" onClick={() => setProponi(null)} style={{ marginBottom: 14 }}>
            ← Torna allo sport
          </button>
          <p className="rif-nota" style={{ marginTop: 0 }}>
            Per segnalare una società o un impianto accedi con Google: così possiamo avvisarti
            quando la proposta viene approvata o rifiutata.
          </p>
          <Login />
        </div>
      );
  }

  return (
    <div className="page">
      <h1 className="onb-title" style={{ marginTop: 4 }}>Sport</h1>
      <p className="onb-sub">🏀 Esempiopoli Basket — basket Serie A2</p>

      {stato === "load" && <p className="rif-nota">Caricamento risultati…</p>}
      {stato === "err" && <p className="rif-nota">Risultati non disponibili al momento. Riprova più tardi.</p>}

      {stato === "ok" && (
        partita ? (
          <section className="card" style={{ marginTop: 10 }}>
            <p className="rif-nota" style={{ marginTop: 0 }}>
              {haPunti ? "🔴 Partita di oggi (in diretta o conclusa)" : "🗓️ Partita di oggi"}
            </p>
            <div className="sport-score">
              <span className={"sport-team" + (partita.inCasa ? " is-vige" : "")}>{partita.casa}</span>
              <span className="sport-pt">{haPunti ? `${partita.casaScore} – ${partita.ospiteScore}` : partita.testoPunteggio}</span>
              <span className={"sport-team" + (!partita.inCasa ? " is-vige" : "")}>{partita.ospite}</span>
            </div>
            {partita.link && (
              <a className="btn-primario" href={partita.link} target="_blank" rel="noreferrer" style={{ marginTop: 12 }}>
                ▶️ Segui il live su LNP
              </a>
            )}
            <p className="rif-nota" style={{ marginTop: 10 }}>
              Il punteggio si aggiorna da solo ogni ~minuto. Fonte: Lega Nazionale Pallacanestro.
            </p>
          </section>
        ) : (
          <section className="card" style={{ marginTop: 10 }}>
            <p style={{ margin: 0, fontWeight: 600 }}>Nessuna partita in corso oggi.</p>
            <p className="rif-nota" style={{ marginTop: 6 }}>
              Quando la squadra di casa gioca, qui vedi il punteggio in tempo reale. Per calendario, risultati e
              classifica completa usa i link sotto.
            </p>
          </section>
        )
      )}

      <a className="btn-secondario" href={LNP_A2} target="_blank" rel="noreferrer" style={{ marginTop: 10 }}>
        📅 Calendario, risultati e classifica Serie A2 →
      </a>
      <a className="btn-secondario" href={LNP_LIVE} target="_blank" rel="noreferrer" style={{ marginTop: 8 }}>
        ▶️ Dirette LNP PASS →
      </a>

      <h2 className="onb-title" style={{ fontSize: 20, marginTop: 22 }}>Società e impianti sportivi</h2>
      <p className="onb-sub">Le squadre e gli impianti di Esempiopoli sulla mappa.</p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
        <button className="smartpark-btn" onClick={() => setProponi("societa")}>
          ➕ Segnala una società
        </button>
        <button className="smartpark-btn" onClick={() => setProponi("impianto")}>
          🏟️ Segnala un impianto
        </button>
      </div>
      <div className="map-chips">
        {CHIPS.map((c) => (
          <button
            key={c.id}
            className={"map-chip" + (visible[c.id] ? " is-on" : "")}
            onClick={() => setVisible((v) => ({ ...v, [c.id]: !v[c.id] }))}
            aria-pressed={visible[c.id]}
          >
            {c.icon} {c.label}
          </button>
        ))}
      </div>
      <div ref={ref} className="map-full" />
      <p className="rif-nota">
        🏆 Società da fonti ufficiali (siti/registri); alcune sedi sono indicative. Dati impianti da
        OpenStreetMap. Segnala correzioni o aggiunte dalla sezione Segnalazioni.
      </p>
    </div>
  );
}
