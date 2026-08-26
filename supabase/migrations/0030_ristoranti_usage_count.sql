-- Vigevano.city — Ristoranti: la funzione contatore ora ritorna il CONTEGGIO di oggi
-- (non più un semplice booleano), così la Edge Function ristoranti-dettaglio può mandare
-- un avviso Telegram quando il consumo Google tocca le soglie (pre-allerta + tetto).
-- Convenzione: valore POSITIVO = chiamata consentita e contata (è il nuovo conteggio);
--              valore NEGATIVO (= -conteggio) = tetto già raggiunto, NON incrementa.

-- NB: cambia il tipo di ritorno (boolean→int) → serve DROP prima (create-or-replace non basta).
drop function if exists public.ristoranti_bump_usage(int);

create function public.ristoranti_bump_usage(p_cap int)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare v_count int;
begin
  select chiamate into v_count from public.ristoranti_usage where giorno = current_date for update;
  if v_count is null then
    insert into public.ristoranti_usage (giorno, chiamate) values (current_date, 1)
    on conflict (giorno) do update set chiamate = ristoranti_usage.chiamate + 1
    returning chiamate into v_count;
    return v_count;                      -- 1
  end if;
  if v_count >= p_cap then
    return -v_count;                     -- tetto raggiunto: bloccato (negativo)
  end if;
  update public.ristoranti_usage set chiamate = v_count + 1 where giorno = current_date
    returning chiamate into v_count;
  return v_count;
end;
$$;
