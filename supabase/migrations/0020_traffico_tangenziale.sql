-- Vigevano.city — Traffico: tangenziale della città grande vicina. Una tratta con 4 segmenti:
-- direzione Nord, direzione Sud e lo stato di due uscite. Una tangenziale è a carreggiate
-- separate → TomTom dà dati direzionali. I punti vanno presi sulla carreggiata (FRC0) e
-- verificati su TomTom. Le uscite hanno UN solo punto (gestite a raggio dalla Edge Function).

-- SEGMENTI D'ESEMPIO — sostituisci con la tangenziale/direttrice della tua città
insert into public.traffico (id, nome, ordine, segmenti) values
  ('tangenziale-capoluogo','Tangenziale del Capoluogo',10,
   '[{"nome": "Verso Nord", "punti": [[45.0500, 9.0500], [45.0600, 9.0520]]}, {"nome": "Verso Sud", "punti": [[45.0400, 9.0600], [45.0300, 9.0700]]}, {"nome": "Uscita Ovest", "punti": [[45.0450, 9.0550]]}, {"nome": "Uscita Est", "punti": [[45.0420, 9.0650]]}]'::jsonb)
on conflict (id) do update set nome = excluded.nome, ordine = excluded.ordine, segmenti = excluded.segmenti;
