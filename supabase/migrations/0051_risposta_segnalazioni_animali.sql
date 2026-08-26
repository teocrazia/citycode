-- 0051 — Aggiornamento testuale del moderatore su segnalazioni e annunci animali.
-- Il moderatore, dal bot Telegram (bottone "✍️ Aggiornamento"), può inviare all'utente una nota
-- (es. "ci stanno lavorando"); viene salvata nella colonna `risposta`, notificata via push
-- ("🔔 Aggiornamento") e mostrata nella vista "Le mie". NB: è una nota di Vigevano.city, non del Comune.

alter table public.segnalazioni add column if not exists risposta text;
alter table public.segnalazioni add column if not exists risposta_at timestamptz;
alter table public.animali      add column if not exists risposta text;
alter table public.animali      add column if not exists risposta_at timestamptz;

-- La 0022 ha revocato il SELECT di tabella concedendo solo le colonne non sensibili: il
-- proprietario (RLS read-own, ruolo authenticated) deve poter leggere la propria risposta.
grant select (risposta, risposta_at) on public.segnalazioni to authenticated;
grant select (risposta, risposta_at) on public.animali      to authenticated;
