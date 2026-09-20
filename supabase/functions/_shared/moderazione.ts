// Esiti del controllo che il database fa su OGNI invio degli utenti (trigger controlla_invio,
// migration 0076). Serve alle Edge Function che inseriscono con la service role.
//
//  - account sospeso o regolamento non accettato → il trigger solleva un errore con `hint`
//    ('account_sospeso' | 'regolamento'): all'utente va il messaggio così com'è, con un 403;
//  - testo con parole vietate → NESSUN errore: la riga nasce in stato 'limbo'. La Edge Function
//    non deve notificare Telegram e deve rispondere all'utente esattamente come per un invio
//    normale, così chi scrive non capisce di essere stato filtrato.

type ErroreDb = { message?: string; hint?: string | null } | null | undefined;

export function rispostaInvioBloccato(error: ErroreDb, cors: HeadersInit): Response | null {
  if (error?.hint === "account_sospeso" || error?.hint === "regolamento") {
    return Response.json({ ok: false, error: error.message, motivo: error.hint }, { status: 403, headers: cors });
  }
  // limiti per account (migration 0080)
  if (error?.hint === "troppi_invii") {
    return Response.json({ ok: false, error: error.message, motivo: error.hint }, { status: 429, headers: cors });
  }
  return null;
}

export function inLimbo(riga: { stato?: string | null } | null | undefined): boolean {
  return riga?.stato === "limbo";
}

type Bottone = { text: string; callback_data: string };

/**
 * Bottoni della scheda di moderazione su Telegram, uguali per ogni Edge Function che la manda.
 * I bottoni li gestisce tutti segnalazioni-moderazione:
 *  - ok / fb          → approva così com'è (fb = anche post sulla pagina Facebook)
 *  - mod / modfb      → il bot ripropone il testo da correggere; alla risposta salva la versione
 *                       corretta e approva (modfb = anche Facebook)
 *  - presa / risp     → solo segnalazioni e animali
 *  - no               → rifiuta
 */
export function tastieraModerazione(
  tabella: string,
  id: string,
  o: { fb?: boolean; prendibile?: boolean; verbo?: "Approva" | "Pubblica" } = {},
): { inline_keyboard: Bottone[][] } {
  const verbo = o.verbo ?? "Approva";
  const approva: Bottone[] = [{ text: `✅ ${verbo}`, callback_data: `ok:${tabella}:${id}` }];
  const modifica: Bottone[] = [{ text: `✏️ Modifica e ${verbo.toLowerCase()}`, callback_data: `mod:${tabella}:${id}` }];
  if (o.fb) {
    approva.push({ text: `📘 ${verbo} + FB`, callback_data: `fb:${tabella}:${id}` });
    modifica.push({ text: "✏️ Modifica + FB", callback_data: `modfb:${tabella}:${id}` });
  }
  const righe = [approva, modifica];
  if (o.prendibile) {
    righe.push([
      { text: "📥 Presa in carico", callback_data: `presa:${tabella}:${id}` },
      { text: "✍️ Aggiornamento", callback_data: `risp:${tabella}:${id}` },
    ]);
  }
  righe.push([{ text: "🚫 Rifiuta", callback_data: `no:${tabella}:${id}` }]);
  return { inline_keyboard: righe };
}
