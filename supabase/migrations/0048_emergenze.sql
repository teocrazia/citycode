-- 0048 — Avvisi di emergenza: banner in Home + push broadcast.
-- L'admin pubblica un avviso via comando Telegram (/emergenza ...); l'app legge l'avviso attivo
-- più recente e mostra un banner rosso in Home. Le scritture le fa la Edge Function (service role).

create table if not exists public.emergenze (
  id uuid primary key default gen_random_uuid(),
  messaggio text not null,
  link text,
  attivo boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.emergenze enable row level security;

drop policy if exists "emergenze lettura pubblica" on public.emergenze;
create policy "emergenze lettura pubblica" on public.emergenze for select using (true);

grant select on public.emergenze to anon, authenticated;
