-- Traffico: cadenze separate per incidenti e flusso, per rientrare nella quota TomTom.
--
-- PERCHÉ. Con il cron unico ogni 15 minuti si consumavano ~2.496 chiamate TomTom al giorno
-- (25 punti × 96 giri + 96 per gli incidenti) contro le 2.500 del piano gratuito: il servizio
-- viaggiava al 100% della quota, e una volta esaurita `flow()` e la lettura degli incidenti
-- falliscono in silenzio — niente notifiche per il resto della giornata, senza che nulla lo segnali.
--
-- L'IDEA. Le due chiamate non costano uguale:
--   · gli INCIDENTI (che fanno scattare le notifiche) costano UNA sola richiesta per giro,
--     qualunque sia il numero di tratte e di punti;
--   · il FLUSSO (la barra scorrevole/intenso) costa una richiesta PER OGNI punto.
-- Quindi conviene separarle: le notifiche diventano più frequenti quasi gratis, il flusso più
-- rado. Il cron passa a ogni 5 minuti (incidenti sempre) e ogni tratta rinfresca il flusso
-- secondo `flow_ogni_min`.
--
-- BILANCIO (scenario dell'app d'origine): 288 incidenti + 624 flusso sulle direttrici principali
-- (13 punti, 30 min) + 288 flusso altre (12 punti, 60 min) = ~1.200 chiamate/giorno, il 48% della
-- quota, con le notifiche 3 volte più reattive di prima. Rifai il conto con le TUE tratte.

alter table public.traffico
  add column if not exists flow_ogni_min int not null default 60,
  add column if not exists flow_agg_at   timestamptz;

comment on column public.traffico.flow_ogni_min is
  'Ogni quanti minuti rinfrescare il flusso TomTom di questa tratta (gli incidenti si leggono a ogni giro).';
comment on column public.traffico.flow_agg_at is
  'Ultimo rinfresco del flusso, per sapere quando la tratta è di nuovo "scaduta".';

-- Le direttrici principali (le più usate dai pendolari) vanno più fitte delle altre.
-- ⬅️ sostituisci con gli id delle TUE tratte principali
update public.traffico set flow_ogni_min = 30
 where id in ('esempiopoli-capoluogo','esempiopoli-capoluogo-rit');
update public.traffico set flow_ogni_min = 60
 where id not in ('esempiopoli-capoluogo','esempiopoli-capoluogo-rit');

-- verifica:
-- select id, flow_ogni_min, flow_agg_at from public.traffico order by flow_ogni_min, id;
