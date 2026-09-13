-- 0076 — Regolamento obbligatorio, sospensione degli account, comunicati stampa.
--
--  1. REGOLAMENTO: versione in vigore + accettazione per utente. Senza accettare la versione
--     corrente non si invia nulla (controllo nel database, non solo nell'app).
--  2. SOSPENSIONE: un account sospeso non può inviare contenuti né caricare foto. Si sospende e si
--     riattiva dal bot Telegram (/utenti).
--  3. COMUNICATI STAMPA: tabella, invio via Edge Function comunicati-invia, approvazione Telegram.
--
-- Vale per tutti gli invii degli utenti (segnalazioni, animali, eventi proposti, luoghi,
-- suggerimenti, comunicati). Gli eventi importati in automatico da RSS non hanno autore
-- (user_id null) e non passano dal controllo.
--
-- Implementazione di riferimento: Vigevano.city, che aggiunge anche un filtro parole con "limbo".
-- Qui non c'è: la lista di parole dipende dalla comunità di ogni città. Se ti serve, il punto in
-- cui inserirlo è la funzione controlla_invio() qui sotto.

-- ---------------------------------------------------------------------------------------------
-- 1. Regolamento e stato dell'account
-- ---------------------------------------------------------------------------------------------

-- Versione in vigore. Alzarla obbliga TUTTI a riaccettare al prossimo invio. L'app la legge da
-- mio_stato(), quindi basta cambiarla qui (e aggiornare il testo in src/shared/moderazione/regolamento.tsx).
create or replace function public.regolamento_versione() returns int
language sql immutable as $$ select 1 $$;

create table if not exists public.utenti_stato (
  user_id                  uuid primary key references auth.users(id) on delete cascade,
  regolamento_versione     int,
  regolamento_accettato_at timestamptz,
  bannato_at               timestamptz,
  ban_motivo               text,
  aggiornato_at            timestamptz not null default now()
);
alter table public.utenti_stato enable row level security;
drop policy if exists "utenti_stato propria riga" on public.utenti_stato;
create policy "utenti_stato propria riga" on public.utenti_stato
  for select to authenticated using (auth.uid() = user_id);
-- Nessuna policy di scrittura: si scrive solo tramite le funzioni qui sotto o con la service role.

create or replace function public.mio_stato() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'bannato', coalesce((select s.bannato_at is not null from public.utenti_stato s where s.user_id = auth.uid()), false),
    'regolamento_accettato',
      coalesce((select s.regolamento_versione from public.utenti_stato s where s.user_id = auth.uid()), 0)
        >= public.regolamento_versione(),
    'regolamento_versione', public.regolamento_versione()
  )
$$;
revoke all on function public.mio_stato() from public, anon;
grant execute on function public.mio_stato() to authenticated;

