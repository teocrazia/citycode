-- 0047 — (no-op nel template) Fix di dati reali di Vigevano.
-- Nell'app d'origine questa migration correggeva le ultime celle festive errate del
-- calendario rifiuti per l'utenza bar/ristoranti della zona "centro" (PDF a 2 colonne,
-- verificato a zoom cella per cella): delete + re-insert delle celle giuste.
-- Nel template quei dati non esistono: il file resta come segnaposto per non alterare la
-- numerazione delle migration.
select 1;
