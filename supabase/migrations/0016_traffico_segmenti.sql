-- Vigevano.city — Traffico: passaggio da "punti" a "segmenti" così da capire IN QUALE TRATTO
-- c'è il rallentamento (es. Esempiopoli→Mezzavia vs Mezzavia→Capoluogo). Ogni tratta ha
-- più segmenti nominati, ognuno con i propri punti di query sulla carreggiata; la Edge Function
-- calcola lo stato di ogni segmento (→ barra di stato in app) e lo stato complessivo = peggiore.

alter table public.traffico add column if not exists segmenti jsonb;        -- def: [{nome, punti:[[lat,lng]]}]
alter table public.traffico add column if not exists stato_segmenti jsonb;  -- calcolato: [{nome, livello, descrizione}]

-- la colonna vecchia "punti" (NOT NULL) non serve più: va rimossa PRIMA dell'upsert,
-- altrimenti l'INSERT ... ON CONFLICT fallirebbe sul vincolo NOT NULL di punti.
alter table public.traffico drop column if exists punti;

-- nomi + segmenti (punti su strada via OSRM). Upsert: aggiorna le righe esistenti.
-- SEGMENTI D'ESEMPIO — sostituisci con le direttrici della tua città
insert into public.traffico (id, nome, ordine, segmenti) values
  ('esempiopoli-capoluogo','SP1 → Capoluogo',0,'[{"nome": "Esempiopoli → Mezzavia", "punti": [[45.001, 9.001], [45.012, 9.015]]}, {"nome": "Mezzavia → Capoluogo", "punti": [[45.025, 9.03], [45.04, 9.045]]}]'::jsonb),
  ('esempiopoli-borgo','Verso Borgo Esempio',1,'[{"nome": "Esempiopoli → Borgo Esempio", "punti": [[45.001, 8.999], [44.98, 8.97]]}]'::jsonb)
on conflict (id) do update set nome = excluded.nome, ordine = excluded.ordine, segmenti = excluded.segmenti;
