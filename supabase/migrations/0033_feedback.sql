-- Vigevano.city — Ticketing feedback (errori/suggerimenti dai cittadini).
-- Il browser invia alla Edge Function `feedback` (pubblica, service_role) che inserisce qui
-- e notifica l'admin su Telegram con un bottone "✅ Segna risolto" (callback fbk:<id>,
-- gestito da segnalazioni-moderazione → aggiorna stato='risolto').

create table if not exists public.feedback (
  id          uuid primary key default gen_random_uuid(),
  tipo        text not null check (tipo in ('errore','suggerimento')),
  messaggio   text not null,
  contatto    text,                 -- opzionale: email/telefono per ricontattare
  pagina      text,                 -- da quale schermata è partito (contesto)
  user_agent  text,
  stato       text not null default 'nuovo' check (stato in ('nuovo','risolto')),
  created_at  timestamptz not null default now(),
  risolto_at  timestamptz
);
create index if not exists idx_feedback_stato on public.feedback (stato, created_at desc);

alter table public.feedback enable row level security;
-- nessuna policy → tabella accessibile solo al service_role (le Edge Function).
