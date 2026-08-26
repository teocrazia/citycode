-- Vigevano.city — Traffico: aggiunge il senso di RITORNO (verso la propria città) per ogni tratta, così
-- si monitora andata + ritorno. I segmenti del ritorno sono quelli dell'andata invertiti (stesso
-- asfalto, stessi punti): la Edge Function interroga ogni punto UNA volta sola (memoizzato), quindi
-- nessuna chiamata TomTom in più. NB: su strade a carreggiata unica andata e ritorno mostreranno lo
-- stesso stato (è la stessa strada); differiscono dove la carreggiata è separata (avvicinamento alle città maggiori).

-- riordino andata (numeri pari) per affiancare ogni andata al suo ritorno
-- SEGMENTI D'ESEMPIO — sostituisci con le direttrici della tua città
update public.traffico set ordine=0 where id='esempiopoli-capoluogo';
update public.traffico set ordine=2 where id='esempiopoli-borgo';

insert into public.traffico (id, nome, ordine, segmenti) values
  ('esempiopoli-capoluogo-rit','SP1 → Esempiopoli (dal Capoluogo)',1,'[{"nome": "Capoluogo → Mezzavia", "punti": [[45.025, 9.03], [45.04, 9.045]]}, {"nome": "Mezzavia → Esempiopoli", "punti": [[45.001, 9.001], [45.012, 9.015]]}]'::jsonb),
  ('esempiopoli-borgo-rit','Da Borgo Esempio → Esempiopoli',3,'[{"nome": "Borgo Esempio → Esempiopoli", "punti": [[45.001, 8.999], [44.98, 8.97]]}]'::jsonb)
on conflict (id) do update set nome = excluded.nome, ordine = excluded.ordine, segmenti = excluded.segmenti;
