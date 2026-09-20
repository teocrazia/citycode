-- 0086 — Le notizie con una data scadono da sole (20/09/2026).
--
-- Segnalato dai lettori: gli avvisi restano in elenco anche dopo il giorno di cui parlano
-- («Convocazione della commissione di giovedì 17», «Urlo Festival 17-20 settembre», «iscrizioni
-- dal 14»). La cronaca invece va tenuta: non scade.
--
-- `scade_il` è l'ultimo giorno in cui la notizia serve ancora, estratto da Gemini insieme al
-- riassunto (news-fetch). NULL = non scade, come prima. L'app nasconde quelle con scade_il passato.

alter table public.news add column if not exists scade_il date;
comment on column public.news.scade_il is
  'Ultimo giorno utile della notizia (evento o scadenza); NULL = notizia senza data, non scade.';

create index if not exists news_scadenza on public.news (stato, scade_il);

-- Pulizia dei permessi: la tabella è in sola lettura pubblica (policy «news public read»), ma i
-- grant lasciavano anon e authenticated con insert/update/delete. Le policy li bloccano già;
-- toglierli è la stessa cura fatta su segnalazioni e animali nella 0080.
revoke insert, update, delete, truncate, references on public.news from anon, authenticated;
