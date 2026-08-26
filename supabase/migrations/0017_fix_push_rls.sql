-- Vigevano.city — FIX RLS iscrizioni push. Sintomo: la campanella del traffico e il toggle
-- promemoria rifiuti davano "violates row-level security policy" (codice 42501) sull'upsert.
-- Cause: (a) su traffico_iscrizioni mancava la policy UPDATE (l'upsert = INSERT…ON CONFLICT DO
-- UPDATE la richiede), (b) le policy/grant non risultavano effettive per il ruolo anon.
-- Qui ricreiamo policy E grant in modo esplicito e idempotente per entrambe le tabelle.

-- ---- push_iscrizioni (promemoria rifiuti) ----
alter table public.push_iscrizioni enable row level security;
grant insert, update, delete on public.push_iscrizioni to anon, authenticated;
drop policy if exists "push insert" on public.push_iscrizioni;
create policy "push insert" on public.push_iscrizioni for insert to anon, authenticated with check (true);
drop policy if exists "push update" on public.push_iscrizioni;
create policy "push update" on public.push_iscrizioni for update to anon, authenticated using (true) with check (true);
drop policy if exists "push delete" on public.push_iscrizioni;
create policy "push delete" on public.push_iscrizioni for delete to anon, authenticated using (true);

-- ---- traffico_iscrizioni (campanella traffico) ----
alter table public.traffico_iscrizioni enable row level security;
grant insert, update, delete on public.traffico_iscrizioni to anon, authenticated;
drop policy if exists "traffico isc insert" on public.traffico_iscrizioni;
create policy "traffico isc insert" on public.traffico_iscrizioni for insert to anon, authenticated with check (true);
drop policy if exists "traffico isc update" on public.traffico_iscrizioni;  -- mancava
create policy "traffico isc update" on public.traffico_iscrizioni for update to anon, authenticated using (true) with check (true);
drop policy if exists "traffico isc delete" on public.traffico_iscrizioni;
create policy "traffico isc delete" on public.traffico_iscrizioni for delete to anon, authenticated using (true);
