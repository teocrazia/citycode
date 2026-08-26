-- Traffico: contatore del consumo TomTom, per accorgersi in tempo se ci si avvicina alla quota.
--
-- PERCHÉ. TomTom non espone da API quante richieste abbiamo speso: l'unico modo di saperlo senza
-- guardare a mano il dashboard è contarle noi, che sappiamo esattamente quante ne facciamo.
-- Serve perché a quota esaurita `flow()` e la lettura degli incidenti falliscono in SILENZIO:
-- l'app continua a girare, le tratte restano all'ultimo valore noto e non parte più nessuna
-- notifica, senza che niente lo segnali. È successo di arrivare al 100% della quota senza
-- accorgersene.
--
-- Il giorno è in UTC perché è così che i piani TomTom azzerano il contatore, anche se il
-- riepilogo su Telegram arriva la sera ora italiana.

create table if not exists public.traffico_consumo (
  giorno             date primary key default (now() at time zone 'utc')::date,
  giri               int  not null default 0,
  chiamate_flow      int  not null default 0,
  chiamate_incidenti int  not null default 0,
  aggiornato_at      timestamptz not null default now()
);

alter table public.traffico_consumo enable row level security;
-- Sola lettura pubblica: è un dato di servizio, nessun contenuto personale. Scrive solo la
-- Edge Function con la service role.
drop policy if exists "consumo_read" on public.traffico_consumo;
create policy "consumo_read" on public.traffico_consumo for select using (true);

-- Incremento atomico: il cron gira ogni 5 minuti e un read-modify-write dalla Edge Function
-- perderebbe conteggi se due giri si accavallassero.
create or replace function public.traffico_conta(p_flow int, p_incidenti int)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.traffico_consumo (giorno, giri, chiamate_flow, chiamate_incidenti, aggiornato_at)
  values ((now() at time zone 'utc')::date, 1, p_flow, p_incidenti, now())
  on conflict (giorno) do update set
    giri               = traffico_consumo.giri + 1,
    chiamate_flow      = traffico_consumo.chiamate_flow + excluded.chiamate_flow,
    chiamate_incidenti = traffico_consumo.chiamate_incidenti + excluded.chiamate_incidenti,
    aggiornato_at      = now();
$$;

grant execute on function public.traffico_conta(int, int) to service_role;

-- Tiene solo un paio di mesi: è un dato operativo, non uno storico da conservare.
delete from public.traffico_consumo where giorno < (now() at time zone 'utc')::date - 60;

-- verifica:
-- select * from public.traffico_consumo order by giorno desc limit 7;
