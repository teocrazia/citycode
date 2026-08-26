// TIER 1 — funziona ovunque con la propria chiave/coordinate.
// Esempiopoli.city — Guardiano del peso delle foto su Storage (Edge Function, Deno), cron settimanale.
//
// PERCHÉ ESISTE. Le foto caricate dai cittadini vengono compresse nel browser prima dell'upload
// (src/shared/img/comprimi.ts): ~1000px, WebP, quasi sempre sotto i 250 KB. Ma la compressione
// dipende dal fatto che il browser riesca a DECODIFICARE il file, e quando non ci riesce l'app
// carica l'originale pur di non impedire l'invio di una segnalazione. È già successo: il 21/07/2026
// in bacheca è finita una foto da 4,3 MB (4000×3000, EXIF col blocco GPS intatto) e ce ne siamo
// accorti solo un mese dopo, per caso, controllando l'egress a mano. Supabase serve `/object/public/`
// con `no-cache`, quindi un file del genere viene rispedito per intero a ogni apertura della bacheca:
// è così che a giugno 2026 l'egress è arrivato a 9,3 GB su 5 disponibili.
//
// COSA FA. Elenca i file dei bucket immagini leggendo la dimensione dai metadati (senza scaricarli)
// e avvisa il bot di moderazione se ne trova qualcuno sopra soglia. Di norma TACE: un messaggio
// settimanale "va tutto bene" verrebbe ignorato in un mese. Con ?recap=1 manda comunque il
// riepilogo, così ogni tanto si conferma che il guardiano è vivo (cron mensile a parte).
//
// COSA NON FA. Non modifica niente. Per rimettere in riga le foto già caricate c'è
// `scripts/ricomprimi-foto.py --apply`, che va lanciato a mano: è un'operazione che riscrive i file
// originali e non deve partire da sola.
//
// Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, MOD_SECRET, TELEGRAM_BOT_TOKEN,
//          TELEGRAM_ADMIN_CHAT_ID.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SECRET = Deno.env.get("MOD_SECRET")!;
const TG_TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN");
const TG_CHAT = Deno.env.get("TELEGRAM_ADMIN_CHAT_ID");

const BUCKETS = ["segnalazioni", "animali", "eventi", "storia"];

// Le foto compresse stanno sotto i 250 KB: 600 KB è già fuori scala senza rischio di falsi allarmi.
// NB: il bucket `storia` riceve immagini dal bot Telegram, che non passano dalla compressione del
// browser — lì un file sopra soglia può essere legittimo, per questo il messaggio dice il bucket.
const SOGLIA = 600 * 1024;

/**
 * Soglia abbassabile via `?soglia=<KB>` per verificare il percorso d'allarme: senza, l'unico modo
 * di provarlo sarebbe caricare apposta una foto enorme in produzione. Solo per il collaudo — i
 * cron non la passano mai.
 */
function sogliaDa(url: URL): number {
  const kb = Number(url.searchParams.get("soglia"));
  return Number.isFinite(kb) && kb > 0 ? kb * 1024 : SOGLIA;
}

/** Quanti file al massimo esaminare per bucket: paracadute, non un limite atteso. */
const MAX_FILE = 5000;

// Soglie di occupazione dello Storage (MB) su cui avvisare. Il piano gratuito Supabase dà 1 GB:
// a 750 MB c'è ancora il tempo di decidere con calma se ricomprimere, archiviare o cambiare piano.
// Si avvisa UNA volta per soglia — l'ultima superata resta in `impostazioni`, altrimenti il
// guardiano settimanale ripeterebbe lo stesso allarme finché non si interviene.
const SOGLIE_MB = [250, 500, 750];
const CHIAVE_SOGLIA = "storage_soglia_avvisata";

