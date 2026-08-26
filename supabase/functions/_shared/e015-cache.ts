// Componente di caching E015 (Linee Guida §3.2.1) — helper condiviso.
//
// Le Linee Guida vietano che ogni azione dell'utente finale si traduca in una chiamata alle API
// E015. Ogni servizio E015 esposto all'app deve quindi passare da qui: il cron aggiorna, l'app
// legge. Il numero di invocazioni verso il Service Provider dipende dalla cadenza del cron, non
// da quanti cittadini usano l'app.
//
// Uso tipico in una Edge Function:
//
//   const modo = modoChiamata(req);
//   if (modo === "cron") {
//     const dati = await interrogaE015();
//     await salvaCache(supa, "infoaria", dati);
//     return Response.json({ ok: true, aggiornato: true });
//   }
//   return await rispondiDaCache(supa, "infoaria", cors);

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

type Supa = ReturnType<typeof createClient>;

/** Chi sta chiamando: il cron (con il secret) o l'app (senza). */
export function modoChiamata(req: Request): "cron" | "app" {
  return req.headers.get("x-mod-secret") === Deno.env.get("MOD_SECRET") ? "cron" : "app";
}

export async function salvaCache(supa: Supa, servizio: string, dati: unknown): Promise<void> {
  const { error } = await supa.from("e015_cache")
    .upsert({ servizio, dati, aggiornato_at: new Date().toISOString() }, { onConflict: "servizio" });
  if (error) throw new Error(`cache ${servizio}: ${error.message}`);
}

/**
 * Risponde all'app con l'ultimo dato memorizzato. Non interroga MAI E015: se la cache è vuota
 * (cron non ancora passato) si risponde 503 dicendolo, invece di aggirare la componente di
 * caching con una chiamata al volo — che è proprio ciò che le Linee Guida vogliono evitare.
 */
export async function rispondiDaCache(
  supa: Supa,
  servizio: string,
  cors: Record<string, string>,
): Promise<Response> {
  const { data, error } = await supa.from("e015_cache")
    .select("dati,aggiornato_at").eq("servizio", servizio).maybeSingle();

  if (error) {
    return Response.json({ ok: false, error: `cache non leggibile: ${error.message}` },
      { status: 502, headers: cors });
  }
  if (!data) {
    return Response.json(
      { ok: false, error: "Dato non ancora disponibile: il primo aggiornamento non è passato." },
      { status: 503, headers: cors });
  }

  const corpo = (data.dati ?? {}) as Record<string, unknown>;
  return new Response(
    JSON.stringify({ ...corpo, aggiornato_at: data.aggiornato_at }),
    {
      headers: {
        ...cors,
        "content-type": "application/json",
        // Il dato cambia solo quando passa il cron: la CDN può tenerlo un po'.
        "cache-control": "public, max-age=300",
      },
    },
  );
}
