// ⚠️ TIER 3 (ecosistema E015 / Lombardia) — replicabile solo nei comuni lombardi previa richiesta
// al TMB E015; fuori Lombardia va sostituita o rimossa. Vedi docs/ADATTARE.md
//
// Esempiopoli.city — Allerte di Protezione Civile: ingestion dall'API ufficiale E015 (Regione Lombardia).
//
// Scrive `allerte` (una riga per rischio, sintesi oggi/domani) e `allerte_livelli` (legenda ufficiale).
// I nomi dei rischi e la legenda NON sono hardcoded: arrivano dall'API, perché le linee guida impongono
// di mostrare la nomenclatura «così come trasmessa dalla API».
//
// CADENZA OBBLIGATORIA (Appendice A del manuale): almeno una chiamata ogni 15 minuti nella fascia
// 13:30–15:00 (quando Regione emette le previsioni) e almeno una all'ora nel resto delle 24h.
// Il cron gira ogni 15 minuti e questa funzione decide se chiamare davvero: così la regola vale
// tutto l'anno senza doversi preoccupare dell'ora legale.
//
// Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, MOD_SECRET, E015_ALLERTE_CK, E015_ALLERTE_CS.
// Deploy con "Verify JWT" OFF.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  chiamaAllerte,
  allertamentoCitta,
  allerteConfigured,
  type RispostaAllertamento,
  type VoceAllertamento,
} from "../_shared/e015-oauth.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SECRET = Deno.env.get("MOD_SECRET")!;

interface Rischio {
  codiceRischio: number;
  label: string;
  codiceZonaRischio: number;
  ordinamento: number;
}
interface Livello {
  codiceLivello: number;
  denominazioneLivello: string;
  colore: string;
}
interface ZonaAttr {
  CD_ZONA: string | number;
  DS_ZONA: string;
  DN_ZONA: string;
}

/** Giorno "yyyy-mm-dd" nel fuso di Roma. */
function giornoRoma(ms = Date.now()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date(ms));
}

/** "dd/mm/yyyy hh:mm" (formato API) → "yyyy-mm-dd". */
function giornoDaApi(s: string): string {
  const [d, m, y] = s.split(" ")[0].split("/");
  return `${y}-${m}-${d}`;
}

/**
 * Livello da mostrare per un giorno: il MASSIMO previsto nella finestra (come impongono le linee
 * guida quando si sintetizza la previsione delle 36h). `-1` = nessuna previsione: conta solo se non
 * c'è nemmeno un'ora con previsione reale, altrimenti verrebbe sempre schiacciato da 0 (verde).
 */
function livelloGiorno(voci: VoceAllertamento[], giorno: string): number {
  const liv = voci
    .filter((v) => giornoDaApi(v.dataPrevisione) === giorno)
    .map((v) => Number(v.codiceLivello));
  const reali = liv.filter((l) => l >= 0);
  return reali.length ? Math.max(...reali) : -1;
}

