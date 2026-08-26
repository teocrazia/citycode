-- 0043 — Fasce orarie per le notifiche traffico.
-- L'utente sceglie in quali fasce della giornata vuole ricevere gli avvisi traffico.
-- fasce = array di id fascia ("7-10","10-14","14-17","17-20","notte").
-- NULL o array vuoto = TUTTE le fasce (retrocompatibile con le iscrizioni esistenti).

alter table public.traffico_iscrizioni add column if not exists fasce text[];
