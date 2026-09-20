import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/shared/supabase/client";
import { useD } from "@/shared/i18n/lingua";
import { datoVecchio, oraRoma } from "@/sections/traffico-citta/data";

/**
 * Barra d'allerta della Home: compare SOLO quando in città c'è un incidente in corso (tabella
 * `traffico_citta`, migration 0079) e scorre come il sottopancia, sopra la barra «In città».
 * Non si personalizza e non si nasconde: è un avviso, sparisce da sola quando TomTom dà
 * l'incidente per concluso. Tocco = pausa, tocco su una voce = Traffico in città.
 */

interface Incidente {
  id: string;
  descrizione: string | null;
  luogo: string | null;
  preciso: boolean | null;
  da: string | null;
  a: string | null;
  inizio: string | null;
  visto_dal: string;
}

const PX_AL_SECONDO = 55;
const ora = (iso: string) =>
  new Date(iso).toLocaleTimeString("it-IT", { timeZone: "Europe/Rome", hour: "2-digit", minute: "2-digit" });

function testo(i: Incidente): string {
  const pezzi = [`💥 ${i.descrizione && i.descrizione !== "Incidente" ? i.descrizione : "Incidente"}`];
  if (i.luogo) pezzi.push(`${i.preciso ? "" : "vicino a "}${i.luogo.replace(/, Esempiopoli$/, "")}`);
  if (i.da && i.a) pezzi.push(`tra ${i.da} e ${i.a}`);
  else if (i.da && !i.luogo) pezzi.push(`altezza ${i.da}`);
  pezzi.push(`dalle ${ora(i.inizio ?? i.visto_dal)}`);
  return pezzi.join(" · ");
}

export function BarraIncidenti() {
  const td = useD();
  const [incidenti, setIncidenti] = useState<Incidente[]>([]);
  const [aggiornato, setAggiornato] = useState<string | null>(null);
  const [pausa, setPausa] = useState(false);
  const nastro = useRef<HTMLDivElement>(null);
  const [larghezza, setLarghezza] = useState(0);

  useEffect(() => {
    if (!supabase) return;
    const client = supabase;
    let vivo = true;
    const carica = () => {
      Promise.all([
        client.from("traffico_citta")
          .select("id,descrizione,luogo,preciso,da,a,inizio,visto_dal")
          .eq("attivo", true).eq("tipo", "incidente")
          .order("visto_dal", { ascending: false }).limit(5),
        client.from("impostazioni").select("valore").eq("chiave", "traffico_citta_agg").maybeSingle(),
      ]).then(([ev, agg]) => {
        if (!vivo || ev.error) return;
        setIncidenti((ev.data ?? []) as Incidente[]);
        setAggiornato(((agg.data?.valore ?? null) as { okAt?: string } | null)?.okAt ?? null);
      });
    };
    carica();
    const t = setInterval(carica, 3 * 60_000); // la Home resta aperta: l'avviso deve comparire e sparire
    return () => { vivo = false; clearInterval(t); };
  }, []);

  useLayoutEffect(() => {
    setLarghezza(nastro.current ? nastro.current.scrollWidth / 2 : 0);
  }, [incidenti]);

  if (!incidenti.length) return null;

  // Con un controllo vecchio l'incidente potrebbe essere già finito: si dice da quando non si verifica.
  const avvisoVecchio = datoVecchio(aggiornato)
    ? (aggiornato ? ` · ⚠️ ultimo controllo alle ${oraRoma(aggiornato)}` : " · ⚠️ dato non verificato")
    : "";
  // Un solo incidente breve non riempie la riga: si ripete, così lo scorrimento resta continuo.
  const giri = Math.max(1, Math.ceil(3 / incidenti.length));
  const voci = Array.from({ length: giri }, () => incidenti).flat();
  const durata = Math.max(8, Math.round((larghezza || 900) / PX_AL_SECONDO));

  const riga = (copia: boolean) => (
    <ul className="stp-riga" aria-hidden={copia || undefined}>
      {voci.map((i, n) => (
        <li key={`${i.id}-${n}`}>
          <Link to="/traffico-citta" tabIndex={copia || n >= incidenti.length ? -1 : undefined} viewTransition>
            {testo(i)}{avvisoVecchio}
          </Link>
        </li>
      ))}
    </ul>
  );

  return (
    <section className="stp stp-allerta" aria-label={td("Incidenti in città", "Incidenti in città")} role="status">
      <div className="stp-barra">
        <span className="stp-bollo">⚠️ {incidenti.length > 1 ? td("INCIDENTI", "INCIDENTI") : td("INCIDENTE", "INCIDENTE")}</span>
        <div className={"stp-finestra" + (pausa ? " is-pausa" : "")} onPointerDown={() => setPausa((p) => !p)}>
          <div ref={nastro} className="stp-nastro" style={{ animationDuration: `${durata}s` }}>
            {riga(false)}
            {riga(true)}
          </div>
        </div>
        <Link to="/traffico-citta" className="stp-gear" aria-label={td("Apri Traffico in città", "Apri Traffico in città")}>🗺️</Link>
      </div>
    </section>
  );
}