async function notificaTelegram(testo: string) {
  if (!TG_TOKEN || !TG_CHAT) return; // notifica facoltativa: senza secret non deve rompere nulla
  try {
    await fetch(`https://api.telegram.org/bot${TG_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: TG_CHAT, text: testo }),
    });
  } catch { /* l'avviso non deve mai far fallire il controllo */ }
}

function kb(byte: number): number {
  return Math.round(byte / 1024);
}

function mb(byte: number): string {
  return (byte / 1024 / 1024).toFixed(1);
}

interface File {
  path: string;
  size: number;
}

/**
 * Elenca ricorsivamente i file di un bucket. Le foto stanno in sottocartelle per utente, e nella
 * risposta di Storage una cartella si riconosce perché ha `id` nullo (e nessun metadato).
 */
async function elenca(
  sb: ReturnType<typeof createClient>,
  bucket: string,
  prefisso = "",
  raccolti: File[] = [],
): Promise<File[]> {
  let offset = 0;
  while (raccolti.length < MAX_FILE) {
    const { data, error } = await sb.storage.from(bucket).list(prefisso, { limit: 100, offset });
    if (error) throw new Error(`${bucket}: ${error.message}`);
    if (!data || data.length === 0) break;

    for (const v of data) {
      const pieno = prefisso ? `${prefisso}/${v.name}` : v.name;
      if (v.id === null) {
        await elenca(sb, bucket, pieno, raccolti);       // è una cartella
      } else {
        raccolti.push({ path: pieno, size: Number(v.metadata?.size ?? 0) });
      }
    }

    if (data.length < 100) break;
    offset += 100;
  }
  return raccolti;
}

Deno.serve(async (req) => {
  if (req.headers.get("x-mod-secret") !== SECRET) return new Response("forbidden", { status: 403 });
  const url = new URL(req.url);
  const recap = url.searchParams.get("recap") === "1";
  const soglia = sogliaDa(url);

  const sb = createClient(SUPABASE_URL, SERVICE_KEY);

  try {
    const grossi: { bucket: string; path: string; size: number }[] = [];
    const perBucket: string[] = [];
    let totFile = 0;
    let totByte = 0;

    for (const bucket of BUCKETS) {
      const file = await elenca(sb, bucket);
      const byte = file.reduce((s, f) => s + f.size, 0);
      totFile += file.length;
      totByte += byte;
      perBucket.push(`• ${bucket}: ${file.length} file, ${mb(byte)} MB`);
      for (const f of file) {
        if (f.size > soglia) grossi.push({ bucket, path: f.path, size: f.size });
      }
    }

    grossi.sort((a, b) => b.size - a.size);

    // ── Soglie di occupazione ────────────────────────────────────────────────────────────────
    // Avvisa quando lo Storage supera 250, 500 o 750 MB. L'ultima soglia annunciata resta in
    // `impostazioni`: senza, il guardiano ripeterebbe lo stesso allarme ogni settimana finché non
    // si interviene, e un avviso che si ripete si smette di leggere. Se lo spazio scende sotto una
    // soglia (per una pulizia) il segnaposto si abbassa, così un nuovo superamento riavvisa.
    // `?finge=<MB>` simula un'occupazione diversa per collaudare l'avviso senza dover riempire
    // davvero lo Storage. Solo diagnostica: il cron non lo passa mai.
    const finge = Number(url.searchParams.get("finge"));
    const totMb = Number.isFinite(finge) && finge > 0 ? finge : totByte / 1024 / 1024;
    const superata = [...SOGLIE_MB].reverse().find((s) => totMb >= s) ?? 0;
    const { data: memo } = await sb.from("impostazioni")
      .select("valore").eq("chiave", CHIAVE_SOGLIA).maybeSingle();
    const giaAvvisata = Number((memo?.valore as { mb?: number } | null)?.mb ?? 0);

    if (superata !== giaAvvisata) {
      await sb.from("impostazioni")
        .upsert({ chiave: CHIAVE_SOGLIA, valore: { mb: superata } }, { onConflict: "chiave" });
      if (superata > giaAvvisata) {
        const quota = 1024;
        const perc = Math.round((totMb / quota) * 100);
        await notificaTelegram(
          `📦 Storage oltre ${superata} MB\n\n`
          + `Occupati ${mb(totByte)} MB di ${quota} (${perc}%), ${totFile} file.\n\n`
          + `${perBucket.join("\n")}\n\n`
          + (superata >= 750
            ? "⚠️ Vicini al limite del piano. Da valutare: ricomprimere l'archivio con "
              + "scripts/ricomprimi-foto.py, cancellare le foto delle segnalazioni scadute, "
              + "oppure passare a un piano superiore."
            : "Nessuna azione urgente: è solo un promemoria che l'archivio sta crescendo."),
        );
      }
    }

    if (grossi.length > 0) {
      const elenco = grossi.slice(0, 10)
        .map((g) => `• ${kb(g.size)} KB — ${g.bucket}/${g.path}`)
        .join("\n");
      const altri = grossi.length > 10 ? `\n…e altri ${grossi.length - 10}.` : "";
      await notificaTelegram(
        `🖼️ Foto fuori scala su Storage: ${grossi.length}\n\n${elenco}${altri}\n\n` +
        `Soglia: ${kb(soglia)} KB. Totale archivio: ${totFile} file, ${mb(totByte)} MB.\n` +
        `Per rimetterle in riga: scripts/ricomprimi-foto.py --apply (da terminale).`,
      );
    } else if (recap) {
      await notificaTelegram(
        `🖼️ Foto su Storage — controllo periodico\n✅ Nessun file sopra i ${kb(soglia)} KB.\n\n` +
        `${perBucket.join("\n")}\n\nTotale: ${totFile} file, ${mb(totByte)} MB.`,
      );
    }

    return Response.json({ ok: true, file: totFile, mb: mb(totByte), fuoriScala: grossi.length });
  } catch (e) {
    const err = String(e);
    // Qui l'avviso parte sempre: se il guardiano si rompe, meglio saperlo subito.
    await notificaTelegram(`🖼️ Controllo foto su Storage\n⚠️ ERRORE: ${err}`);
    return Response.json({ ok: false, error: err }, { status: 500 });
  }
});
