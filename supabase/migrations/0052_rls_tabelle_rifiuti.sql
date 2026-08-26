-- 0052 — SICUREZZA: abilita RLS sulle tabelle "rifiuti" (dati statici da seed) che ne erano prive.
-- Falla: con la publishable/anon key (presente nel bundle JS) erano possibili UPDATE e DELETE
-- anonimi (HTTP 204) su calendario, vie, zone_geo, ecc. → chiunque poteva alterare/cancellare il
-- calendario rifiuti, l'elenco vie, le zone. (L'INSERT era già bloccato per mancanza di grant.)
-- Fix: RLS ON + sola LETTURA pubblica. Scritture consentite solo al service_role (bypassa RLS):
-- le Edge Function e il seed continuano a funzionare; l'app le legge senza problemi.

do $$
declare t text;
begin
  foreach t in array array[
    'calendario','centri_conferimento','esposizione','impostazioni','tipi_rifiuto','vie','zone_geo'
  ] loop
    if to_regclass('public.' || t) is not null then
      execute format('alter table public.%I enable row level security', t);
      execute format('drop policy if exists "%s public read" on public.%I', t, t);
      execute format('create policy "%s public read" on public.%I for select using (true)', t, t);
    end if;
  end loop;
end $$;
