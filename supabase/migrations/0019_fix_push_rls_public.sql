-- Vigevano.city — FIX RLS push, versione definitiva. La 0017 (policy "to anon, authenticated")
-- non bastava: la anon key del progetto è nel NUOVO formato `sb_publishable_…`, il cui ruolo
-- potrebbe non essere esattamente anon/authenticated → le policy con clausola `to` non lo coprono.
-- Qui le policy NON specificano il ruolo (= PUBLIC, qualsiasi ruolo) e i grant vanno anche a public.

-- ---- traffico_iscrizioni (campanella traffico) ----
alter table public.traffico_iscrizioni enable row level security;
grant insert, update, delete on public.traffico_iscrizioni to anon, authenticated;
drop policy if exists "traffico isc insert" on public.traffico_iscrizioni;
drop policy if exists "traffico isc update" on public.traffico_iscrizioni;
drop policy if exists "traffico isc delete" on public.traffico_iscrizioni;
create policy "traffico isc insert" on public.traffico_iscrizioni for insert with check (true);
create policy "traffico isc update" on public.traffico_iscrizioni for update using (true) with check (true);
create policy "traffico isc delete" on public.traffico_iscrizioni for delete using (true);

-- ---- push_iscrizioni (promemoria rifiuti) ----
alter table public.push_iscrizioni enable row level security;
grant insert, update, delete on public.push_iscrizioni to anon, authenticated;
drop policy if exists "push insert" on public.push_iscrizioni;
drop policy if exists "push update" on public.push_iscrizioni;
drop policy if exists "push delete" on public.push_iscrizioni;
create policy "push insert" on public.push_iscrizioni for insert with check (true);
create policy "push update" on public.push_iscrizioni for update using (true) with check (true);
create policy "push delete" on public.push_iscrizioni for delete using (true);
