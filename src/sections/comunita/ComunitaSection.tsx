import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { ProponiLuogo } from "@/shared/proponi/ProponiLuogo";
import { useAuth } from "@/shared/auth/useAuth";
import { Login } from "@/sections/segnalazioni/Login";
import { SCUOLE, VOLONTARIATO, PARROCCHIE, getAssociazioniProposte } from "./data";
import type { ScuolaTipo, Parrocchia, Associazione, Scuola } from "./data";

const CENTRO: L.LatLngTuple = [45.0, 9.0];
type Cat = "scuole" | "volontariato" | "parrocchie";

const CHIPS: { id: Cat; label: string; icon: string }[] = [
  { id: "scuole", label: "Scuole", icon: "🏫" },
  { id: "volontariato", label: "Volontariato", icon: "🤝" },
  { id: "parrocchie", label: "Luoghi di culto", icon: "🛐" },
];

const TIPO_LABEL: Record<ScuolaTipo, string> = {
  nido: "Asilo nido",
  infanzia: "Scuola dell'infanzia",
  primaria: "Scuola primaria",
  media: "Secondaria I grado",
  superiore: "Scuola superiore",
};

/** Filtri per tipo scuola nell'elenco sotto la mappa. */
const SCUOLA_TIPO_CHIPS: { id: ScuolaTipo | "tutte"; label: string }[] = [
  { id: "tutte", label: "Tutte" },
  { id: "nido", label: "Nidi" },
  { id: "infanzia", label: "Infanzia" },
  { id: "primaria", label: "Primaria" },
  { id: "media", label: "Medie" },
  { id: "superiore", label: "Superiori" },
];
const SENZA_ISTITUTO = "Altre scuole (comunali/paritarie)";

/** Riga contatti (tel/email/sito) di una scuola nell'elenco. */
function ContattiScuola({ s }: { s: Scuola }) {
  if (!s.tel && !s.email && !s.sito) return null;
  return (
    <div className="scuola-contatti">
      {s.tel && <a href={`tel:${s.tel.replace(/\s/g, "")}`}>📞 {s.tel}</a>}
      {s.email && <a href={`mailto:${s.email}`}>✉️ {s.email}</a>}
      {s.sito && <a href={s.sito} target="_blank" rel="noreferrer">🌐 Sito</a>}
    </div>
  );
}

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);
}

/** Riga contatto (tel/email/sito/social) per i popup, se il valore è presente. */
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

function popupScuola(s: Scuola): string {
  const ist = s.istituto ? `<div style="margin-top:4px;color:#6b7088">🏫 ${esc(s.istituto)}</div>` : "";
  const indir = s.indirizzo ? `<div style="margin-top:2px;color:#6b7088">📍 ${esc(s.indirizzo)}</div>` : "";
  const orari = s.orari ? `<div style="margin-top:2px;color:#6b7088">🕘 ${esc(s.orari)}</div>` : "";
  const contatti = rigaTel(s.tel) + rigaEmail(s.email) + rigaLink(s.sito, "Sito", "🌐");
  return `<strong>🏫 ${esc(s.nome)}</strong><div style="color:#6b7088">${esc(TIPO_LABEL[s.tipo])}</div>${ist}${indir}${orari}${contatti}`;
}

function popupAssoc(a: Associazione): string {
  const ambito = a.ambito ? `<div style="color:#6b7088">${esc(a.ambito)}</div>` : "";
  const indir = a.indirizzo ? `<div style="margin-top:4px;color:#6b7088">📍 ${esc(a.indirizzo)}</div>` : "";
  const descr = a.descrizione ? `<div style="margin-top:6px">${esc(a.descrizione)}</div>` : "";
  const contatti = rigaTel(a.contatto) + rigaEmail(a.email) + rigaLink(a.sito, "Sito", "🌐");
  const approx = a.approssimativa
    ? `<div style="margin-top:4px;color:#9a6a00;font-size:12px">⚠️ Posizione approssimativa</div>` : "";
  return `<strong>🤝 ${esc(a.nome)}</strong>${ambito}${indir}${descr}${contatti}${approx}`;
}

