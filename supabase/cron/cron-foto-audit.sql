-- Schedula il guardiano del peso delle foto su Storage (EF `foto-audit`).
--
--   • foto-audit         → ogni lunedì. TACE se va tutto bene: parla solo se trova foto sopra
--                          soglia (600 KB) o se il controllo stesso fallisce. Un "va tutto bene"
--                          settimanale verrebbe ignorato dopo un mese.
--   • foto-audit-recap   → il 1° di ogni mese, con ?recap=1: manda comunque il riepilogo
--                          (quanti file, quanti MB per bucket), così si conferma che il
--                          guardiano è vivo e non è morto in silenzio.
--
-- Serve a intercettare le foto che sfuggono alla compressione del browser: succede quando il
-- file non è decodificabile e l'app carica l'originale pur di non bloccare l'invio della
-- segnalazione. Il 21/07/2026 è passata così una foto da 4,3 MB e ce ne siamo accorti solo
-- controllando l'egress a mano un mese dopo.
--
-- La correzione NON è automatica: quando arriva l'avviso si lancia a mano, da terminale,
-- `python3 scripts/ricomprimi-foto.py --apply` (riscrive i file originali: non deve partire da sé).
--
-- Riusa il MOD_SECRET da un cron esistente. Esegui nel SQL Editor di Supabase.

do $$
declare
  v_secret text;
  v_base   text := 'https://<PROJECT_REF>.supabase.co/functions/v1/';
begin
  select coalesce(
           (regexp_match(command, '''x-mod-secret''\s*,\s*''([^'']+)'''))[1],
           (regexp_match(command, '"x-mod-secret"\s*:\s*"([^"]+)"'))[1]
         )
    into v_secret
  from cron.job
  where command like '%x-mod-secret%'
  limit 1;

  if v_secret is null then
    raise exception 'MOD_SECRET non trovato nei cron esistenti — passamelo e te lo metto a mano';
  end if;

  if exists (select 1 from cron.job where jobname = 'foto-audit') then
    perform cron.unschedule('foto-audit');
  end if;
  if exists (select 1 from cron.job where jobname = 'foto-audit-recap') then
    perform cron.unschedule('foto-audit-recap');
  end if;

  -- Lunedì 05:30 UTC = 07:30 in Italia d'estate: l'avviso arriva a inizio settimana, non di notte.
  perform cron.schedule(
    'foto-audit', '30 5 * * 1',
    format('select net.http_post(url:=%L, headers:=jsonb_build_object(''Content-Type'',''application/json'',''x-mod-secret'',%L), body:=''{}''::jsonb);',
           v_base || 'foto-audit', v_secret));

  -- Primo giorno del mese, stessa ora: riepilogo completo anche quando è tutto a posto.
  perform cron.schedule(
    'foto-audit-recap', '30 5 1 * *',
    format('select net.http_post(url:=%L, headers:=jsonb_build_object(''Content-Type'',''application/json'',''x-mod-secret'',%L), body:=''{}''::jsonb);',
           v_base || 'foto-audit?recap=1', v_secret));

  raise notice 'Cron foto-audit (settimanale, silenzioso se ok) e foto-audit-recap (mensile) schedulati.';
end $$;

-- verifica:
-- select jobname, schedule, active from cron.job where jobname like 'foto-audit%';
