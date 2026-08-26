-- Vigevano.city — Storia: idempotenza sugli update di Telegram.
-- Telegram può riconsegnare lo stesso update se il webhook risponde lentamente: senza
-- dedup l'ingest riappendeva il testo (articolo pubblicato due volte) o ripubblicava su FB.
-- La EF storia-bot registra qui ogni update_id e scarta i re-invii (unique_violation).

create table if not exists public.storia_updates (
  update_id bigint primary key,
  seen_at   timestamptz not null default now()
);

alter table public.storia_updates enable row level security;
-- nessuna policy → tabella accessibile solo al service_role (la Edge Function storia-bot).

-- (facoltativo) per un'eventuale pulizia periodica dei vecchi update_id
create index if not exists idx_storia_updates_seen on public.storia_updates (seen_at);