function popupParrocchia(p: Parrocchia): string {
  const emoji = p.icona ?? "⛪";
  const indir = p.indirizzo ? `<div style="color:#6b7088">📍 ${esc(p.indirizzo)}</div>` : "";
  const approx = p.approssimativa
    ? `<div style="margin-top:6px;color:#9a6a00;font-size:12px">⚠️ Posizione approssimativa</div>`
    : "";

  // Culto NON cattolico: confessione + contatti, niente orari messe.
  if (p.culto) {
    const conf = `<div style="color:#6b7088">${esc(p.culto)}</div>`;
    const contatti = rigaTel(p.tel) + rigaEmail(p.email) + rigaLink(p.sito, "Sito", "🌐");
    return `<strong>${emoji} ${esc(p.nome)}</strong>${conf}${indir}${contatti}${approx}`;
  }

  // Cattolico: orari messe come prima.
  const m = p.messe;
  const righe: string[] = [];
  if (m?.feriali) righe.push(`<div>Feriali: <strong>${esc(m.feriali)}</strong></div>`);
  if (m?.prefestiva) righe.push(`<div>Prefestiva: <strong>${esc(m.prefestiva)}</strong></div>`);
  if (m?.festiva) righe.push(`<div>Festiva: <strong>${esc(m.festiva)}</strong></div>`);
  const messe = righe.length
    ? `<div style="margin-top:6px"><span style="color:#6b7088">🕑 Orari messe</span>${righe.join("")}</div>`
    : `<div style="margin-top:6px;color:#6b7088">🕑 Orari messe da verificare — chiama la parrocchia.</div>`;
  const tel = p.tel
    ? `<div style="margin-top:6px">📞 <a href="tel:${esc(p.tel.replace(/\s/g, ""))}">${esc(p.tel)}</a></div>`
    : "";
  const sottotitolo = p.tipo === "chiesa"
    ? `<div style="color:#6b7088;font-size:12px">Chiesa non parrocchiale${p.retta ? ` · ${esc(p.retta)}` : ""}</div>`
    : "";
  return `<strong>${emoji} ${esc(p.nome)}</strong>${p.zona ? `<br><span style="color:#6b7088">${esc(p.zona)}</span>` : ""}${sottotitolo}${indir}${messe}${tel}${approx}`;
}