create or replace function public.accetta_regolamento(p_versione int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'Per accettare il regolamento devi aver effettuato l''accesso.';
  end if;
  if p_versione is distinct from public.regolamento_versione() then
    raise exception 'Il regolamento è stato aggiornato: ricarica la pagina e rileggilo.';
  end if;
  -- tocca SOLO le colonne del regolamento: un utente sospeso non può riattivarsi da qui
  insert into public.utenti_stato (user_id, regolamento_versione, regolamento_accettato_at)
  values (auth.uid(), p_versione, now())
  on conflict (user_id) do update
    set regolamento_versione = excluded.regolamento_versione,
        regolamento_accettato_at = excluded.regolamento_accettato_at,
        aggiornato_at = now();
end $$;
revoke all on function public.accetta_regolamento(int) from public, anon;
grant execute on function public.accetta_regolamento(int) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 2. Comunicati stampa
-- ---------------------------------------------------------------------------------------------

create table if not exists public.comunicati (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid references auth.users(id) on delete set null,
  ente        text not null check (char_length(ente) between 2 and 120),
  titolo      text not null check (char_length(titolo) between 5 and 160),
  testo       text not null check (char_length(testo) between 30 and 6000),
  link        text check (link is null or (link ~* '^https?://' and char_length(link) <= 500)),
  contatto    text check (contatto is null or char_length(contatto) <= 160),
  stato       text not null default 'in_attesa' check (stato in ('in_attesa', 'pubblicato', 'rifiutato')),
  created_at  timestamptz not null default now(),
  moderato_at timestamptz
);
create index if not exists comunicati_stato_idx on public.comunicati (stato, created_at desc);
alter table public.comunicati enable row level security;
drop policy if exists "comunicati pubblicati" on public.comunicati;
create policy "comunicati pubblicati" on public.comunicati
  for select to anon, authenticated using (stato = 'pubblicato');
-- Autore e recapito per la redazione NON sono leggibili dall'app: permessi per colonna.
revoke select on public.comunicati from anon, authenticated;
grant select (id, ente, titolo, testo, link, stato, created_at, moderato_at) on public.comunicati to anon, authenticated;
-- Nessuna policy di insert: si invia solo dalla Edge Function comunicati-invia (service role).

-- ---------------------------------------------------------------------------------------------
-- 3. Il controllo su ogni invio
-- ---------------------------------------------------------------------------------------------

create or replace function public.controlla_invio() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- contenuti importati in automatico (eventi da RSS): nessun autore, nessun controllo
  if NEW.user_id is null then
    return NEW;
  end if;

  if exists (select 1 from public.utenti_stato s where s.user_id = NEW.user_id and s.bannato_at is not null) then
    raise exception 'Il tuo account è sospeso per violazione del regolamento.' using hint = 'account_sospeso';
  end if;

  if coalesce((select s.regolamento_versione from public.utenti_stato s where s.user_id = NEW.user_id), 0)
       < public.regolamento_versione() then
    raise exception 'Per inviare devi prima accettare il regolamento. Aggiorna l''app e riprova.'
      using hint = 'regolamento';
  end if;

  return NEW;
end $$;

do $$
declare t text;
begin
  foreach t in array array['segnalazioni', 'animali', 'eventi', 'feedback', 'luoghi_proposti', 'comunicati'] loop
    execute format('drop trigger if exists trg_controlla_invio on public.%I', t);
    execute format('create trigger trg_controlla_invio before insert on public.%I '
                   'for each row execute function public.controlla_invio()', t);
  end loop;
end $$;

-- Un account sospeso non carica nemmeno foto. Policy RESTRITTIVA: si somma a quelle esistenti dei
-- singoli bucket senza toccarle.
drop policy if exists "upload vietato agli account sospesi" on storage.objects;
create policy "upload vietato agli account sospesi" on storage.objects
  as restrictive for insert to authenticated
  with check (not exists (
    select 1 from public.utenti_stato s where s.user_id = auth.uid() and s.bannato_at is not null));

-- ---------------------------------------------------------------------------------------------
-- 4. Strumenti del bot (solo service role)
-- ---------------------------------------------------------------------------------------------

create or replace view public.invii_utenti with (security_invoker = true) as
            select 'segnalazioni'::text as tabella, id, user_id, stato, created_at from public.segnalazioni
  union all select 'animali',         id, user_id, stato, created_at from public.animali
  union all select 'eventi',          id, user_id, stato, created_at from public.eventi where user_id is not null
  union all select 'luoghi_proposti', id, user_id, stato, created_at from public.luoghi_proposti
  union all select 'feedback',        id, user_id, stato, created_at from public.feedback
  union all select 'comunicati',      id, user_id, stato, created_at from public.comunicati;
revoke all on public.invii_utenti from public, anon, authenticated;

create or replace function public.cerca_utenti(q text default null, lim int default 10, solo_sospesi boolean default false)
returns table (
  user_id uuid, email text, nome text, iscritto_at timestamptz, ultimo_accesso timestamptz,
  bannato_at timestamptz, ban_motivo text, invii bigint
)
language sql stable security definer set search_path = public, auth as $$
  select u.id, u.email::text,
         coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name'),
         u.created_at, u.last_sign_in_at, s.bannato_at, s.ban_motivo,
         (select count(*) from public.invii_utenti i where i.user_id = u.id)
  from auth.users u
  left join public.utenti_stato s on s.user_id = u.id
  where (not solo_sospesi or s.bannato_at is not null)
    and (coalesce(trim(q), '') = ''
         or u.email ilike '%' || trim(q) || '%'
         or coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name', '') ilike '%' || trim(q) || '%')
  order by coalesce(s.bannato_at, u.created_at) desc
  limit greatest(1, least(coalesce(lim, 10), 25))
$$;
revoke all on function public.cerca_utenti(text, int, boolean) from public, anon, authenticated;

create or replace function public.imposta_ban(p_user uuid, p_sospeso boolean, p_motivo text default null, p_nascondi boolean default false)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  n int := 0;
  k int;
begin
  insert into public.utenti_stato (user_id, bannato_at, ban_motivo)
  values (p_user, case when p_sospeso then now() end, case when p_sospeso then p_motivo end)
  on conflict (user_id) do update
    set bannato_at = case when p_sospeso then coalesce(public.utenti_stato.bannato_at, now()) end,
        ban_motivo = case when p_sospeso then coalesce(p_motivo, public.utenti_stato.ban_motivo) end,
        aggiornato_at = now();

  if p_sospeso and p_nascondi then
    update public.segnalazioni set stato = 'rifiutata', moderato_at = now()
      where user_id = p_user and stato in ('in_attesa', 'in_carico', 'pubblicata');
    get diagnostics k = row_count; n := n + k;
    update public.animali set stato = 'rifiutata', moderato_at = now()
      where user_id = p_user and stato in ('in_attesa', 'in_carico', 'pubblicata');
    get diagnostics k = row_count; n := n + k;
    update public.eventi set stato = 'rifiutato', moderato_at = now()
      where user_id = p_user and stato in ('in_attesa', 'pubblicato');
    get diagnostics k = row_count; n := n + k;
    update public.luoghi_proposti set stato = 'rifiutato', moderato_at = now()
      where user_id = p_user and stato in ('in_attesa', 'pubblicato');
    get diagnostics k = row_count; n := n + k;
    update public.comunicati set stato = 'rifiutato', moderato_at = now()
      where user_id = p_user and stato in ('in_attesa', 'pubblicato');
    get diagnostics k = row_count; n := n + k;
  end if;

  return jsonb_build_object('nascosti', n);
end $$;
revoke all on function public.imposta_ban(uuid, boolean, text, boolean) from public, anon, authenticated;
