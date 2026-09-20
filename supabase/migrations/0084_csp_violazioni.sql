-- 0085 — Raccolta delle violazioni della Content Security Policy (17/09/2026). VERIFICA-SICUREZZA S6.
--
-- La CSP parte in modalità Report-Only (public/.htaccess): il browser non blocca nulla, ma segnala
-- cosa verrebbe bloccato alla Edge Function csp-report, che lo conta qui. Dopo qualche giorno di
-- raccolta si corregge la policy e la si rende effettiva.
--
-- Una riga per coppia (direttiva, origine bloccata): niente URL completi, niente dati dell'utente.

create table if not exists public.csp_violazioni (
  direttiva   text not null,
  bloccato    text not null,
  pagina      text,
  conteggio   int not null default 1,
  prima_volta timestamptz not null default now(),
  ultima_volta timestamptz not null default now(),
  primary key (direttiva, bloccato)
);
alter table public.csp_violazioni enable row level security;
revoke all on public.csp_violazioni from anon, authenticated;

create or replace function public.csp_registra(p_direttiva text, p_bloccato text, p_pagina text) returns void
language plpgsql security definer set search_path = public as $$
begin
  -- Tetto alle righe distinte: un flusso di segnalazioni false non deve riempire il database.
  if not exists (select 1 from public.csp_violazioni where direttiva = p_direttiva and bloccato = p_bloccato)
     and (select count(*) from public.csp_violazioni) >= 500 then
    return;
  end if;
  insert into public.csp_violazioni (direttiva, bloccato, pagina)
  values (left(p_direttiva, 60), left(p_bloccato, 200), left(p_pagina, 200))
  on conflict (direttiva, bloccato) do update
    set conteggio = public.csp_violazioni.conteggio + 1, ultima_volta = now(), pagina = excluded.pagina;
end $$;
revoke all on function public.csp_registra(text, text, text) from public, anon, authenticated;
