-- 0089 — Permessi espliciti su tutte le tabelle (21 ottobre 2026).
--
-- Dal 30 ottobre 2026 Supabase non concede più in automatico i permessi della Data API (supabase-js,
-- PostgREST, GraphQL) alle tabelle NUOVE dello schema public: senza GRANT l'app riceve «permission
-- denied». Chi crea un progetto nuovo e lancia queste migration avrebbe tutte le tabelle senza permessi.
--
-- Qui li diamo in modo esplicito, presi da quelli dell'istanza di riferimento (Vigevano.city): ad anon e
-- authenticated solo select/insert/update/delete dove servono (la sicurezza vera la fa la Row Level
-- Security di ogni tabella), al service_role tutto. Dove una migration precedente ha tolto un permesso
-- (es. segnalazioni, animali, news, messaggi) qui non viene ridato.
-- Su un progetto creato prima del 30/10 è innocua: ridà gli stessi permessi che ci sono già.
--
-- Regola per le tabelle che aggiungi tu: metti i GRANT nella stessa migration del CREATE TABLE
-- (vedi docs nel README, «Permessi delle tabelle»).

grant select, insert, update, delete on public.allerte to anon;
grant select, insert, update, delete on public.allerte to authenticated;
grant all on public.allerte to service_role;
grant select, insert, update, delete on public.allerte_iscrizioni to anon;
grant select, insert, update, delete on public.allerte_iscrizioni to authenticated;
grant all on public.allerte_iscrizioni to service_role;
grant select, insert, update, delete on public.allerte_livelli to anon;
grant select, insert, update, delete on public.allerte_livelli to authenticated;
grant all on public.allerte_livelli to service_role;
grant select, insert, update, delete on public.allerte_stato to anon;
grant select, insert, update, delete on public.allerte_stato to authenticated;
grant all on public.allerte_stato to service_role;
grant select, insert, update, delete on public.amministratori to anon;
grant select, insert, update, delete on public.amministratori to authenticated;
grant all on public.amministratori to service_role;
grant all on public.animali to service_role;
grant select, insert, update, delete on public.calendario to anon;
grant select, insert, update, delete on public.calendario to authenticated;
grant all on public.calendario to service_role;
grant select, insert, update, delete on public.carburanti to anon;
grant select, insert, update, delete on public.carburanti to authenticated;
grant all on public.carburanti to service_role;
grant select, insert, update, delete on public.centri_conferimento to anon;
grant select, insert, update, delete on public.centri_conferimento to authenticated;
grant all on public.centri_conferimento to service_role;
grant select, insert, update, delete on public.cinema_programmazione to anon;
grant select, insert, update, delete on public.cinema_programmazione to authenticated;
grant all on public.cinema_programmazione to service_role;
grant insert, update, delete on public.comunicati to anon;
grant insert, update, delete on public.comunicati to authenticated;
grant all on public.comunicati to service_role;
grant all on public.csp_violazioni to service_role;
grant select, insert, update, delete on public.e015_cache to anon;
grant select, insert, update, delete on public.e015_cache to authenticated;
grant all on public.e015_cache to service_role;
grant select, insert, update, delete on public.emergenze to anon;
grant select, insert, update, delete on public.emergenze to authenticated;
grant all on public.emergenze to service_role;
grant select, insert, update, delete on public.esposizione to anon;
grant select, insert, update, delete on public.esposizione to authenticated;
grant all on public.esposizione to service_role;
grant select, insert, update, delete on public.eventi to anon;
grant select, insert, update, delete on public.eventi to authenticated;
grant all on public.eventi to service_role;
grant select, insert, update, delete on public.farmacie_turni to anon;
grant select, insert, update, delete on public.farmacie_turni to authenticated;
grant all on public.farmacie_turni to service_role;
grant select, insert, update, delete on public.feedback to anon;
grant select, insert, update, delete on public.feedback to authenticated;
grant all on public.feedback to service_role;
grant select, insert, update, delete on public.home_prefs to anon;
grant select, insert, update, delete on public.home_prefs to authenticated;
grant all on public.home_prefs to service_role;
grant select, insert, update, delete on public.impostazioni to anon;
grant select, insert, update, delete on public.impostazioni to authenticated;
grant all on public.impostazioni to service_role;
grant all on public.invii_utenti to service_role;
grant insert, update, delete on public.luoghi_proposti to anon;
grant insert, update, delete on public.luoghi_proposti to authenticated;
grant all on public.luoghi_proposti to service_role;
grant select on public.messaggi to authenticated;
grant all on public.messaggi to service_role;
grant select, insert, update, delete on public.milano_metro to anon;
grant select, insert, update, delete on public.milano_metro to authenticated;
grant all on public.milano_metro to service_role;
grant select on public.news to anon;
grant select on public.news to authenticated;
grant all on public.news to service_role;
grant select, insert, update, delete on public.push_freno to anon;
grant select, insert, update, delete on public.push_freno to authenticated;
grant all on public.push_freno to service_role;
grant select on public.push_iscrizioni to anon;
grant select on public.push_iscrizioni to authenticated;
grant all on public.push_iscrizioni to service_role;
grant select, insert, update, delete on public.push_utenti to anon;
grant select, insert, update, delete on public.push_utenti to authenticated;
grant all on public.push_utenti to service_role;
grant select, insert, update, delete on public.ristoranti to anon;
grant select, insert, update, delete on public.ristoranti to authenticated;
grant all on public.ristoranti to service_role;
grant select, insert, update, delete on public.ristoranti_dettagli to anon;
grant select, insert, update, delete on public.ristoranti_dettagli to authenticated;
grant all on public.ristoranti_dettagli to service_role;
grant select, insert, update, delete on public.ristoranti_usage to anon;
grant select, insert, update, delete on public.ristoranti_usage to authenticated;
grant all on public.ristoranti_usage to service_role;
grant all on public.segnalazioni to service_role;
grant select, insert, update, delete on public.storia_articoli to anon;
grant select, insert, update, delete on public.storia_articoli to authenticated;
grant all on public.storia_articoli to service_role;
grant select, insert, update, delete on public.storia_updates to anon;
grant select, insert, update, delete on public.storia_updates to authenticated;
grant all on public.storia_updates to service_role;
grant select, insert, update, delete on public.tipi_rifiuto to anon;
grant select, insert, update, delete on public.tipi_rifiuto to authenticated;
grant all on public.tipi_rifiuto to service_role;
grant select, insert, update, delete on public.traffico to anon;
grant select, insert, update, delete on public.traffico to authenticated;
grant all on public.traffico to service_role;
grant select, insert, update, delete on public.traffico_citta to anon;
grant select, insert, update, delete on public.traffico_citta to authenticated;
grant all on public.traffico_citta to service_role;
grant select, insert, update, delete on public.traffico_consumo to anon;
grant select, insert, update, delete on public.traffico_consumo to authenticated;
grant all on public.traffico_consumo to service_role;
grant select on public.traffico_iscrizioni to anon;
grant select on public.traffico_iscrizioni to authenticated;
grant all on public.traffico_iscrizioni to service_role;
grant select, insert, update, delete on public.treni_corse to anon;
grant select, insert, update, delete on public.treni_corse to authenticated;
grant all on public.treni_corse to service_role;
grant select, insert, update, delete on public.treni_date to anon;
grant select, insert, update, delete on public.treni_date to authenticated;
grant all on public.treni_date to service_role;
grant select, insert, update, delete on public.treni_fermate to anon;
grant select, insert, update, delete on public.treni_fermate to authenticated;
grant all on public.treni_fermate to service_role;
grant select, insert, update, delete on public.treni_iscrizioni to anon;
grant select, insert, update, delete on public.treni_iscrizioni to authenticated;
grant all on public.treni_iscrizioni to service_role;
grant select, insert, update, delete on public.treni_meta to anon;
grant select, insert, update, delete on public.treni_meta to authenticated;
grant all on public.treni_meta to service_role;
grant select, insert, update, delete on public.treni_realtime to anon;
grant select, insert, update, delete on public.treni_realtime to authenticated;
grant all on public.treni_realtime to service_role;
grant select, insert, update, delete on public.utenti_stato to anon;
grant select, insert, update, delete on public.utenti_stato to authenticated;
grant all on public.utenti_stato to service_role;
grant select, insert, update, delete on public.vie to anon;
grant select, insert, update, delete on public.vie to authenticated;
grant all on public.vie to service_role;
grant select, insert, update, delete on public.zone_geo to anon;
grant select, insert, update, delete on public.zone_geo to authenticated;
grant all on public.zone_geo to service_role;
