-- 0080 — Correzioni di sicurezza sugli invii degli utenti (15 settembre 2026).
-- Da docs/VERIFICA-SICUREZZA-2026-09-15.md: S2, N2, N3, N4 e S5 (limiti per account).
-- S1 e N1 si correggono nelle Edge Function (chiudi-annuncio, elimina-miei-dati).

-- ---------------------------------------------------------------------------------------------
-- N4 — In inserimento l'utente scrive solo i campi del modulo, non quelli del moderatore.
-- Prima poteva valorizzare moderato_at, risposta, sollecitato_at, limbo_*: la stessa radice di S1.
-- Il trigger controlla_invio continua a poter scrivere limbo_* (i permessi di colonna valgono per
-- le colonne indicate nell'INSERT, non per quelle cambiate da un trigger).
-- ---------------------------------------------------------------------------------------------
revoke insert, update, delete on public.segnalazioni from anon, authenticated;
revoke insert, update, delete on public.animali from anon, authenticated;
grant insert (user_id, categoria, descrizione, lat, lon, via, nome, recapito, facebook, instagram, foto_path, stato)
  on public.segnalazioni to authenticated;
grant insert (user_id, categoria, specie, descrizione, lat, lon, via, nome, recapito, facebook, instagram, foto_path, stato)
  on public.animali to authenticated;

-- ---------------------------------------------------------------------------------------------
-- S2 — La foto di un invio deve stare nella cartella del suo autore.
-- Prima si poteva indicare il percorso della foto di un'altra persona: al rifiuto il server la
-- cancellava. Con la policy di upload qui sotto nessuno può scrivere nella cartella altrui, quindi
-- il prefisso <user_id>/ basta a garantire che il file sia suo.
-- ---------------------------------------------------------------------------------------------
create or replace function public.controlla_foto_autore() returns trigger
language plpgsql set search_path = public as $$
begin
  if NEW.foto_path is not null and (
       NEW.user_id is null
       or NEW.foto_path not like NEW.user_id::text || '/%'
       or NEW.foto_path like '%..%'
       or position('/' in substr(NEW.foto_path, length(NEW.user_id::text) + 2)) > 0
     ) then
    raise exception 'Foto non valida: carica di nuovo l''immagine.' using hint = 'foto_non_valida';
  end if;
  return NEW;
end $$;

drop trigger if exists trg_controlla_foto_autore on public.segnalazioni;
create trigger trg_controlla_foto_autore before insert on public.segnalazioni
  for each row execute function public.controlla_foto_autore();
drop trigger if exists trg_controlla_foto_autore on public.animali;
create trigger trg_controlla_foto_autore before insert on public.animali
  for each row execute function public.controlla_foto_autore();

-- Upload solo nella propria cartella (<user_id>/file) dei tre bucket degli utenti.
drop policy if exists "segn foto upload" on storage.objects;
create policy "segn foto upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'segnalazioni' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "animali foto upload" on storage.objects;
create policy "animali foto upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'animali' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "eventi foto upload" on storage.objects;
create policy "eventi foto upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'eventi' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------------------------------------------------------------------------------------------
-- N2, N3 — I contatori di consumo li chiamano solo le Edge Function (service role).
-- Prima chiunque poteva esaurire il tetto giornaliero dei dettagli Google dei ristoranti o falsare
-- il contatore TomTom.
-- ---------------------------------------------------------------------------------------------
revoke all on function public.ristoranti_bump_usage(integer) from public, anon, authenticated;
revoke all on function public.traffico_conta(integer, integer) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- S5 — Limiti per account su ogni invio (orari e giornalieri), dentro il controllo già esistente.
-- Prima c'erano solo soglie globali: un account poteva riempire la coda e bloccare tutti, e
-- segnalazioni e animali non avevano alcun limite. Gli amministratori sono esclusi.
-- Il lock per utente+tabella rende il conteggio affidabile anche con invii in contemporanea.
-- ---------------------------------------------------------------------------------------------
create or replace function public.limite_invii(p_tabella text) returns int[]
language sql immutable as $$
  select case p_tabella
    when 'segnalazioni'    then array[5, 15]   -- [all'ora, al giorno]
    when 'animali'         then array[3, 8]
    when 'eventi'          then array[5, 15]
    when 'luoghi_proposti' then array[5, 10]
    when 'feedback'        then array[5, 20]
    when 'comunicati'      then array[3, 6]
    else array[10, 30]
  end
$$;

create or replace function public.controlla_invio() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  testo   text;
  vietata text;
  lim     int[];
  n_ora   int;
  n_giorno int;
begin
  -- contenuti importati in automatico (eventi da RSS/Comune): nessun autore, nessun controllo
  if NEW.user_id is null then
    return NEW;
  end if;

  if exists (select 1 from public.utenti_stato s where s.user_id = NEW.user_id and s.bannato_at is not null) then
    raise exception 'Il tuo account è sospeso per violazione del regolamento.' using hint = 'account_sospeso';
  end if;

  if coalesce((select s.regolamento_versione from public.utenti_stato s where s.user_id = NEW.user_id), 0)
       < public.regolamento_versione() then
    raise exception 'Per inviare devi prima accettare il regolamento. Aggiorna l''app e riprova.'
      using hint = 'regolamento';
  end if;

  -- limiti per account (S5)
  if not exists (select 1 from public.amministratori a where a.user_id = NEW.user_id) then
    perform pg_advisory_xact_lock(hashtext(TG_TABLE_NAME || ':' || NEW.user_id::text));
    lim := public.limite_invii(TG_TABLE_NAME);
    execute format(
      'select count(*) filter (where created_at > now() - interval ''1 hour''), count(*) from public.%I
        where user_id = $1 and created_at > now() - interval ''24 hours''', TG_TABLE_NAME)
      into n_ora, n_giorno using NEW.user_id;
    if n_ora >= lim[1] or n_giorno >= lim[2] then
      raise exception 'Hai già inviato molti contenuti di questo tipo. Riprova più tardi.'
        using hint = 'troppi_invii';
    end if;
  end if;

  -- tutto il testo scritto dall'utente, qualunque sia la tabella (esclusi i campi tecnici)
  select string_agg(e.value #>> '{}', ' ') into testo
  from jsonb_each(to_jsonb(NEW)) e
  where jsonb_typeof(e.value) = 'string'
    and e.key not in ('id', 'user_id', 'stato', 'categoria', 'tipo', 'fonte', 'foto_path', 'image_url',
                      'user_agent', 'pagina', 'risposta', 'limbo_motivo', 'created_at', 'moderato_at',
                      'sollecitato_at', 'risposta_at', 'risolto_at', 'inizio', 'fine', 'fb_promemoria_at',
                      'limbo_at');

  vietata := public.testo_vietato(testo);
  if vietata is not null then
    NEW.stato := 'limbo';
    NEW.limbo_motivo := vietata;
    NEW.limbo_at := now();
  end if;
  return NEW;
end $$;
