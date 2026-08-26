-- 0049 — Livello degli avvisi: emergenza (rosso + sirena) vs avviso pubblico (verde).
-- Se non hai ancora lanciato la 0048, lancia prima quella (crea la tabella emergenze).

alter table public.emergenze add column if not exists livello text not null default 'emergenza';

-- valori ammessi: 'emergenza' (grave) | 'avviso' (pubblica utilità)
alter table public.emergenze drop constraint if exists emergenze_livello_chk;
alter table public.emergenze add constraint emergenze_livello_chk
  check (livello in ('emergenza', 'avviso'));

grant select (livello) on public.emergenze to anon, authenticated;
