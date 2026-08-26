-- Vigevano.city — Feedback (suggerimenti/errori): risposta dell'admin con 3 stati + collegamento
-- all'account, così l'utente riceve la PUSH e vede l'aggiornamento nella sua area privata
-- ("I miei suggerimenti"). Gestione lato admin via Telegram (Presa in carico / Implementato / KO + commento).

-- 1) Collegamento all'account + risposta admin
alter table public.feedback add column if not exists user_id uuid references auth.users (id) on delete set null;
alter table public.feedback add column if not exists risposta text;
alter table public.feedback add column if not exists risposta_at timestamptz;

-- 2) Nuovi stati (mantengo 'nuovo'/'risolto' per compatibilità con i record esistenti)
alter table public.feedback drop constraint if exists feedback_stato_check;
alter table public.feedback
  add constraint feedback_stato_check
  check (stato in ('nuovo','in_carico','implementato','ko','risolto'));

-- 3) L'utente legge i PROPRI feedback (area privata). Insert/aggiornamenti restano via Edge Function
--    (service_role): nessuna policy di scrittura pubblica.
drop policy if exists "feedback own read" on public.feedback;
create policy "feedback own read" on public.feedback
  for select to authenticated using (auth.uid() = user_id);

create index if not exists idx_feedback_user on public.feedback (user_id, created_at desc);
