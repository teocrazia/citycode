-- Allerte di Protezione Civile — dati ufficiali dall'API E015 di Regione Lombardia.
--
-- Una riga per RISCHIO (idrogeologico, idraulico, temporali, vento forte, neve, incendi boschivi).
-- Le valanghe non riguardano Vigevano (l'API non restituisce dati): semplicemente non compaiono.
--
-- Nota: `data_emissione` resta una STRINGA nel formato dell'API ("dd/mm/yyyy hh:mm"): la policy E015
-- impone di mostrare i Dati così come forniti da Regione Lombardia, senza manipolarli.
--
-- Alimentata dalla Edge Function `allerte-fetch` (cron). Lettura pubblica, scrittura solo service role.

create table if not exists public.allerte (
  codice_rischio          int primary key,   -- 9,10,7,8 idro-meteo · 2 neve · 3 incendi boschivi
  ordinamento             int  not null default 0,
  label                   text not null,     -- nome del rischio COME LO MANDA L'API
  zona_codice             text not null,     -- CD_ZONA (es. "911")
  zona_sigla              text not null,     -- DS_ZONA (es. "IM-12") — varia col rischio
  zona_nome               text not null,     -- DN_ZONA (es. "Bassa Pianura Occidentale")
  giorno_oggi             date not null,
  livello_oggi            int  not null,     -- -1 nessuna previsione · 0 verde · 1 giallo · 2 arancione · 3 rosso
  giorno_domani           date not null,
  livello_domani          int  not null,
  data_emissione          text,              -- previsione, "dd/mm/yyyy hh:mm"
  data_emissione_allerta  text,              -- valorizzata solo se c'è un documento di allerta
  link_avviso             text,              -- documento di allertamento (scade al rientro in verde)
  link_allertalom         text,
  aggiornato_at           timestamptz not null default now()
);

-- Legenda dei livelli, come restituita da `allLivelliAllertamento` (le linee guida ne impongono la
-- visualizzazione: codice, denominazione e colore ufficiale).
create table if not exists public.allerte_livelli (
  codice        int  primary key,  -- -1, 0, 1, 2, 3
  denominazione text not null,     -- "Codice Giallo"
  colore        text not null,     -- esadecimale senza "#", es. "F3E600"
  ordinamento   int  not null default 0
);

alter table public.allerte           enable row level security;
alter table public.allerte_livelli   enable row level security;

drop policy if exists "allerte_read" on public.allerte;
create policy "allerte_read" on public.allerte for select using (true);

drop policy if exists "allerte_livelli_read" on public.allerte_livelli;
create policy "allerte_livelli_read" on public.allerte_livelli for select using (true);
