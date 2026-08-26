-- Vigevano.city — Segnalazioni: due nuove categorie.
--   oggetti_ritrovati = oggetti smarriti/ritrovati in giro per la città
--   altro             = catch-all per ciò che non rientra nelle altre categorie
-- Il vincolo CHECK sulla colonna `categoria` (0002) va aggiornato per accettarle.
-- Trova e rimuove il vecchio CHECK qualunque sia il nome auto-generato, poi ne crea uno nuovo.

do $$
declare c record;
begin
  for c in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace ns on ns.oid = rel.relnamespace
    where ns.nspname = 'public' and rel.relname = 'segnalazioni' and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%buche%'
  loop
    execute format('alter table public.segnalazioni drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.segnalazioni add constraint segnalazioni_categoria_check
  check (categoria in ('buche','perdite','incidenti','furti','rifiuti','oggetti_ritrovati','altro'));
