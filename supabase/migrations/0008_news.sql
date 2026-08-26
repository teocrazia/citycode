-- Vigevano.city — sezione News (aggregatore con riscrittura AI).
-- Una Edge Function schedulata (news-fetch) scarica i feed RSS, riscrive titolo+riassunto
-- con l'AI e inserisce qui (stato in_attesa). La moderazione "digest Telegram" pubblica.

create table if not exists public.news (
  id            uuid primary key default gen_random_uuid(),
  titolo        text not null,          -- titolo riscritto dall'AI
  riassunto     text not null,          -- riassunto riscritto (parole nuove)
  categoria     text,                   -- es. cronaca / eventi / avvisi
  fonte         text not null,          -- es. "Comune di Vigevano"
  url           text not null unique,   -- link all'articolo originale (dedup)
  image_url     text,                   -- solo da fonti ufficiali; testate = null (copyright)
  pubblicato_il timestamptz,            -- data originale dell'articolo
  stato         text not null default 'in_attesa'
                check (stato in ('in_attesa','pubblicata','rifiutata')),
  created_at    timestamptz not null default now(),
  moderato_at   timestamptz
);

create index if not exists idx_news_stato on public.news (stato, pubblicato_il desc);

alter table public.news enable row level security;

-- lettura pubblica: solo le news pubblicate
drop policy if exists "news public read" on public.news;
create policy "news public read" on public.news
  for select using (stato = 'pubblicata');

-- insert/update/delete: nessuna policy → solo service_role (la Edge Function).
