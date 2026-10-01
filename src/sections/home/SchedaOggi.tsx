import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useD } from "@/shared/i18n/lingua";
import { Icona } from "@/app/icone";
import { supabase } from "@/shared/supabase/client";
import { getRaccolte, getTipiRifiuto } from "@/sections/rifiuti/data";
import { addDays, localISO } from "@/sections/rifiuti/dates";
import { useCasa } from "@/sections/rifiuti/useCasa";
import type { TipoRifiuto } from "@/sections/rifiuti/types";
import { getFarmacieGiorni } from "@/sections/farmacie/data";
import { getAria, ariaQualita, type Aria } from "@/sections/mappa/layers";
import { datoVecchio, oraRoma } from "@/sections/traffico-citta/data";

/**
 * «Oggi a Esempiopoli»: le quattro cose che servono adesso, ognuna con il DATO, non solo il link
 * (proposta G1). Ogni riga dice anche quanto è fresco il dato quando conta (G4): il traffico
 * mostra l'ora dell'ultimo controllo e, se è vecchio, lo dichiara invece di rassicurare.
 */

interface Riga {
  chiave: string;
  to: string;
  icona: string;
  etichetta: string;
  valore: string;
  allerta?: boolean;
  ok?: boolean;
}

/** Prossimo ritiro: domani, o il primo giorno utile entro una settimana. */
function useRifiuti(): Riga | null {
  const { casa, utenza } = useCasa();
  const [riga, setRiga] = useState<Riga | null>(null);

  useEffect(() => {
    let vivo = true;
    if (!casa) {
      setRiga({ chiave: "rifiuti", to: "/rifiuti", icona: "rifiuti", etichetta: "Rifiuti", valore: "Imposta la tua via" });
      return;
    }
    const oggi = new Date();
    Promise.all([
      getTipiRifiuto(),
      getRaccolte(casa.zona, utenza, localISO(oggi), localISO(addDays(oggi, 7))),
    ]).then(([tipi, racc]: [Record<string, TipoRifiuto>, Map<string, string[]>]) => {
      if (!vivo) return;
      for (let i = 1; i <= 7; i++) {
        const g = addDays(oggi, i);
        const codici = racc.get(localISO(g)) ?? [];
        if (!codici.length) continue;
        const nomi = codici.map((c) => tipi[c]?.nome ?? c);
        const quando = i === 1 ? "domani" : new Intl.DateTimeFormat("it-IT", { weekday: "long", timeZone: "Europe/Rome" }).format(g);
        setRiga({
          chiave: "rifiuti", to: "/rifiuti", icona: "rifiuti",
          etichetta: `Rifiuti · ${quando}`, valore: nomi.join(", "),
        });
        return;
      }
      setRiga({ chiave: "rifiuti", to: "/rifiuti", icona: "rifiuti", etichetta: "Rifiuti", valore: "Nessun ritiro nei prossimi giorni" });
    }).catch(() => { /* la riga semplicemente non compare */ });
    return () => { vivo = false; };
  }, [casa, utenza]);

  return riga;
}

function useFarmacia(): Riga | null {
  const [riga, setRiga] = useState<Riga | null>(null);
  useEffect(() => {
    let vivo = true;
    getFarmacieGiorni().then((giorni) => {
      if (!vivo) return;
      const oggi = giorni.find((g) => g.chiave === "oggi");
      const prima = oggi?.items[0];
      if (!prima) return;
      const altre = (oggi?.items.length ?? 0) - 1;
      setRiga({
        chiave: "farmacia", to: "/farmacie", icona: "farmacia", etichetta: "Farmacia di turno",
        valore: altre > 0 ? `${prima.nome} e altre ${altre}` : prima.nome,
      });
    }).catch(() => {});
    return () => { vivo = false; };
  }, []);
  return riga;
}

