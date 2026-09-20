import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/shared/supabase/client";
import { useD } from "@/shared/i18n/lingua";
import { CATEGORIE as CAT_SEGN } from "@/sections/segnalazioni/types";
import { SPECIE } from "@/sections/animali/types";

/**
 * Sottopancia della Home: una riga che scorre come quella dei telegiornali, con le ultime
 * segnalazioni, gli annunci degli animali e gli eventi dei prossimi giorni. Ogni voce porta alla
 * sezione. Chi la usa sceglie cosa vederci, la velocità, o la toglie: preferenze sul dispositivo.
 */

type Tipo = "segnalazioni" | "animali" | "eventi";
type Velocita = "lenta" | "normale" | "veloce";

export interface PrefSottopancia {
  attivo: boolean;
  tipi: Record<Tipo, boolean>;
  velocita: Velocita;
}

const CHIAVE = "vc.sottopancia";
const PREDEFINITE: PrefSottopancia = {
  attivo: true,
  tipi: { segnalazioni: true, animali: true, eventi: true },
  velocita: "normale",
};

function leggi(): PrefSottopancia {
  try {
    const p = JSON.parse(localStorage.getItem(CHIAVE) ?? "null");
    if (!p) return PREDEFINITE;
    return { ...PREDEFINITE, ...p, tipi: { ...PREDEFINITE.tipi, ...(p.tipi ?? {}) } };
  } catch {
    return PREDEFINITE;
  }
}

const EVENTO_PREF = "vc-sottopancia";

/** Preferenze del sottopancia, condivise tra la barra e il link "rimettilo" in fondo alla Home. */
export function usePrefSottopancia(): [PrefSottopancia, (p: PrefSottopancia) => void] {
  const [pref, setPref] = useState<PrefSottopancia>(leggi);
  useEffect(() => {
    const aggiorna = () => setPref(leggi());
    window.addEventListener(EVENTO_PREF, aggiorna);
    window.addEventListener("storage", aggiorna);
    return () => {
      window.removeEventListener(EVENTO_PREF, aggiorna);
      window.removeEventListener("storage", aggiorna);
    };
  }, []);
  const salva = (p: PrefSottopancia) => {
    try { localStorage.setItem(CHIAVE, JSON.stringify(p)); } catch { /* resta per questa visita */ }
    setPref(p);
    window.dispatchEvent(new Event(EVENTO_PREF));
  };
  return [pref, salva];
}

// ---------------------------------------------------------------------------------------------
// Dati
// ---------------------------------------------------------------------------------------------

interface Voce {
  tipo: Tipo;
  testo: string;
  to: string;
}

const taglia = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const ROMA = "Europe/Rome";

function quandoEvento(iso: string): string {
  const d = new Date(iso);
  const giorno = (x: Date) => x.toLocaleDateString("it-IT", { timeZone: ROMA });
  const oggi = new Date();
  const domani = new Date(Date.now() + 86400_000);
  const ora = d.toLocaleTimeString("it-IT", { timeZone: ROMA, hour: "2-digit", minute: "2-digit" });
  const conOra = ora === "00:00" ? "" : ` ${ora}`;
  if (d.getTime() < oggi.getTime() - 3 * 3600_000) return "In corso";
  if (giorno(d) === giorno(oggi)) return `Oggi${conOra}`;
  if (giorno(d) === giorno(domani)) return `Domani${conOra}`;
  const nome = d.toLocaleDateString("it-IT", { timeZone: ROMA, weekday: "long" });
  return `${nome.charAt(0).toUpperCase()}${nome.slice(1)}${conOra}`;
}

const ANIMALE_TESTA: Record<string, string> = {
  scomparsi: "🆘 Scomparso",
  ritrovati: "🏡 Ritrovato",
  adozione: "❤️ In adozione",
};

// Cache di 5 minuti: la Home si riapre spesso, i contenuti cambiano poco.
let cache: { quando: number; voci: Promise<Record<Tipo, Voce[]>> } | null = null;

function carica(): Promise<Record<Tipo, Voce[]>> {
  if (cache && Date.now() - cache.quando < 5 * 60_000) return cache.voci;
  const voci = scarica().catch(() => {
    cache = null;
    return { segnalazioni: [], animali: [], eventi: [] };
  });
  cache = { quando: Date.now(), voci };
  return voci;
}

