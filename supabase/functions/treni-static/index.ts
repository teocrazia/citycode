// ⚠️ TIER 3 (ecosistema E015 / Lombardia) — replicabile solo nei comuni lombardi previa richiesta
// al TMB E015; fuori Lombardia va sostituita o rimossa. Vedi docs/ADATTARE.md
//
// Esempiopoli.city — GTFS Static di Trenord (via API E015): ritaglia le corse della propria linea
// alle STAZIONI CHIAVE (la stazione cittadina e poche altre), così l'utente può scegliere da quale
// stazione partire.
//
// Lo ZIP completo è ~1,6 MB e copre tutta la rete Trenord. Qui teniamo SOLO le corse che fermano ad
// almeno una stazione chiave, e per ciascuna gli orari a quelle stazioni.
//
// ⚠️ La policy Trenord vieta la storicizzazione: si sovrascrive sempre e si potano le date passate.
// L'orario cambia di rado → basta un giro al giorno (cron notturno).
//
// Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, MOD_SECRET, TRENORD_CLIENT_ID/KID/PRIVATE_KEY.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { unzipSync } from "npm:fflate@0.8.2";
import { fetchTrenord, trenordConfigured, GTFS_STATIC, STAZIONI_CHIAVE, STOP_CITTA } from "../_shared/trenord.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SECRET = Deno.env.get("MOD_SECRET")!;

const GIORNI_AVANTI = 7;
const CHIAVE = new Set(STAZIONI_CHIAVE.map((s) => s.id));

/** Parser CSV minimale: il GTFS di Trenord non usa virgolette né virgole nei campi. */
function csv(testo: string): Record<string, string>[] {
  const righe = testo.split("\n");
  const intest = righe[0].replace(/^﻿/, "").trim().split(",");
  const out: Record<string, string>[] = [];
  for (let i = 1; i < righe.length; i++) {
    const r = righe[i].trim();
    if (!r) continue;
    const v = r.split(",");
    const o: Record<string, string> = {};
    for (let j = 0; j < intest.length; j++) o[intest[j]] = v[j] ?? "";
    out.push(o);
  }
  return out;
}

function oggiRoma(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
}

