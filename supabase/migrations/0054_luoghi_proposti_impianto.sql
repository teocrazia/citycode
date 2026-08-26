-- 0054 — Estende luoghi_proposti al tipo 'impianto' (impianti sportivi, palestre incluse).
-- Il form "Segnala un impianto" (sezione Sport) usa lo stesso flusso di società/associazioni.

alter table public.luoghi_proposti drop constraint if exists luoghi_proposti_tipo_check;
alter table public.luoghi_proposti
  add constraint luoghi_proposti_tipo_check check (tipo in ('societa','associazione','impianto'));
