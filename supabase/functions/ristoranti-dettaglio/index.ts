// ⚠️ DA NON USARE (novembre 2026): salvare dati Google Places nel proprio database e mostrarli
// su una mappa non Google (qui OpenStreetMap) viola i termini di Google Maps Platform (Service
// Specific Terms §14.2-14.3, clausole «No Scraping» e «No Use With Non-Google Maps»).
// La sezione Bar e ristoranti passa a OpenStreetMap + elenco curato a mano: vedi
// docs/ADATTARE.md, «Bar e ristoranti: perché non Google Places». File tenuto solo come riferimento.
//
// Esempiopoli.city — Ristoranti e Bar: DETTAGLIO on-tap (Edge Function, Deno).
// Il browser chiama questa EF con ?place_id=... quando l'utente apre un locale.
// Ritorna telefono/sito/orari (Places API New, Place Details). Anti-costo a 3 livelli:
//   1) CACHE 7 giorni in public.ristoranti_dettagli → niente chiamata Google se fresca;
//   2) TETTO giornaliero di chiamate Google via RPC ristoranti_bump_usage(cap);
//   3) (lato Google Cloud) quota per-API + budget alert come paracadute.
// Se il tetto è raggiunto e non c'è cache → risponde { ok:true, capped:true } e l'app
// mostra solo il link "Apri su Google Maps".
//
// Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, GOOGLE_PLACES_KEY.
// Endpoint PUBBLICO (dati pubblici, nessun x-mod-secret). Deploy con "Verify JWT" OFF.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const GKEY = Deno.env.get("GOOGLE_PLACES_KEY")!;

const CACHE_GIORNI = 30;         // freschezza cache dettagli (orari/telefono cambiano di rado → meno chiamate)
const TETTO_GIORNO = 40;         // max chiamate Google/giorno (blinda il costo entro pochi €)

// Avviso consumo su Telegram (best-effort): l'admin "vede al volo" quanto si sta spendendo.
async function avvisaTelegram(testo: string) {
  const tok = Deno.env.get("TELEGRAM_BOT_TOKEN");
  const chat = Deno.env.get("TELEGRAM_ADMIN_CHAT_ID");
  if (!tok || !chat) return;
  try {
    await fetch(`https://api.telegram.org/bot${tok}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chat, text: testo }),
    });
  } catch { /* best-effort: un avviso mancato non deve rompere il dettaglio */ }
}

// Campi "ricchi" (tier Enterprise): telefono, sito, orari. Place Details = 1 chiamata.
const FIELD_MASK = [
  "internationalPhoneNumber",
  "nationalPhoneNumber",
  "websiteUri",
  "regularOpeningHours",
  "googleMapsUri",
].join(",");

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "*",
};

interface Dettaglio {
  place_id: string;
  telefono: string | null;
  sito: string | null;
  orari_testo: string[] | null;
  orari_periodi: unknown | null;
  maps_url: string | null;
  fetched_at: string;
}

function payload(d: Dettaglio, capped = false) {
  return {
    ok: true,
    capped,
    dettaglio: {
      telefono: d.telefono,
      sito: d.sito,
      orari_testo: d.orari_testo,
      orari_periodi: d.orari_periodi,
      maps_url: d.maps_url,
    },
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  const placeId = new URL(req.url).searchParams.get("place_id");
  if (!placeId) return Response.json({ ok: false, error: "place_id mancante" }, { status: 400, headers: cors });

  const supa = createClient(SUPABASE_URL, SERVICE_KEY);

  // 1) cache fresca?
  const { data: cache } = await supa
    .from("ristoranti_dettagli")
    .select("*")
    .eq("place_id", placeId)
    .maybeSingle();
  const fresca =
    cache &&
    Date.now() - new Date(cache.fetched_at).getTime() < CACHE_GIORNI * 86400_000;
  if (fresca) {
    return new Response(JSON.stringify(payload(cache as Dettaglio)), {
      headers: { ...cors, "content-type": "application/json" },
    });
  }

  // Solo i locali del nostro elenco: un place_id qualunque non deve poter consumare il tetto
  // giornaliero e spegnere i dettagli per tutti (VERIFICA-SICUREZZA N2).
  if (!cache) {
    const { data: noto } = await supa.from("ristoranti").select("place_id").eq("place_id", placeId).maybeSingle();
    if (!noto) return Response.json({ ok: false, error: "Locale non trovato" }, { status: 404, headers: cors });
  }

  // 2) tetto giornaliero: consentito chiamare Google?
  // La RPC ritorna il conteggio di oggi: positivo se ha incrementato (consentito),
  // negativo (= -conteggio) se il tetto è già stato raggiunto (non incrementa).
  const { data: n, error: bumpErr } = await supa.rpc("ristoranti_bump_usage", { p_cap: TETTO_GIORNO });
  if (bumpErr) return Response.json({ ok: false, error: bumpErr.message }, { status: 500, headers: cors });
  const consentito = typeof n === "number" && n > 0;
  const conteggio = Math.abs(typeof n === "number" ? n : 0);

  // Avviso consumo Telegram: UNA sola volta al giorno, solo quando si tocca il tetto.
  if (consentito && conteggio === TETTO_GIORNO) {
    await avvisaTelegram(`🛑 Ristoranti/Bar: tetto giornaliero raggiunto (${TETTO_GIORNO} chiamate Google). Fino a domani i dettagli arrivano da cache / link Google Maps. Costo bloccato.`);
  }

  if (!consentito) {
    // tetto raggiunto: ridiamo la cache vecchia se c'è, altrimenti "capped".
    if (cache) {
      return new Response(JSON.stringify(payload(cache as Dettaglio, true)), {
        headers: { ...cors, "content-type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ ok: true, capped: true, dettaglio: null }), {
      headers: { ...cors, "content-type": "application/json" },
    });
  }

  // 3) chiamata Google Place Details (New)
  let g: any;
  try {
    const res = await fetch(
      `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?languageCode=it&regionCode=IT`,
      { headers: { "X-Goog-Api-Key": GKEY, "X-Goog-FieldMask": FIELD_MASK } },
    );
    if (!res.ok) throw new Error(`Places ${res.status}: ${await res.text()}`);
    g = await res.json();
  } catch (e) {
    // fallback: cache vecchia se c'è, così un errore Google non lascia l'utente a mani vuote
    if (cache) {
      return new Response(JSON.stringify(payload(cache as Dettaglio, true)), {
        headers: { ...cors, "content-type": "application/json" },
      });
    }
    return Response.json({ ok: false, error: String(e) }, { status: 502, headers: cors });
  }

  const row: Dettaglio = {
    place_id: placeId,
    telefono: g.nationalPhoneNumber ?? g.internationalPhoneNumber ?? null,
    sito: g.websiteUri ?? null,
    orari_testo: g.regularOpeningHours?.weekdayDescriptions ?? null,
    orari_periodi: g.regularOpeningHours?.periods ?? null,
    maps_url: g.googleMapsUri ?? null,
    fetched_at: new Date().toISOString(),
  };
  await supa.from("ristoranti_dettagli").upsert(row, { onConflict: "place_id" });

  return new Response(JSON.stringify(payload(row)), {
    headers: { ...cors, "content-type": "application/json" },
  });
});
