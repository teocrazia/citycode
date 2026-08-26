-- 0044 — Fix calendario rifiuti: rimuove la "carta" erronea del 30/06/2026 in CENTRO.
--
-- Causa: l'OCR del PDF ufficiale ASM ISA aveva letto "carta+secco" il 30/06 (martedì),
-- ma il calendario ufficiale per il centro indica SOLO secco (bar: secco+organico).
-- La carta in centro è il VENERDÌ. Verificato sui 3 PDF del Comune (domestica/negozi/bar).
-- Cancella esattamente 3 righe (domestica, negozi, bar_ristoranti). Idempotente.

delete from public.calendario
where data = '2026-06-30'
  and zona = 'centro'
  and tipo_rifiuto = 'carta';
