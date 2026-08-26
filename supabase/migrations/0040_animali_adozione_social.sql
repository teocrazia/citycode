-- Animali: nuova categoria "adozione" + contatti social PUBBLICI (Facebook/Instagram).
-- I social sono pensati per essere mostrati nell'annuncio (a differenza di `recapito`, che resta privato).

-- 1) colonne social
alter table public.animali add column if not exists facebook  text;
alter table public.animali add column if not exists instagram text;

-- 2) i social sono PUBBLICI: dopo 0022 la select è per-colonna, quindi vanno concessi esplicitamente.
grant select (facebook, instagram) on public.animali to anon, authenticated;

-- 3) CHECK su categoria → includi 'adozione' (drop robusto del vincolo esistente + ricrea)
do $$
declare c text;
begin
  select conname into c from pg_constraint
   where conrelid = 'public.animali'::regclass and contype = 'c'
     and pg_get_constraintdef(oid) ilike '%categoria%';
  if c is not null then execute format('alter table public.animali drop constraint %I', c); end if;
end $$;
alter table public.animali
  add constraint animali_categoria_check
  check (categoria in ('scomparsi', 'ritrovati', 'adozione'));