async function scarica(): Promise<Record<Tipo, Voce[]>> {
  if (!supabase) return { segnalazioni: [], animali: [], eventi: [] };
  const adesso = new Date();
  const settimanaFa = new Date(Date.now() - 7 * 86400_000).toISOString();
  const tra3giorni = new Date(Date.now() + 3 * 86400_000).toISOString();
  const treOreFa = new Date(Date.now() - 3 * 3600_000).toISOString();

  const [segn, anim, prossimi, inCorso] = await Promise.all([
    supabase.from("segnalazioni").select("id,categoria,via,descrizione")
      .in("stato", ["pubblicata", "in_carico"]).gt("moderato_at", settimanaFa)
      .order("created_at", { ascending: false }).limit(6),
    supabase.from("animali").select("id,categoria,specie,via")
      .eq("stato", "pubblicata").order("created_at", { ascending: false }).limit(5),
    // eventi che iniziano da qui a 3 giorni (o iniziati da meno di 3 ore)
    supabase.from("eventi").select("id,titolo,luogo,inizio,fine")
      .eq("stato", "pubblicato").gte("inizio", treOreFa).lte("inizio", tra3giorni)
      .order("inizio", { ascending: true }).limit(6),
    // mostre e iniziative lunghe già iniziate: poche, altrimenti occupano tutta la riga
    supabase.from("eventi").select("id,titolo,luogo,inizio,fine")
      .eq("stato", "pubblicato").lt("inizio", treOreFa).gte("fine", adesso.toISOString())
      .order("inizio", { ascending: false }).limit(2),
  ]);
  const ev = { data: [...(prossimi.data ?? []), ...(inCorso.data ?? [])] };

  const segnalazioni: Voce[] = (segn.data ?? []).map((r: any) => {
    const cat = CAT_SEGN.find((c) => c.id === r.categoria);
    const dove = r.via ? ` · ${taglia(r.via, 40)}` : "";
    const cosa = r.descrizione ? `: ${taglia(String(r.descrizione).replace(/\s+/g, " "), 55)}` : "";
    return { tipo: "segnalazioni", testo: `${cat?.icon ?? "📍"} ${cat?.label ?? "Segnalazione"}${dove}${cosa}`, to: `/segnalazioni/${r.id}` };
  });
  const animali: Voce[] = (anim.data ?? []).map((r: any) => {
    const specie = r.specie && r.specie !== "altro"
      ? (SPECIE.find((s) => s.id === r.specie)?.label.toLowerCase() ?? "animale")
      : "animale";
    const dove = r.via ? ` · ${taglia(r.via, 40)}` : "";
    return { tipo: "animali", testo: `${ANIMALE_TESTA[r.categoria] ?? "🐾"}: ${specie}${dove}`, to: "/animali" };
  });
  const eventi: Voce[] = (ev.data ?? []).filter((r: any) => r.inizio).map((r: any) => {
    const dove = r.luogo ? ` · ${taglia(r.luogo, 40)}` : "";
    return { tipo: "eventi", testo: `🎉 ${quandoEvento(r.inizio)} · ${taglia(r.titolo, 70)}${dove}`, to: "/eventi" };
  });
  return { segnalazioni, animali, eventi };
}

/** Alterna i tipi (evento, segnalazione, animale, evento…) invece di metterli in blocchi. */
function mescola(gruppi: Voce[][]): Voce[] {
  const out: Voce[] = [];
  const max = Math.max(0, ...gruppi.map((g) => g.length));
  for (let i = 0; i < max; i++) for (const g of gruppi) if (g[i]) out.push(g[i]);
  return out;
}

// ---------------------------------------------------------------------------------------------
// Barra
// ---------------------------------------------------------------------------------------------

const ETICHETTE: Record<Tipo, string> = { eventi: "🎉 Eventi", segnalazioni: "📍 Segnalazioni", animali: "🐾 Animali" };
// pixel al secondo: a "normale" si legge come il sottopancia di un telegiornale
const PX_AL_SECONDO: Record<Velocita, number> = { lenta: 40, normale: 60, veloce: 90 };