export function ComunitaSection() {
  const { user } = useAuth();
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const groupsRef = useRef<Record<Cat, L.LayerGroup> | null>(null);
  const [visible, setVisible] = useState<Record<Cat, boolean>>({
    scuole: true, volontariato: true, parrocchie: true,
  });
  const [tipoScuola, setTipoScuola] = useState<ScuolaTipo | "tutte">("tutte");
  const [proponi, setProponi] = useState(false);
  const [proposteAssoc, setProposteAssoc] = useState<Associazione[]>([]);

  useEffect(() => {
    let vivo = true;
    getAssociazioniProposte().then((d) => vivo && setProposteAssoc(d)).catch(() => {});
    return () => { vivo = false; };
  }, []);

  // Aggiunge al layer "volontariato" i pin delle associazioni approvate (unite ai dati statici).
  useEffect(() => {
    const groups = groupsRef.current;
    if (!groups || !proposteAssoc.length) return;
    const added: L.Marker[] = [];
    for (const a of proposteAssoc) {
      const icon = L.divIcon({
        className: "segn-pin is-assoc", html: "<span>🤝</span>",
        iconSize: [32, 32], iconAnchor: [16, 16], popupAnchor: [0, -15],
      });
      added.push(L.marker([a.lat, a.lng], { icon }).addTo(groups.volontariato).bindPopup(popupAssoc(a)));
    }
    return () => { for (const m of added) m.remove(); };
  }, [proposteAssoc]);

  useEffect(() => {
    if (!ref.current || mapRef.current) return;
    const map = L.map(ref.current).setView(CENTRO, 14);
    L.tileLayer("https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png", {
      attribution: "© OpenStreetMap, © CARTO",
      maxZoom: 19,
    }).addTo(map);
    mapRef.current = map;

    const groups: Record<Cat, L.LayerGroup> = {
      scuole: L.layerGroup(), volontariato: L.layerGroup(), parrocchie: L.layerGroup(),
    };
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

    for (const s of SCUOLE) {
      pin(groups.scuole, s.lat, s.lng, "is-scuola", "🏫", popupScuola(s));
    }
    for (const a of VOLONTARIATO) {
      pin(groups.volontariato, a.lat, a.lng, "is-assoc", "🤝", popupAssoc(a));
    }
    for (const p of PARROCCHIE) {
      pin(groups.parrocchie, p.lat, p.lng, "is-parrocchia", p.icona ?? "⛪", popupParrocchia(p));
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

  // Elenco scuole sotto la mappa: filtrato per tipo e raggruppato per istituto comprensivo.
  const scuoleFiltrate = tipoScuola === "tutte" ? SCUOLE : SCUOLE.filter((s) => s.tipo === tipoScuola);
  const gruppiScuole = (() => {
    const m = new Map<string, Scuola[]>();
    for (const s of scuoleFiltrate) {
      const ist = s.istituto ?? SENZA_ISTITUTO;
      (m.get(ist) ?? m.set(ist, []).get(ist)!).push(s);
    }
    return [...m.entries()]
      .map(([ist, items]) => ({ ist, items }))
      .sort((a, b) => (a.ist === SENZA_ISTITUTO ? 1 : 0) - (b.ist === SENZA_ISTITUTO ? 1 : 0));
  })();

  if (proponi) {
    return user
      ? <ProponiLuogo user={user} tipo="associazione" onChiudi={() => setProponi(false)} />
      : (
        <div className="page">
          <button className="smartpark-btn" onClick={() => setProponi(false)} style={{ marginBottom: 14 }}>
            ← Torna alla Comunità
          </button>
          <p className="rif-nota" style={{ marginTop: 0 }}>
            Per segnalare un'associazione accedi con Google: così possiamo avvisarti quando la
            proposta viene approvata o rifiutata.
          </p>
          <Login />
        </div>
      );
  }

  return (
    <div className="page">
      <h1 className="onb-title" style={{ marginTop: 4 }}>Comunità</h1>
      <p className="onb-sub">Scuole, volontariato e luoghi di culto a Esempiopoli sulla mappa. Per squadre e impianti vai su <Link to="/sport">Sport</Link>.</p>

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

      {visible.scuole && (
        <div className="scuole-dir">
          <h2 className="scuole-dir-tit">🏫 Elenco scuole</h2>
          <div className="scuole-filtri">
            {SCUOLA_TIPO_CHIPS.map((t) => (
              <button
                key={t.id}
                className={"map-chip" + (tipoScuola === t.id ? " is-on" : "")}
                onClick={() => setTipoScuola(t.id)}
                aria-pressed={tipoScuola === t.id}
              >
                {t.label}
              </button>
            ))}
          </div>
          {gruppiScuole.map((g) => (
            <section key={g.ist} className="scuola-gruppo">
              <h3 className="scuola-ist">{g.ist}</h3>
              {g.items.map((s) => (
                <div key={s.nome + s.lat} className="scuola-row">
                  <div className="scuola-row-top">
                    <span className="scuola-badge">{TIPO_LABEL[s.tipo]}</span>
                    <strong>{s.nome}</strong>
                  </div>
                  {s.indirizzo && <div className="scuola-ind">📍 {s.indirizzo}</div>}
                  {s.orari && <div className="scuola-ind">🕘 {s.orari}</div>}
                  <ContattiScuola s={s} />
                </div>
              ))}
            </section>
          ))}
        </div>
      )}

      {VOLONTARIATO.length === 0 && (
        <p className="rif-nota" style={{ marginTop: 12 }}>
          🤝 Le associazioni di volontariato saranno aggiunte presto. Gestisci un'associazione?
          Faccela conoscere proponendola tra gli eventi.
        </p>
      )}

      <button className="smartpark-btn" onClick={() => setProponi(true)} style={{ marginTop: 14 }}>
        ➕ Segnala un'associazione
      </button>
      <Link className="btn-secondario" to="/eventi" style={{ marginTop: 10 }}>
        📅 Segnala un open day o un evento
      </Link>

      <p className="rif-nota">
        🛐 Luoghi di culto di Esempiopoli: parrocchie cattoliche (annuario della diocesi locale) e altre
        confessioni (islamica, ortodossa, evangelica, Testimoni di Geova). Gli <strong>orari delle messe
        sono indicativi</strong> e possono cambiare per stagione o festività: verifica sempre con la comunità.
      </p>
      <p className="rif-nota">
        Fonti: scuole — contatti dagli istituti comprensivi (siti .edu.it), coordinate OpenStreetMap;
        associazioni di volontariato — fonti ufficiali e proposte dei cittadini (moderate).
        Segnala correzioni o aggiunte dalla sezione Segnalazioni.
      </p>
    </div>
  );
}