Deno.serve(async (req) => {
  if (req.headers.get("x-mod-secret") !== SECRET) return new Response("forbidden", { status: 403 });
  if (!trenordConfigured()) {
    return Response.json({ ok: false, error: "Secret TRENORD_* mancanti." }, { status: 500 });
  }

  try {
    const r = await fetchTrenord(GTFS_STATIC);
    if (!r.ok) throw new Error(`GTFS static: HTTP ${r.status}`);
    const zip = unzipSync(new Uint8Array(await r.arrayBuffer()));
    const testo = (n: string) => new TextDecoder().decode(zip[n]);

    // Utility di lookup: ?cerca=<termine> trova lo stop_id di una stazione (sola lettura dallo ZIP
    // GTFS, nessuna scrittura sul DB) — comodo per aggiungere nuove stazioni a STAZIONI_CHIAVE.
    const cerca = new URL(req.url).searchParams.get("cerca");
    if (cerca) {
      const match = csv(testo("stops.txt"))
        .filter((s) => s.stop_name?.toLowerCase().includes(cerca.toLowerCase()))
        .map((s) => ({ stop_id: s.stop_id, stop_name: s.stop_name }));
      return Response.json({ ok: true, match });
    }

    const nomeFermata = new Map(csv(testo("stops.txt")).map((s) => [s.stop_id, s.stop_name]));
    const infoTrip = new Map(csv(testo("trips.txt")).map((t) => [t.trip_id, t]));
    const linea = new Map(csv(testo("routes.txt")).map((x) => [x.route_id, x.route_short_name]));

    const perTrip = new Map<string, Record<string, string>[]>();
    for (const st of csv(testo("stop_times.txt"))) {
      const a = perTrip.get(st.trip_id);
      if (a) a.push(st);
      else perTrip.set(st.trip_id, [st]);
    }

    const corse: Record<string, unknown>[] = [];
    const fermate: Record<string, unknown>[] = [];
    const serviceIds = new Set<string>();

    for (const [tripId, fs] of perTrip) {
      // Teniamo SOLO le corse del corridoio cittadino (quelle che fermano alla stazione della TUA
      // città): le stazioni del capoluogo sono servite da molte altre linee — senza questo filtro
      // entrerebbero migliaia di corse estranee. Per queste corse mostriamo le fermate a TUTTE le
      // stazioni chiave (così dal capoluogo vedi i treni che tornano verso la tua città).
      if (!fs.some((f) => f.stop_id === STOP_CITTA)) continue;
      const chiaveQui = fs.filter((f) => CHIAVE.has(f.stop_id));
      if (!chiaveQui.length) continue;

      const t = infoTrip.get(tripId);
      if (!t) continue;
      const ord = fs.slice().sort((a, b) => Number(a.stop_sequence) - Number(b.stop_sequence));
      const ultima = ord[ord.length - 1];
      const destinazione = nomeFermata.get(ultima.stop_id) ?? ultima.stop_id;
      serviceIds.add(t.service_id);

      corse.push({
        trip_id: tripId,
        numero: t.trip_short_name,
        linea: linea.get(t.route_id) ?? t.route_id,
        origine: nomeFermata.get(ord[0].stop_id) ?? ord[0].stop_id,
        destinazione,
        verso_milano: destinazione.toLowerCase().includes("milano"),
        service_id: t.service_id,
        // Orario di arrivo al vero capolinea (spesso fuori dalle stazioni chiave):
        // serve per capire quando la corsa è DAVVERO finita, non solo passata da una stazione chiave.
        arrivo_capolinea: ultima.arrival_time || ultima.departure_time || null,
      });

      for (const f of chiaveQui) {
        fermate.push({
          trip_id: tripId,
          stop_id: f.stop_id,
          stop_name: nomeFermata.get(f.stop_id) ?? f.stop_id,
          partenza: f.departure_time || null,
          arrivo: f.arrival_time || null,
          stop_sequence: Number(f.stop_sequence),
          ultima_fermata: f.stop_id === ultima.stop_id,
        });
      }
    }
    if (!corse.length) throw new Error("Nessuna corsa trovata per le stazioni chiave");

    // Calendario: solo i service_id che ci interessano, da oggi in avanti (niente storico).
    const oggi = oggiRoma();
    const limite = new Date(Date.now() + GIORNI_AVANTI * 86400000).toISOString().slice(0, 10);
    const date: { service_id: string; data: string }[] = [];
    for (const c of csv(testo("calendar_dates.txt"))) {
      if (c.exception_type !== "1" || !serviceIds.has(c.service_id)) continue;
      const d = `${c.date.slice(0, 4)}-${c.date.slice(4, 6)}-${c.date.slice(6, 8)}`;
      if (d >= oggi && d <= limite) date.push({ service_id: c.service_id, data: d });
    }

    const supa = createClient(SUPABASE_URL, SERVICE_KEY);
    // Sovrascrittura completa: è una cache, non un archivio.
    await supa.from("treni_fermate").delete().neq("trip_id", "");
    await supa.from("treni_corse").delete().neq("trip_id", "");
    await supa.from("treni_date").delete().neq("service_id", "");

    const insBatch = async (tab: string, righe: unknown[]) => {
      for (let i = 0; i < righe.length; i += 1000) {
        const { error } = await supa.from(tab).insert(righe.slice(i, i + 1000));
        if (error) throw error;
      }
    };
    await insBatch("treni_corse", corse);
    await insBatch("treni_fermate", fermate);
    await insBatch("treni_date", date);

    await supa.from("treni_meta").update({
      static_ts: new Date().toISOString(), aggiornato_at: new Date().toISOString(),
    }).eq("id", 1);

    return Response.json({ ok: true, corse: corse.length, fermate: fermate.length, date: date.length });
  } catch (e) {
    const err = e instanceof Error ? e.message : JSON.stringify(e);
    return Response.json({ ok: false, error: err }, { status: 502 });
  }
});
