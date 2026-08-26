-- Traffico: percorso reale di ogni segmento.
--
-- PERCHÉ. Gli incidenti erano attribuiti a un segmento se cadevano entro 800 m da uno dei suoi
-- 2 punti campione, senza verificare che fossero sulla STESSA strada. In un'area con decine di
-- incidenti (una città grande ne ha molti, su vie laterali e cortili) questo produceva falsi
-- allarmi: una chiusura su una strada residenziale a 150 m dal percorso marcava "Chiuso"
-- l'intera direttrice, che invece era aperta. In più, con soli 2 punti per segmento, buona
-- parte della tratta non era sorvegliata affatto: un incidente a metà tratta non generava
-- alcuna notifica.
--
-- COSA FA. Aggiunge a ogni segmento il campo `percorso`: la polilinea reale della strada
-- (un punto ogni ~100 m, da OSRM). La Edge Function attribuisce l'incidente misurando la distanza
-- da QUESTA linea, non dai punti campione. Copertura completa e niente strade vicine scambiate
-- per la nostra. Non cambia il numero di chiamate a TomTom: gli incidenti si scaricano già tutti
-- con una sola richiesta sul riquadro.
--
-- I segmenti con un solo punto (le uscite della tangenziale) non hanno percorso: restano
-- gestiti a raggio, ma stretto (vedi la EF).
--
-- SEGMENTI D'ESEMPIO — sostituisci con le direttrici della tua città (polilinee da OSRM,
-- un punto ogni ~100 m; qui bastano pochi punti fittizi per mostrare il formato).

update public.traffico set segmenti = '[{"nome":"Esempiopoli → Mezzavia","punti":[[45.001,9.001],[45.012,9.015]],"percorso":[[45.001,9.001],[45.004,9.005],[45.008,9.010],[45.012,9.015]]},{"nome":"Mezzavia → Capoluogo","punti":[[45.025,9.03],[45.032,9.038],[45.04,9.045]],"percorso":[[45.025,9.03],[45.028,9.034],[45.032,9.038],[45.036,9.042],[45.04,9.045]]}]'::jsonb where id = 'esempiopoli-capoluogo';
update public.traffico set segmenti = '[{"nome":"Capoluogo → Mezzavia","punti":[[45.04,9.045],[45.032,9.038],[45.025,9.03]],"percorso":[[45.04,9.045],[45.036,9.042],[45.032,9.038],[45.028,9.034],[45.025,9.03]]},{"nome":"Mezzavia → Esempiopoli","punti":[[45.012,9.015],[45.001,9.001]],"percorso":[[45.012,9.015],[45.008,9.010],[45.004,9.005],[45.001,9.001]]}]'::jsonb where id = 'esempiopoli-capoluogo-rit';
update public.traffico set segmenti = '[{"nome":"Esempiopoli → Borgo Esempio","punti":[[45.001,8.999],[44.98,8.97]],"percorso":[[45.001,8.999],[44.995,8.992],[44.988,8.982],[44.98,8.97]]}]'::jsonb where id = 'esempiopoli-borgo';
update public.traffico set segmenti = '[{"nome":"Borgo Esempio → Esempiopoli","punti":[[44.98,8.97],[45.001,8.999]],"percorso":[[44.98,8.97],[44.988,8.982],[44.995,8.992],[45.001,8.999]]}]'::jsonb where id = 'esempiopoli-borgo-rit';
update public.traffico set segmenti = '[{"nome":"Verso Nord","punti":[[45.0500,9.0500],[45.0600,9.0520]],"percorso":[[45.0500,9.0500],[45.0530,9.0507],[45.0565,9.0514],[45.0600,9.0520]]},{"nome":"Verso Sud","punti":[[45.0400,9.0600],[45.0300,9.0700]],"percorso":[[45.0400,9.0600],[45.0365,9.0632],[45.0330,9.0666],[45.0300,9.0700]]},{"nome":"Uscita Ovest","punti":[[45.0450,9.0550]]},{"nome":"Uscita Est","punti":[[45.0420,9.0650]]}]'::jsonb where id = 'tangenziale-capoluogo';

-- verifica:
-- select id, jsonb_array_length(segmenti) segmenti,
--        (select count(*) from jsonb_array_elements(segmenti) s where s ? 'percorso') con_percorso
--   from public.traffico order by id;
