-- Traffico: la direttrice principale si ferma alle porte della città grande.
--
-- Nell'app d'origine l'ultimo segmento arrivava fin dentro il centro urbano della città di
-- destinazione. Su quel tratto urbano le chiusure sono frequenti e ordinarie (cantieri, eventi,
-- mercati) e non dicono niente di utile a chi deve decidere se mettersi in strada: la tratta
-- finiva per risultare "Chiusa" per motivi che riguardano solo la viabilità interna della città
-- di destinazione. Soluzione: fermare il segmento al punto in cui si arriva in città.
--
-- Aggiornati sia i punti di rilevazione del flusso sia la polilinea usata per attribuire gli
-- incidenti (0066), in entrambe le direzioni.
--
-- SEGMENTI D'ESEMPIO — sostituisci con le direttrici della tua città

update public.traffico set segmenti = '[{"nome":"Esempiopoli → Mezzavia","punti":[[45.001,9.001],[45.012,9.015]],"percorso":[[45.001,9.001],[45.004,9.005],[45.008,9.010],[45.012,9.015]]},{"nome":"Mezzavia → Capoluogo","punti":[[45.025,9.03],[45.032,9.038],[45.037,9.042]],"percorso":[[45.025,9.03],[45.028,9.034],[45.032,9.038],[45.037,9.042]]}]'::jsonb where id = 'esempiopoli-capoluogo';

update public.traffico set segmenti = '[{"nome":"Capoluogo → Mezzavia","punti":[[45.037,9.042],[45.032,9.038],[45.025,9.03]],"percorso":[[45.037,9.042],[45.032,9.038],[45.028,9.034],[45.025,9.03]]},{"nome":"Mezzavia → Esempiopoli","punti":[[45.012,9.015],[45.001,9.001]],"percorso":[[45.012,9.015],[45.008,9.010],[45.004,9.005],[45.001,9.001]]}]'::jsonb where id = 'esempiopoli-capoluogo-rit';
