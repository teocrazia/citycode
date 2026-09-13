// Gestione degli account dal bot Telegram (migration 0076).
//
// /utenti mostra i conteggi e i pulsanti Cerca / Ultimi iscritti / Sospesi. Ogni scheda utente ha
// 🚫 Sospendi, 🚫 Sospendi e nascondi contenuti (con conferma: non si annulla riattivando) e
// ✅ Riattiva. Un account sospeso non può più inviare contenuti né caricare foto (lo impedisce il
// database) e nell'app vede la schermata di sospensione.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

type Supa = ReturnType<typeof createClient>;
type Tg = (method: string, payload: unknown) => Promise<void>;

const giorno = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString("it-IT", { timeZone: "Europe/Rome", dateStyle: "short", timeStyle: "short" }) : "—";

interface UtenteRiga {
  user_id: string;
  email: string | null;
  nome: string | null;
  iscritto_at: string;
  ultimo_accesso: string | null;
  bannato_at: string | null;
  ban_motivo: string | null;
  invii: number;
}

export const MARCATORE_CERCA = "[#CERCA]";

export function bottoniUtenti() {
  return {
    inline_keyboard: [
      [{ text: "🔍 Cerca utente", callback_data: "ucerca" }],
      [{ text: "🆕 Ultimi iscritti", callback_data: "uultimi" }, { text: "🚫 Sospesi", callback_data: "usospesi" }],
    ],
  };
}

export function schedaUtente(u: UtenteRiga): { text: string; reply_markup: unknown } {
  const righe = [
    `👤 ${u.email ?? "(senza email)"}`,
    u.nome ? `Nome: ${u.nome}` : null,
    `Iscritto: ${giorno(u.iscritto_at)} · Ultimo accesso: ${giorno(u.ultimo_accesso)}`,
    `Invii: ${u.invii}`,
    u.bannato_at ? `\n🚫 SOSPESO dal ${giorno(u.bannato_at)}${u.ban_motivo ? ` — ${u.ban_motivo}` : ""}` : null,
  ].filter(Boolean);
  const bottoni = u.bannato_at
    ? [[{ text: "✅ Riattiva", callback_data: `sban:${u.user_id}` }]]
    : [
        [{ text: "🚫 Sospendi", callback_data: `ban:${u.user_id}` }],
        [{ text: "🚫 Sospendi e nascondi contenuti", callback_data: `banh:${u.user_id}` }],
      ];
  return { text: righe.join("\n"), reply_markup: { inline_keyboard: bottoni } };
}

export async function inviaSchedeUtenti(
  supa: Supa, tg: Tg, chat: string,
  opz: { q?: string; soloSospesi?: boolean; lim?: number },
): Promise<void> {
  const { data, error } = await supa.rpc("cerca_utenti", {
    q: opz.q ?? null, lim: opz.lim ?? 10, solo_sospesi: opz.soloSospesi ?? false,
  });
  if (error) {
    await tg("sendMessage", { chat_id: chat, text: `⚠️ Ricerca utenti non riuscita: ${error.message}` });
    return;
  }
  const righe = (data ?? []) as UtenteRiga[];
  if (!righe.length) {
    const cosa = opz.soloSospesi ? "Nessun account sospeso." : `Nessun utente trovato${opz.q ? ` per «${opz.q}»` : ""}.`;
    await tg("sendMessage", { chat_id: chat, text: cosa });
    return;
  }
  for (const u of righe) {
    const s = schedaUtente(u);
    await tg("sendMessage", { chat_id: chat, text: s.text, reply_markup: s.reply_markup });
  }
}

/** Rilegge un solo utente per id (per aggiornare la scheda dopo un'azione). */
async function utentePerId(supa: Supa, userId: string): Promise<UtenteRiga | null> {
  const { data } = await supa.auth.admin.getUserById(userId);
  const email = data.user?.email;
  if (!email) return null;
  const { data: righe } = await supa.rpc("cerca_utenti", { q: email, lim: 5, solo_sospesi: false });
  return ((righe ?? []) as UtenteRiga[]).find((u) => u.user_id === userId) ?? null;
}

/**
 * Pulsanti ban / banh / banhok / sban. Aggiorna il messaggio su cui si è premuto e risponde al tap.
 * Ritorna true se l'azione era sua.
 */
export async function gestisciAzioneUtente(
  supa: Supa, tg: Tg, cq: any, action: string, userId: string,
): Promise<boolean> {
  if (!["ban", "banh", "banhok", "sban"].includes(action) || !/^[0-9a-f-]{36}$/i.test(userId)) return false;
  const m = cq.message;

  if (action === "banh") {
    const u = await utentePerId(supa, userId);
    await tg("answerCallbackQuery", { callback_query_id: cq.id });
    await tg("editMessageText", {
      chat_id: m.chat.id, message_id: m.message_id,
      text: `⚠️ Sospendere ${u?.email ?? "questo account"} e nascondere TUTTI i suoi contenuti pubblicati o in coda?\n\n` +
        `Riattivando l'account più avanti i contenuti NON tornano visibili.`,
      reply_markup: {
        inline_keyboard: [
          [{ text: "🚫 Sì, sospendi e nascondi", callback_data: `banhok:${userId}` }],
          [{ text: "↩️ Annulla", callback_data: `uannulla:${userId}` }],
        ],
      },
    });
    return true;
  }

  const sospeso = action !== "sban";
  const { data, error } = await supa.rpc("imposta_ban", {
    p_user: userId, p_sospeso: sospeso,
    p_motivo: sospeso ? "Violazione del regolamento" : null,
    p_nascondi: action === "banhok",
  });
  if (error) {
    await tg("answerCallbackQuery", { callback_query_id: cq.id, text: `Errore: ${error.message}`.slice(0, 190), show_alert: true });
    return true;
  }
  const nascosti = Number((data as any)?.nascosti ?? 0);
  const esito = !sospeso ? "Account riattivato ✅"
    : action === "banhok" ? `Sospeso 🚫 · ${nascosti} contenuti nascosti` : "Account sospeso 🚫";
  await tg("answerCallbackQuery", { callback_query_id: cq.id, text: esito });

  const u = await utentePerId(supa, userId);
  if (u && m) {
    const s = schedaUtente(u);
    // Si aggiorna il messaggio solo se era una scheda utente; altrimenti la scheda aggiornata
    // arriva come messaggio nuovo, senza sovrascrivere quello su cui si è premuto.
    const eraSchedaUtente = /^(👤|⚠️ Sospendere)/.test(String(m.text ?? ""));
    if (eraSchedaUtente) {
      await tg("editMessageText", { chat_id: m.chat.id, message_id: m.message_id, text: `${s.text}\n\n— ${esito}`, reply_markup: s.reply_markup });
    } else {
      await tg("sendMessage", { chat_id: m.chat.id, text: `${s.text}\n\n— ${esito}`, reply_markup: s.reply_markup });
    }
  }
  return true;
}

/** "Annulla" dalla conferma: rimette la scheda utente com'era. */
export async function annullaAzioneUtente(supa: Supa, tg: Tg, cq: any, userId: string): Promise<void> {
  await tg("answerCallbackQuery", { callback_query_id: cq.id, text: "Annullato" });
  const u = await utentePerId(supa, userId);
  if (u && cq.message) {
    const s = schedaUtente(u);
    await tg("editMessageText", { chat_id: cq.message.chat.id, message_id: cq.message.message_id, text: s.text, reply_markup: s.reply_markup });
  }
}
