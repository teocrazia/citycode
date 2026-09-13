// Esito del controllo che il database fa su OGNI invio degli utenti (trigger controlla_invio,
// migration 0076). Serve alle Edge Function che inseriscono con la service role: se l'account è
// sospeso o non ha accettato il regolamento, il trigger solleva un errore con `hint`
// ('account_sospeso' | 'regolamento') e all'utente va il messaggio così com'è, con un 403.

type ErroreDb = { message?: string; hint?: string | null } | null | undefined;

export function rispostaInvioBloccato(error: ErroreDb, cors: HeadersInit): Response | null {
  if (error?.hint === "account_sospeso" || error?.hint === "regolamento") {
    return Response.json({ ok: false, error: error.message, motivo: error.hint }, { status: 403, headers: cors });
  }
  return null;
}
