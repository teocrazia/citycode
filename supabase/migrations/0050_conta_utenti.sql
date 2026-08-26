-- 0050 — Conteggio utenti registrati per il bot admin (/utenti).
-- Gli utenti sono account Supabase Auth (auth.users), non esposti via PostgREST: serve una
-- funzione SECURITY DEFINER che legga auth.users e la chiami la Edge Function con service_role.
-- Restituisce un JSON con totale + nuovi (7/30 gg) + iscritti alle notifiche legate all'account.

create or replace function public.conta_utenti()
returns json
language sql
security definer
set search_path = public, auth
as $$
  select json_build_object(
    'totale',   (select count(*) from auth.users),
    'ultimi7',  (select count(*) from auth.users where created_at >= now() - interval '7 days'),
    'ultimi30', (select count(*) from auth.users where created_at >= now() - interval '30 days'),
    'push',     (select count(distinct user_id) from public.push_utenti)
  );
$$;

-- Solo il service_role (Edge Function) può eseguirla: mai anon/authenticated (dato sensibile).
revoke all on function public.conta_utenti() from public;
revoke all on function public.conta_utenti() from anon;
revoke all on function public.conta_utenti() from authenticated;
grant execute on function public.conta_utenti() to service_role;
