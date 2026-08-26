// ⚠️ TIER 2 (fonte dati locale) — i testi del post citano la città e l'app: adatta nome
// città e nome app ai tuoi. Vedi docs/ADATTARE.md
//
// Rassegna Eventi su Facebook (Edge Function, Deno), via webhook Make.
//
// Due cron:
//   - LUNEDÌ ~14:00  → ?tipo=settimana : eventi da oggi alla domenica (la settimana)
//   - VENERDÌ ~14:00 → ?tipo=weekend   : eventi di ven/sab/dom (il weekend)
// Crea UN post FB con gli eventi del periodo, raggruppati per giorno.
//
// Secrets: MOD_SECRET (protezione), MAKE_WEBHOOK_URL (lo stesso del post FB).
// Protezione: header x-mod-secret: <MOD_SECRET>. In deploy: "Verify JWT" OFF.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SECRET = Deno.env.get("MOD_SECRET")!;
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const MAKE_WEBHOOK_URL = Deno.env.get("MAKE_WEBHOOK_URL");
const TZ = "Europe/Rome";

/** Data Rome (YYYY-MM-DD) a `offset` giorni da oggi. */
function romeDate(offset: number): string {
  const d = new Date(Date.now() + offset * 86400000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}
/** 1=lun .. 7=dom per una data YYYY-MM-DD. */
function dow(iso: string): number {
  const g = new Date(`${iso}T12:00:00Z`).getUTCDay(); // 0=dom
  return g === 0 ? 7 : g;
}
function etichettaGiorno(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("it-IT", {
    weekday: "long", day: "numeric", month: "long", timeZone: "UTC",
  });
}
function ora(inizioIso: string): string {
  const t = new Date(inizioIso).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
  return t === "00:00" ? "" : ` ore ${t}`;
}

/** Date target (YYYY-MM-DD) del periodo richiesto. */
function dateTarget(tipo: string): string[] {
  const out: string[] = [];
  for (let o = 0; o <= 8; o++) {
    const iso = romeDate(o);
    const d = dow(iso);
    if (tipo === "weekend") {
      if (d >= 5) out.push(iso); // ven/sab/dom
    } else {
      out.push(iso); // settimana: da oggi...
    }
    if (d === 7) break; // ...fino alla prima domenica inclusa
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.headers.get("x-mod-secret") !== SECRET) return new Response("forbidden", { status: 401 });
  const tipo = new URL(req.url).searchParams.get("tipo") === "weekend" ? "weekend" : "settimana";
  if (!MAKE_WEBHOOK_URL) return Response.json({ posted: false, motivo: "MAKE_WEBHOOK_URL mancante" });

  const giorni = dateTarget(tipo);
  if (!giorni.length) return Response.json({ posted: false, motivo: "nessun giorno target" });
  const start = `${giorni[0]}T00:00:00+02:00`;
  const end = `${giorni[giorni.length - 1]}T23:59:59+02:00`;

  const supabase = createClient(SUPABASE_URL, SERVICE_KEY);
  const { data, error } = await supabase
    .from("eventi")
    .select("titolo,luogo,inizio,image_url")
    .eq("stato", "pubblicato")
    .gte("inizio", start)
    .lte("inizio", end)
    .order("inizio", { ascending: true })
    .limit(40);
  if (error) return Response.json({ posted: false, motivo: "errore query" }, { status: 500 });

  const items = (data ?? []).filter((e) => e.inizio);
  if (!items.length) return Response.json({ posted: false, motivo: "nessun evento nel periodo" });

  // raggruppa per giorno
  const perGiorno = new Map<string, typeof items>();
  for (const e of items) {
    const iso = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" })
      .format(new Date(e.inizio as string));
    if (!giorni.includes(iso)) continue;
    const arr = perGiorno.get(iso) ?? [];
    arr.push(e);
    perGiorno.set(iso, arr);
  }

  const titolo = tipo === "weekend" ? "🎉 Eventi del weekend a Esempiopoli" : "📅 Eventi della settimana a Esempiopoli";
  const blocchi: string[] = [];
  for (const iso of giorni) {
    const ev = perGiorno.get(iso);
    if (!ev?.length) continue;
    const righe = ev.map((e) => `• ${e.titolo}${ora(e.inizio as string)}${e.luogo ? ` — ${e.luogo}` : ""}`);
    blocchi.push(`📌 ${etichettaGiorno(iso)}\n${righe.join("\n")}`);
  }
  if (!blocchi.length) return Response.json({ posted: false, motivo: "nessun evento nel periodo" });

  const message = `${titolo}\n\n${blocchi.join("\n\n")}\n\nTutti gli eventi sull'app Esempiopoli City\n\n🤖 Segnalazione automatizzata fatta con Esempiopoli City App`;
  const foto = items.find((e) => e.image_url)?.image_url ?? null;

  try {
    const res = await fetch(MAKE_WEBHOOK_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message, photoUrl: foto, hasPhoto: !!foto }),
    });
    if (!res.ok) console.error("Make", res.status, await res.text());
  } catch (e) {
    console.error("Make errore", e);
  }
  return Response.json({ posted: true, tipo, eventi: items.length, conFoto: !!foto });
});
