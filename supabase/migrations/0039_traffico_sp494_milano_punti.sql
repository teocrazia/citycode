-- FIX traffico: un endpoint fuori strada attribuisce alla tratta incidenti di UN'ALTRA strada.
-- Nell'app d'origine l'ultimo punto del segmento verso la città grande cadeva su una
-- tangenziale vicina, non sulla provinciale monitorata: il segmento misurava la tangenziale
-- e notificava "Chiuso" per chiusure che non riguardavano la tratta.
--
-- Correzione: punti realmente sulla carreggiata della strada monitorata (verificali su TomTom),
-- sia per l'andata sia per il ritorno. Lo stato si ricalcola al prossimo giro del cron `traffico`.
--
-- SEGMENTI D'ESEMPIO — sostituisci con le direttrici della tua città

update public.traffico
set segmenti = '[
  {"nome":"Esempiopoli → Mezzavia","punti":[[45.001,9.001],[45.012,9.015]]},
  {"nome":"Mezzavia → Capoluogo","punti":[[45.025,9.03],[45.032,9.038],[45.04,9.045]]}
]'::jsonb
where nome = 'SP1 → Capoluogo';

update public.traffico
set segmenti = '[
  {"nome":"Capoluogo → Mezzavia","punti":[[45.04,9.045],[45.032,9.038],[45.025,9.03]]},
  {"nome":"Mezzavia → Esempiopoli","punti":[[45.012,9.015],[45.001,9.001]]}
]'::jsonb
where nome = 'SP1 → Esempiopoli (dal Capoluogo)';