export function Sottopancia() {
  const td = useD();
  const [pref, salva] = usePrefSottopancia();
  const [dati, setDati] = useState<Record<Tipo, Voce[]> | null>(null);
  const [impostazioni, setImpostazioni] = useState(false);
  const [pausa, setPausa] = useState(false);
  const nastro = useRef<HTMLDivElement>(null);
  const [larghezza, setLarghezza] = useState(0);

  useEffect(() => {
    if (!pref.attivo) return;
    let vivo = true;
    carica().then((d) => { if (vivo) setDati(d); });
    return () => { vivo = false; };
  }, [pref.attivo]);

  const voci = useMemo(
    () => (dati ? mescola((["eventi", "segnalazioni", "animali"] as Tipo[]).filter((t) => pref.tipi[t]).map((t) => dati[t])) : []),
    [dati, pref.tipi],
  );

  // la durata dipende dalla lunghezza reale della riga, così la velocità resta la stessa
  useLayoutEffect(() => {
    setLarghezza(nastro.current ? nastro.current.scrollWidth / 2 : 0);
  }, [voci]);

  if (!pref.attivo || !dati) return null;
  const nessunTipo = !Object.values(pref.tipi).some(Boolean);
  if (!voci.length && !impostazioni && !nessunTipo) return null;

  const durata = Math.max(10, Math.round((larghezza || 1200) / PX_AL_SECONDO[pref.velocita]));
  const cambiaTipo = (t: Tipo) => salva({ ...pref, tipi: { ...pref.tipi, [t]: !pref.tipi[t] } });

  const riga = (copia: boolean) => (
    <ul className="stp-riga" aria-hidden={copia || undefined}>
      {voci.map((v, i) => (
        <li key={i}>
          <Link to={v.to} tabIndex={copia ? -1 : undefined} viewTransition>{v.testo}</Link>
        </li>
      ))}
    </ul>
  );

  return (
    <section className="stp" aria-label={td("In città adesso", "In città adesso")}>
      <div className="stp-barra">
        <span className="stp-bollo">{td("IN CITTÀ", "IN CITTÀ")}</span>
        <div
          className={"stp-finestra" + (pausa ? " is-pausa" : "")}
          onPointerDown={() => setPausa((p) => !p)}
        >
          {voci.length ? (
            <div ref={nastro} className="stp-nastro" style={{ animationDuration: `${durata}s` }}>
              {riga(false)}
              {riga(true)}
            </div>
          ) : (
            <span className="stp-vuoto">{td("Scegli cosa vedere qui ⚙️", "Scegli cosa vedere qui ⚙️")}</span>
          )}
        </div>
        <button
          className="stp-gear"
          aria-expanded={impostazioni}
          aria-label={td("Personalizza la barra", "Personalizza la barra")}
          onClick={() => setImpostazioni((v) => !v)}
        >
          ⚙️
        </button>
      </div>

      {impostazioni && (
        <div className="stp-pannello">
          <p className="stp-pannello-tit">{td("Cosa vuoi vedere scorrere?", "Cosa vuoi vedere scorrere?")}</p>
          <div className="adm-chips">
            {(["eventi", "segnalazioni", "animali"] as Tipo[]).map((t) => (
              <button key={t} className={"adm-chip" + (pref.tipi[t] ? " is-active" : "")} aria-pressed={pref.tipi[t]} onClick={() => cambiaTipo(t)}>
                {pref.tipi[t] ? "✓ " : ""}{td(ETICHETTE[t], ETICHETTE[t])}
              </button>
            ))}
          </div>
          <p className="stp-pannello-tit">{td("Velocità", "Velocità")}</p>
          <div className="adm-chips">
            {(["lenta", "normale", "veloce"] as Velocita[]).map((v) => (
              <button key={v} className={"adm-chip" + (pref.velocita === v ? " is-active" : "")} aria-pressed={pref.velocita === v} onClick={() => salva({ ...pref, velocita: v })}>
                {(() => { const l = v === "lenta" ? "Lenta" : v === "normale" ? "Normale" : "Veloce"; return td(l, l); })()}
              </button>
            ))}
          </div>
          <div className="servizio-azioni" style={{ marginTop: 10 }}>
            <button className="btn-secondario" onClick={() => setImpostazioni(false)}>{td("Fatto", "Fatto")}</button>
            <button className="btn-secondario" onClick={() => { setImpostazioni(false); salva({ ...pref, attivo: false }); }}>
              {td("Nascondi dalla Home", "Nascondi dalla Home")}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

/** Link in fondo alla Home per rimettere il sottopancia dopo averlo nascosto. */
export function RipristinaSottopancia() {
  const td = useD();
  const [pref, salva] = usePrefSottopancia();
  if (pref.attivo) return null;
  return (
    <p className="home-footer-links">
      <button className="stp-ripristina" onClick={() => { salva({ ...pref, attivo: true }); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
        📰 {td("Mostra la barra «In città» in Home", "Mostra la barra «In città» in Home")}
      </button>
    </p>
  );
}
