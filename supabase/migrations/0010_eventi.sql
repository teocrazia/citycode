-- Vigevano.city — sezione Eventi (aggregatore giornaliero, auto-pubblica).
-- Edge Function `eventi-fetch` (cron giornaliero) scarica le fonti MVP
-- (vivivigevano RSS, Comune RSS, Eventbrite JSON-LD), estrae data/luogo (Gemini per gli
-- RSS), dedup per url e inserisce qui già pubblicati. La sezione Eventi legge da qui.
-- `eventi-rassegna` crea i post FB del lunedì (settimana) e venerdì (weekend).

create table if not exists public.eventi (
  id          uuid primary key default gen_random_uuid(),
  titolo      text not null,
  descrizione text,
  luogo       text,
  inizio      timestamptz,            -- inizio evento (null se non determinabile)
  fine        timestamptz,
  fonte       text not null,          -- es. "ViviVigevano", "Comune di Vigevano", "Eventbrite"
  url         text not null unique,   -- link alla fonte (dedup)
  image_url   text,
  stato       text not null default 'pubblicato'
              check (stato in ('pubblicato','in_attesa','rifiutato')),
  created_at  timestamptz not null default now()
);

create index if not exists idx_eventi_inizio on public.eventi (inizio);

alter table public.eventi enable row level security;

-- lettura pubblica: solo gli eventi pubblicati
drop policy if exists "eventi public read" on public.eventi;
create policy "eventi public read" on public.eventi
  for select using (stato = 'pubblicato');

-- insert/update/delete: nessuna policy → solo service_role (la Edge Function).