/** Ora locale di Roma, in minuti dalla mezzanotte. */
function minutiRoma(): number {
  const t = new Intl.DateTimeFormat("it-IT", {
    timeZone: "Europe/Rome", hour: "2-digit", minute: "2-digit", hour12: false,
  }).format(new Date());
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

Deno.serve(async (req) => {
  if (req.headers.get("x-mod-secret") !== SECRET) return new Response("forbidden", { status: 403 });
  if (!allerteConfigured()) {
    return Response.json({ ok: false, error: "Credenziali E015 mancanti." }, { status: 500 });
  }

  const supa = createClient(SUPABASE_URL, SERVICE_KEY);

  // Fuori dalla fascia di emissione basta una chiamata all'ora (il cron gira ogni 15 min).
  // Eccezione: se la tabella è ancora vuota (primo avvio) si popola subito, senza aspettare l'ora piena.
  const forza = new URL(req.url).searchParams.has("force");
  const min = minutiRoma();
  const inFascia = min >= 13 * 60 + 30 && min <= 15 * 60;
  const { count } = await supa.from("allerte").select("codice_rischio", { count: "exact", head: true });
  if (!forza && count && !inFascia && min % 60 >= 15) {
    return Response.json({ ok: true, saltato: "fuori fascia, non è l'ora piena" });
  }

  try {
    // 1) Rischi e legenda, presi dall'API (nomenclatura e colori ufficiali).
    const { rischiZoneRischio: rischi } = await chiamaAllerte<{ rischiZoneRischio: Rischio[] }>(
      "allRischiZoneRischio",
    );
    const { livelliAllertamento: livelli } = await chiamaAllerte<{ livelliAllertamento: Livello[] }>(
      "allLivelliAllertamento",
    );

    await supa.from("allerte_livelli").upsert(
      livelli.map((l, i) => ({
        codice: l.codiceLivello,
        denominazione: l.denominazioneLivello,
        colore: l.colore,
        ordinamento: i,
      })),
      { onConflict: "codice" },
    );

    // 2) Anagrafica zone omogenee: serve la sigla (IM-12, NV-15, IB-14) da mostrare accanto al rischio.
    const zone = new Map<string, { sigla: string; nome: string }>();
    for (const czr of [...new Set(rischi.map((r) => r.codiceZonaRischio))]) {
      const z = await chiamaAllerte<{ features?: { attributes: ZonaAttr }[] }>("zoneOmogenee", {
        codiceZonaRischio: String(czr), formato: "json", returnGeometry: "false",
      });
      for (const f of z.features ?? []) {
        const a = f.attributes;
        zone.set(String(a.CD_ZONA), { sigla: a.DS_ZONA, nome: a.DN_ZONA });
      }
    }

    // 3) Livelli per il comune configurato, rischio per rischio.
    const oggi = giornoRoma();
    const domani = giornoRoma(Date.now() + 24 * 3600 * 1000);
    const righe = [];
    const senzaDati: string[] = [];

    for (const r of rischi) {
      let d: RispostaAllertamento;
      try {
        d = await allertamentoCitta(r.codiceRischio);
      } catch (e) {
        senzaDati.push(`${r.label}: ${String(e)}`);
        continue;
      }
      const voci = d.allertamento ?? [];
      // Rischi che non interessano il territorio (es. valanghe in pianura) non tornano voci: si omettono.
      if (!voci.length) { senzaDati.push(r.label); continue; }

      const cdZona = voci[0].codiceZonaOmogenea;
      const z = zone.get(String(cdZona));
      righe.push({
        codice_rischio: r.codiceRischio,
        ordinamento: r.ordinamento,
        label: r.label,
        zona_codice: String(cdZona),
        zona_sigla: z?.sigla ?? String(cdZona),
        zona_nome: z?.nome ?? "",
        giorno_oggi: oggi,
        livello_oggi: livelloGiorno(voci, oggi),
        giorno_domani: domani,
        livello_domani: livelloGiorno(voci, domani),
        data_emissione: d.dataEmissionePrevisione,
        data_emissione_allerta: d.dataEmissioneAllerta,
        link_avviso: d.linkDownloadAvviso,
        link_allertalom: d.linkAllertaLOM,
        aggiornato_at: new Date().toISOString(),
      });
    }

    if (!righe.length) {
      return Response.json({ ok: false, error: "Nessun rischio con dati", senzaDati }, { status: 502 });
    }

    const { error } = await supa.from("allerte").upsert(righe, { onConflict: "codice_rischio" });
    if (error) throw error;

    // Un rischio che smette di riguardare il comune non deve restare appeso in tabella.
    await supa.from("allerte").delete().not(
      "codice_rischio", "in", `(${righe.map((r) => r.codice_rischio).join(",")})`,
    );

    return Response.json({
      ok: true,
      rischi: righe.length,
      senzaDati,
      emissione: righe[0].data_emissione,
      livelli: righe.map((r) => `${r.label} (${r.zona_sigla}): oggi=${r.livello_oggi} domani=${r.livello_domani}`),
    });
  } catch (e) {
    return Response.json({ ok: false, error: String(e) }, { status: 502 });
  }
});
