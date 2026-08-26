-- 0046 — Fix calendario rifiuti CITTÀ (domestica): item spuri da errore di parsing.
--
-- Audit visivo del PDF ufficiale ASM ISA "Città". Nel DB la colonna più a sinistra di
-- ciascuna pagina (gennaio e luglio) aveva raccolte "extra" inesistenti nel PDF — incluse
-- due raccolte di DOMENICA (4 gen, 5 lug), impossibili. Verificato cella per cella sui PDF.
-- Aprile, maggio, agosto, dicembre risultano corretti (raccolte festive reali confermate).
-- Solo cancellazioni (la città non aveva dati mancanti). Idempotente.

delete from public.calendario c
using (values
  ('2026-01-01','carta'),          -- Capodanno: nessuna raccolta
  ('2026-01-03','organico'),       -- sab: solo vetro e lattine
  ('2026-01-04','plastica'),       -- domenica: nessuna raccolta
  ('2026-01-05','secco'),          -- lun: solo organico
  ('2026-01-07','vetro_lattine'),  -- mer: solo secco
  ('2026-07-01','carta'),          -- mer: solo secco
  ('2026-07-04','plastica'),       -- sab: solo vetro e lattine
  ('2026-07-05','secco'),          -- domenica: nessuna raccolta
  ('2026-07-07','vetro_lattine'),  -- mar: solo carta
  ('2026-07-10','vetro_lattine')   -- ven: solo organico
) as bad(data, tipo)
where c.zona = 'citta' and c.utenza = 'domestica'
  and c.data = bad.data::date and c.tipo_rifiuto = bad.tipo;
