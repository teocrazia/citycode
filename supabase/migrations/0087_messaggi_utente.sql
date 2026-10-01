-- 0087 — Scrivere a un cittadino dentro l'app (26/09/2026).
--
-- Finora la redazione poteva rispondere solo «dentro» un contenuto (campo `risposta` di
-- segnalazioni, animali e feedback): niente per gli eventi proposti, i luoghi, i comunicati, e
-- nessun modo di scrivere due righe a una persona senza attaccarle a un invio.
--
-- Qui nasce una casella di messaggi: li scrive chi modera, li legge SOLO il destinatario, e
-- compaiono in «La mia posta» insieme a tutto il resto. Nessuna risposta del cittadino: è un
-- avviso, non una chat — per parlare davvero restano i contatti che l'utente ha lasciato.

create table if not exists public.messaggi (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  testo      text not null check (length(btrim(testo)) between 1 and 1000),
  -- contenuto a cui il messaggio si riferisce, se ce n'è uno (per aprire la cosa giusta)
  contesto   text check (contesto in ('segnalazioni', 'animali', 'eventi', 'luoghi_proposti', 'comunicati', 'feedback')),
  contesto_id uuid,
  scritto_da uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  letto_at   timestamptz
);
create index if not exists messaggi_utente on public.messaggi (user_id, created_at desc);

alter table public.messaggi enable row level security;
revoke all on public.messaggi from anon, authenticated;
grant select on public.messaggi to authenticated;
-- Il destinatario legge i suoi messaggi. Scrive solo il server (service_role), dopo aver
-- controllato che chi chiede sia un amministratore: nessuna policy di insert per gli utenti.
create policy "messaggi: solo i miei" on public.messaggi for select to authenticated
  using (user_id = auth.uid());

-- «La mia posta» include anche i messaggi (migration 0086). Un messaggio non letto è una novità:
-- `novita_at` è la data di invio, così il pallino lo conta finché non si apre la posta.
create or replace function public.mia_posta()
returns table (
  tipo        text,
  id          uuid,
  titolo      text,
  dettaglio   text,
  stato       text,
  risposta    text,
  risposta_at timestamptz,
  created_at  timestamptz,
  novita_at   timestamptz
)
language sql
security definer
set search_path = public
stable
as $$
  with tutto as (
    select 'messaggi'::text as tipo, m.id,
           'Messaggio dalla redazione'::text as titolo,
           null::text as dettaglio,
           case when m.letto_at is null then 'nuovo' else 'letto' end as stato,
           m.testo as risposta, m.created_at as risposta_at, m.created_at,
           m.created_at as novita_at
      from public.messaggi m where m.user_id = auth.uid()
    union all
    select 'segnalazioni', s.id,
           coalesce(nullif(s.categoria, ''), 'Segnalazione'),
           left(s.descrizione, 140),
           s.stato, s.risposta, s.risposta_at, s.created_at,
           greatest(s.created_at, coalesce(s.risposta_at, s.created_at), coalesce(s.moderato_at, s.created_at))
      from public.segnalazioni s where s.user_id = auth.uid()
    union all
    select 'animali', a.id,
           coalesce(nullif(a.specie, ''), 'Annuncio'),
           left(a.descrizione, 140),
           a.stato, a.risposta, a.risposta_at, a.created_at,
           greatest(a.created_at, coalesce(a.risposta_at, a.created_at), coalesce(a.moderato_at, a.created_at))
      from public.animali a where a.user_id = auth.uid()
    union all
    select 'eventi', e.id, e.titolo, left(coalesce(e.descrizione, ''), 140),
           e.stato, null, null, e.created_at,
           greatest(e.created_at, coalesce(e.moderato_at, e.created_at))
      from public.eventi e where e.user_id = auth.uid()
    union all
    select 'luoghi', l.id, l.nome, left(coalesce(l.descrizione, ''), 140),
           l.stato, null, null, l.created_at,
           greatest(l.created_at, coalesce(l.moderato_at, l.created_at))
      from public.luoghi_proposti l where l.user_id = auth.uid()
    union all
    select 'comunicati', c.id, c.titolo, left(coalesce(c.testo, ''), 140),
           c.stato, null, null, c.created_at,
           greatest(c.created_at, coalesce(c.moderato_at, c.created_at))
      from public.comunicati c where c.user_id = auth.uid()
    union all
    select 'feedback', f.id,
           case f.tipo when 'bug' then 'Errore segnalato' when 'idea' then 'Suggerimento' else coalesce(f.tipo, 'Messaggio') end,
           left(f.messaggio, 140),
           f.stato, f.risposta, f.risposta_at, f.created_at,
           greatest(f.created_at, coalesce(f.risposta_at, f.created_at))
      from public.feedback f where f.user_id = auth.uid()
  )
  select * from tutto order by novita_at desc limit 300;
$$;
revoke all on function public.mia_posta() from public, anon;
grant execute on function public.mia_posta() to authenticated;

-- Segna letti i propri messaggi quando si apre la posta (solo i propri: filtra su auth.uid()).
create or replace function public.messaggi_letti() returns int
language sql security definer set search_path = public as $$
  with agg as (
    update public.messaggi set letto_at = now()
     where user_id = auth.uid() and letto_at is null
     returning 1
  )
  select count(*)::int from agg;
$$;
revoke all on function public.messaggi_letti() from public, anon;
grant execute on function public.messaggi_letti() to authenticated;
