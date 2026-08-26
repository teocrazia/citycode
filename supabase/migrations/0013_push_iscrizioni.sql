-- Vigevano.city — iscrizioni alle notifiche push (promemoria rifiuti).
-- Il browser, dopo il consenso, crea una PushSubscription (endpoint + chiavi p256dh/auth) e la
-- salva qui assieme alla zona e all'utenza scelte, così la Edge Function rifiuti-promemoria sa
-- chi avvisare e con quali frazioni. Endpoint = chiave (un device = una iscrizione).

create table if not exists public.push_iscrizioni (
  endpoint   text primary key,
  p256dh     text not null,
  auth       text not null,
  zona       text not null default 'centro' check (zona in ('centro','citta','misto')),
  utenza     text not null default 'domestica' check (utenza in ('domestica','negozi','bar_ristoranti')),
  created_at timestamptz not null default now()
);

create index if not exists idx_push_zona on public.push_iscrizioni (zona);

alter table public.push_iscrizioni enable row level security;

-- Il browser si iscrive/aggiorna da solo con la anon key (l'endpoint è un segreto opaco non
-- indovinabile, non sono dati personali). Consentiamo insert/upsert e cancellazione per endpoint.
drop policy if exists "push insert" on public.push_iscrizioni;
create policy "push insert" on public.push_iscrizioni for insert with check (true);

drop policy if exists "push update" on public.push_iscrizioni;
create policy "push update" on public.push_iscrizioni for update using (true) with check (true);

drop policy if exists "push delete" on public.push_iscrizioni;
create policy "push delete" on public.push_iscrizioni for delete using (true);

-- niente SELECT pubblica: le iscrizioni le legge solo la Edge Function (service role).
