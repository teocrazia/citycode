-- 0075 — Stato delle metropolitane di Milano (cache).
--
-- PERCHÉ NON L'API. L'E015 «Stato Linee Metropolitane 2.0» è stata respinta da ATM (concessione
-- discrezionale, verificato con loro). Lo stesso dato è però pubblicato in chiaro sulla home di
-- atm.it, resa lato server: una tabella con una riga per linea e sotto i messaggi di dettaglio.
-- Si legge quella, una volta ogni mezz'ora, e si tiene qui.
--
-- La cache non è un dettaglio: senza, ogni apertura dell'app sarebbe una richiesta ad ATM. Così
-- invece il sito lo interroga solo la nostra Edge Function — 48 letture al giorno in tutto — e i
-- cittadini leggono il nostro database. È lo stesso principio della componente di caching che le
-- Linee Guida E015 impongono (§3.2.1), applicato a una fonte che E015 non è.

create table if not exists public.milano_metro (
  linea         text primary key,          -- M1, M2, M3, M4, M5
  stato         text not null,             -- "Regolare", "Rallentata", "Tratta sospesa", …
  messaggio     text,                      -- il dettaglio che ATM pubblica per quella linea
  aggiornato_at timestamptz not null default now()
);

alter table public.milano_metro enable row level security;

-- Lettura pubblica: è un dato di servizio, uguale per tutti. Scrittura solo service_role (la EF).
drop policy if exists "milano_metro public read" on public.milano_metro;
create policy "milano_metro public read" on public.milano_metro for select using (true);

-- NB: si era previsto di salvare anche la frase di sintesi del banner ATM in `impostazioni`
-- (chiave 'milano_metro_avviso'), ma quell'endpoint è dietro Akamai e rifiuta chi non si presenta
-- come browser: si è rinunciato. I messaggi per linea, che stanno qui, dicono già tutto.

-- VERIFICA dopo l'esecuzione (chiave pubblica):
--   curl '<url>/rest/v1/milano_metro?select=*&order=linea' -H 'apikey: <anon>'
-- e, dopo il primo giro della Edge Function, devono esserci 5 righe con `aggiornato_at` di oggi.
