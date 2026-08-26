-- Vigevano.city — privacy: il "recapito" (telefono/email del segnalante) non deve essere
-- leggibile pubblicamente. L'RLS è per-riga: la policy di lettura pubblica delle segnalazioni/
-- animali pubblicati esporrebbe TUTTE le colonne, incluso recapito, a chi interroga PostgREST
-- direttamente con la anon key. L'app non legge mai recapito lato client (lo usa solo la
-- moderazione server-side via service_role, che ignora questi grant): quindi togliamo il
-- privilegio SELECT sulla SOLA colonna recapito ai ruoli anon e authenticated.

revoke select (recapito) on public.segnalazioni from anon, authenticated;
revoke select (recapito) on public.animali from anon, authenticated;

-- Nota: il service_role (Edge Function di moderazione) continua a leggere recapito per il
-- messaggio Telegram. Se in futuro servisse mostrare il recapito al proprietario della propria
-- segnalazione, farlo tramite una Edge Function dedicata, non riaprendo il grant pubblico.
