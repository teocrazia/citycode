import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/shared/supabase/client";
import { datoVecchio, oraRoma } from "@/sections/traffico-citta/data";

/**
 * Card in Home per «Traffico in città», con il riepilogo di cosa c'è in corso adesso.
 * Dice «nessun evento» solo se l'ultimo controllo è recente: con un dato vecchio (TomTom che
 * rifiuta, app offline) lo dichiara, invece di rassicurare.
 */
export function TrafficoCittaHome() {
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
        const aggiornato = ((agg.data?.valore ?? null) as { okAt?: string } | null)?.okAt ?? null;
        setStato({ conta, aggiornato });
      });
    };
    carica();
    const t = setInterval(carica, 3 * 60_000); // la Home può restare aperta a lungo
    return () => { vivo = false; clearInterval(t); };
  }, []);

  const conta = stato?.conta;
  const vecchio = stato ? datoVecchio(stato.aggiornato) : false;
  const pezzi = conta
    ? [
        conta.incidente ? `💥 ${conta.incidente} ${conta.incidente > 1 ? "incidenti" : "incidente"}` : null,
        conta.chiusura ? `⛔ ${conta.chiusura} ${conta.chiusura > 1 ? "chiusure" : "chiusura"}` : null,
        conta.pericolo ? `⚠️ ${conta.pericolo} ${conta.pericolo > 1 ? "pericoli" : "pericolo"}` : null,
        conta.lavori ? `🚧 ${conta.lavori} lavori` : null,
      ].filter(Boolean)
    : [];

  let riga: string;
  if (!stato) riga = "Incidenti, chiusure e lavori sulla mappa";
  else if (vecchio) {
    riga = stato.aggiornato
      ? `⚠️ Dati non aggiornati: ultimo controllo alle ${oraRoma(stato.aggiornato)}`
      : "⚠️ Dati al momento non disponibili";
  } else if (pezzi.length) riga = `${pezzi.join(" · ")} · controllato alle ${oraRoma(stato.aggiornato!)}`;
  else riga = `✅ Nessun evento segnalato · controllato alle ${oraRoma(stato.aggiornato!)}`;

  return (
    <Link to="/traffico-citta" className={"webcam-card webcam-btn tch-card" + (conta?.incidente && !vecchio ? " is-allerta" : "")} viewTransition>
      <span className="webcam-ic" aria-hidden>🚦</span>
      <span className="webcam-txt">
        <strong>Traffico in città</strong>
        <span className="webcam-cta">{riga} ▶</span>
      </span>
    </Link>
  );
}
