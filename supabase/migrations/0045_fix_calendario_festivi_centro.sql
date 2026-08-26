-- 0045 — (no-op nel template) Fix di dati reali di Vigevano.
-- Nell'app d'origine questa migration correggeva errori di parsing OCR del calendario
-- rifiuti (celle delle settimane festive spostate di un giorno) per la zona "centro",
-- utenze domestica e negozi: delete + re-insert delle celle giuste, verificate a vista
-- sui PDF ufficiali del gestore.
-- Nel template quei dati non esistono: il file resta come segnaposto per non alterare la
-- numerazione delle migration. Audita il TUO seed del calendario allo stesso modo
-- (confronto cella per cella con i PDF ufficiali, attenzione alle settimane con festivi).
select 1;
