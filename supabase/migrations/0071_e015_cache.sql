-- Componente di caching per i servizi E015 — richiesta dalle Linee Guida (§3.2.1).
--
-- PERCHÉ. Le Linee Guida E015 prescrivono che fra i servizi E015 e l'applicazione fruibile dagli
-- utenti finali ci sia una componente che invoca le API **periodicamente**, memorizza i dati e li
-- ripropone all'app. Serve a evitare che ogni azione del singolo utente si traduca in una nuova
-- invocazione: traffico inutile, replicato e potenzialmente dannoso per i Service Provider.
--
-- STATO PRIMA DI QUESTA MIGRATION. Tre integrazioni erano già conformi perché passano da un cron
-- che scrive su tabelle nostre (Allerte, Eventi a Vigevano, Trenord). Due invece chiamavano l'API
-- E015 **a ogni richiesta dell'utente**: `infoaria` (a ogni apertura di Protezione Civile) e
-- `colonnine-ricaricaev` (a ogni apertura della mappa). `rem` era sulla stessa strada, ma non
-- essendo ancora esposta in UI non ha mai generato traffico.
--
-- COME FUNZIONA. Una riga per servizio con l'ultima risposta utile. La Edge Function ha due modi:
--   · con `x-mod-secret` (solo il cron) → interroga E015 e aggiorna la riga;
--   · senza (l'app) → legge la riga e non tocca E015.
-- Così il numero di chiamate al Service Provider dipende dalla cadenza del cron, non da quanti
-- cittadini aprono l'app.
--
-- ⚠️ La cadenza di ogni cron va allineata alla «Frequenza di aggiornamento» dichiarata nel
-- descrittore del rispettivo servizio (foglio «Funz., interfaccia e data model»).

create table if not exists public.e015_cache (
  servizio      text primary key,
  dati          jsonb not null,
  aggiornato_at timestamptz not null default now()
);

comment on table public.e015_cache is
  'Componente di caching E015 (Linee Guida §3.2.1): ultima risposta di ogni servizio, aggiornata da cron. L''app legge da qui, mai direttamente dalle API E015.';

alter table public.e015_cache enable row level security;
-- Lettura pubblica: sono dati già destinati ai cittadini. Scrive solo la EF con la service role.
drop policy if exists "e015_cache_read" on public.e015_cache;
create policy "e015_cache_read" on public.e015_cache for select using (true);

-- verifica:
-- select servizio, aggiornato_at, jsonb_typeof(dati) from public.e015_cache order by servizio;