function useAria(): Riga | null {
  const [aria, setAria] = useState<Aria | null>(null);
  useEffect(() => {
    let vivo = true;
    getAria().then((a) => { if (vivo) setAria(a); }).catch(() => {});
    return () => { vivo = false; };
  }, []);
  if (!aria) return null;
  const q = ariaQualita(aria.pm10);
  return {
    chiave: "aria", to: "/mappa", icona: "aria", etichetta: "Aria",
    valore: `${q.testo} · PM10 ${aria.pm10} µg/m³`,
  };
}

function useTraffico(): Riga | null {
  const [stato, setStato] = useState<{ conta: Record<string, number>; aggiornato: string | null } | null>(null);
  useEffect(() => {
    if (!supabase) return;
    const client = supabase;
    let vivo = true;
    const carica = () => {
      Promise.all([
        client.from("traffico_citta").select("tipo").eq("attivo", true),
        client.from("impostazioni").select("valore").eq("chiave", "traffico_citta_agg").maybeSingle(),
      ]).then(([ev, agg]) => {
        if (!vivo || ev.error) return;
        const conta: Record<string, number> = {};
        for (const r of (ev.data ?? []) as { tipo: string }[]) conta[r.tipo] = (conta[r.tipo] ?? 0) + 1;
        setStato({ conta, aggiornato: ((agg.data?.valore ?? null) as { okAt?: string } | null)?.okAt ?? null });
      });
    };
    carica();
    const t = setInterval(carica, 3 * 60_000); // la Home può restare aperta a lungo
    return () => { vivo = false; clearInterval(t); };
  }, []);

  if (!stato) return null;
  const vecchio = datoVecchio(stato.aggiornato);
  const c = stato.conta;
  const pezzi = [
    c.incidente ? `${c.incidente} ${c.incidente > 1 ? "incidenti" : "incidente"}` : null,
    c.chiusura ? `${c.chiusura} ${c.chiusura > 1 ? "chiusure" : "chiusura"}` : null,
    c.pericolo ? `${c.pericolo} ${c.pericolo > 1 ? "pericoli" : "pericolo"}` : null,
    c.lavori ? (c.lavori > 1 ? `${c.lavori} cantieri` : "1 cantiere") : null,
  ].filter(Boolean) as string[];

  const base = { chiave: "traffico", to: "/traffico-citta", icona: "traffico", etichetta: "Traffico in città" };
  if (vecchio) {
    return { ...base, valore: stato.aggiornato ? `Dati fermi alle ${oraRoma(stato.aggiornato)}` : "Dati non disponibili", allerta: true };
  }
  const ora = stato.aggiornato ? ` · ${oraRoma(stato.aggiornato)}` : "";
  return pezzi.length
    ? { ...base, valore: `${pezzi.join(" · ")}${ora}`, allerta: Boolean(c.incidente) }
    : { ...base, valore: `Nessun evento${ora}`, ok: true };
}

export function SchedaOggi() {
  const td = useD();
  const righe = [useRifiuti(), useFarmacia(), useAria(), useTraffico()].filter(Boolean) as Riga[];
  if (!righe.length) return null;

  return (
    <section className="oggi" aria-label={td("Oggi a Esempiopoli", "Oggi a Esempiopoli")}>
      <h2 className="oggi-testa">{td("Oggi a Esempiopoli", "Oggi a Esempiopoli")}</h2>
      {righe.map((r) => (
        <Link key={r.chiave} to={r.to} className="oggi-riga" viewTransition>
          <span className="oggi-ic" aria-hidden><Icona nome={r.icona} size={19} /></span>
          <span className="oggi-tx">
            <span className="oggi-et">{td(r.etichetta, r.etichetta)}</span>
            <span className={"oggi-va" + (r.allerta ? " is-allerta" : "")}>
              {r.ok && <span className="oggi-punto" aria-hidden />}
              {td(r.valore, r.valore)}
            </span>
          </span>
          <span className="oggi-fr" aria-hidden><Icona nome="freccia" size={18} /></span>
        </Link>
      ))}
    </section>
  );
}
