// ✏️ Modifica prima di approvare.
//
// Dalla scheda di moderazione: "✏️ Modifica e approva" (mod:<tabella>:<id>) oppure
// "✏️ Modifica + FB" (modfb:<tabella>:<id>). Il bot manda il testo attuale in un blocco che si copia
// con un tocco e chiede di rispondere con la versione corretta (force_reply, marcatore [#MOD …]).
// Alla risposta salva i campi corretti e approva, esattamente come i bottoni normali: il post
// Facebook rilegge la riga, quindi esce già con il testo corretto.
//
// Si corregge solo il testo (titolo e descrizione). Categoria, indirizzo, data, foto e contatti
// restano quelli inviati.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

type Supa = ReturnType<typeof createClient>;
type Tg = (method: string, payload: unknown) => Promise<void>;

interface CfgModifica {
  nome: string;
  titolo?: { campo: string; min: number; max: number };   // prima riga della risposta
  corpo: { campo: string; min: number; max: number; obbligatorio: boolean };
}

// Limiti: quelli dei vincoli nel database (comunicati) o dei form dell'app.
export const TABELLE_MODIFICA: Record<string, CfgModifica> = {
  segnalazioni: { nome: "Segnalazione", corpo: { campo: "descrizione", min: 0, max: 2000, obbligatorio: false } },
  animali: { nome: "Annuncio animale", corpo: { campo: "descrizione", min: 0, max: 2000, obbligatorio: false } },
  eventi: {
    nome: "Evento proposto",
    titolo: { campo: "titolo", min: 3, max: 200 },
    corpo: { campo: "descrizione", min: 0, max: 3000, obbligatorio: false },
  },
  luoghi_proposti: {
    nome: "Proposta di luogo",
    titolo: { campo: "nome", min: 2, max: 200 },
    corpo: { campo: "descrizione", min: 0, max: 2000, obbligatorio: false },
  },
  comunicati: {
    nome: "Comunicato stampa",
    titolo: { campo: "titolo", min: 5, max: 160 },
    corpo: { campo: "testo", min: 30, max: 6000, obbligatorio: true },
  },
};

export const MARCATORE_MODIFICA = /\[#MOD (ok|fb) ([a-z_]+) ([0-9a-fA-F-]{36}) (\d+)\]/;

// Un messaggio Telegram ne tiene 4096: servono margine per istruzioni e marcatore, e la risposta
// dell'admin ha lo stesso limite.
const TESTO_MAX_TELEGRAM = 3600;

const html = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Bottone ✏️ premuto: manda il testo da correggere. */
export async function chiediModifica(
  supa: Supa, tg: Tg, chat: string | number, tabella: string, id: string, fb: boolean, schedaId: number,
): Promise<string> {
  const cfg = TABELLE_MODIFICA[tabella];
  if (!cfg) return "Questo contenuto non si modifica da qui";
  const campi = [cfg.titolo?.campo, cfg.corpo.campo].filter(Boolean).join(",");
  const { data: r } = await supa.from(tabella).select(`stato,${campi}`).eq("id", id).maybeSingle();
  if (!r) return "Contenuto non trovato";
  if (!["in_attesa", "in_carico", "limbo"].includes((r as any).stato)) return "Già gestito";

  const titolo = cfg.titolo ? String((r as any)[cfg.titolo.campo] ?? "").trim() : "";
  const corpo = String((r as any)[cfg.corpo.campo] ?? "").trim();
  const attuale = cfg.titolo ? `${titolo}\n\n${corpo}`.trim() : corpo;
  if (attuale.length > TESTO_MAX_TELEGRAM) {
    await tg("sendMessage", {
      chat_id: chat,
      text: `✏️ ${cfg.nome}: il testo è di ${attuale.length} caratteri, troppo lungo per correggerlo da Telegram. Usa Pubblica o Rifiuta.`,
    });
    return "Testo troppo lungo";
  }

  const dopo = fb ? "approvo e pubblico anche su 📘 Facebook" : "approvo";
  const istruzioni = cfg.titolo
    ? `La <b>prima riga</b> è il titolo, il resto è il testo.`
    : attuale ? "" : "Oggi non c'è descrizione: scrivila tu.";
  await tg("sendMessage", {
    chat_id: chat,
    parse_mode: "HTML",
    text:
      `✏️ <b>Modifica · ${cfg.nome}</b>\n` +
      `Tocca il blocco per copiarlo, correggilo e <b>rispondi a questo messaggio</b>: salvo la versione corretta e ${dopo}.\n` +
      (istruzioni ? `${istruzioni}\n` : "") +
      `Scrivi - per annullare.\n\n` +
      (attuale ? `<pre>${html(attuale)}</pre>\n\n` : "") +
      `[#MOD ${fb ? "fb" : "ok"} ${tabella} ${id} ${schedaId}]`,
    reply_markup: { force_reply: true, input_field_placeholder: "Testo corretto…" },
  });
  return "Correggi il testo e rispondi";
}

/**
 * Salva il testo corretto. Tocca la riga solo se è ancora da moderare: se nel frattempo è stata
 * approvata o rifiutata da un'altra scheda, non si cambia niente.
 */
export async function applicaModifica(
  supa: Supa, tabella: string, id: string, risposta: string,
): Promise<{ ok: true; testo: string } | { ok: false; errore: string }> {
  const cfg = TABELLE_MODIFICA[tabella];
  if (!cfg) return { ok: false, errore: "Tabella non modificabile." };

  const pulito = risposta.replace(/\r\n/g, "\n").trim();
  const campi: Record<string, string | null> = {};
  let corpo = pulito;
  if (cfg.titolo) {
    const a = pulito.indexOf("\n");
    const titolo = (a < 0 ? pulito : pulito.slice(0, a)).trim();
    corpo = a < 0 ? "" : pulito.slice(a + 1).trim();
    if (titolo.length < cfg.titolo.min || titolo.length > cfg.titolo.max) {
      return { ok: false, errore: `Il titolo (prima riga) deve avere tra ${cfg.titolo.min} e ${cfg.titolo.max} caratteri: ne ha ${titolo.length}.` };
    }
    campi[cfg.titolo.campo] = titolo;
  }
  if (corpo.length > cfg.corpo.max || (corpo && corpo.length < cfg.corpo.min) || (cfg.corpo.obbligatorio && !corpo)) {
    return { ok: false, errore: `Il testo deve avere tra ${cfg.corpo.min} e ${cfg.corpo.max} caratteri: ne ha ${corpo.length}.` };
  }
  campi[cfg.corpo.campo] = corpo || null;

  const { data, error } = await supa
    .from(tabella)
    .update(campi)
    .eq("id", id)
    .in("stato", ["in_attesa", "in_carico", "limbo"])
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, errore: `Salvataggio non riuscito: ${error.message}` };
  if (!data) return { ok: false, errore: "Già gestito da un'altra scheda: non ho cambiato nulla." };
  return { ok: true, testo: pulito };
}
