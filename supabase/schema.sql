--
-- citycode — SCHEMA CONSOLIDATO del database (solo schema "public")
-- Generato con `supabase db dump` dal progetto reale, poi sanificato.
--
-- È l'alternativa in un colpo solo all'esecuzione in ordine delle migration
-- di supabase/migrations/ (stesso risultato) FINO ALLA MIGRATION 0075 (agosto 2026).
-- ⚠️ Dopo questo file esegui in ordine le migration dalla 0076 in poi: comunicati, pannello admin,
--    foto e video privati, posta e messaggi e le altre novità arrivate dopo. Prima di eseguirlo nell'SQL
-- Editor del TUO progetto sostituisci i placeholder:
--   <PROJECT_REF>      il ref del tuo progetto (Settings → General)
--   <PUBLISHABLE_KEY>  la publishable/anon key (Settings → API)
--   <MOD_SECRET>       la stringa segreta che inventi per proteggere i cron
--
-- ⚠️ NON copre i bucket Storage e le loro policy (schema "storage"):
--    dopo questo file esegui anche supabase/storage.sql.
--




SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


CREATE EXTENSION IF NOT EXISTS "pg_cron" WITH SCHEMA "pg_catalog";






CREATE EXTENSION IF NOT EXISTS "pg_net" WITH SCHEMA "extensions";






COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE EXTENSION IF NOT EXISTS "pg_stat_statements" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "supabase_vault" WITH SCHEMA "vault";






CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA "extensions";






CREATE OR REPLACE FUNCTION "public"."conta_utenti"() RETURNS json
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public', 'auth'
    AS $$
  select json_build_object(
    'totale',   (select count(*) from auth.users),
    'ultimi7',  (select count(*) from auth.users where created_at >= now() - interval '7 days'),
    'ultimi30', (select count(*) from auth.users where created_at >= now() - interval '30 days'),
    'push',     (select count(distinct user_id) from public.push_utenti)
  );
$$;


ALTER FUNCTION "public"."conta_utenti"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."mie_segnalazioni"() RETURNS TABLE("id" "uuid", "categoria" "text", "descrizione" "text", "foto_path" "text", "lat" double precision, "lon" double precision, "via" "text", "nome" "text", "facebook" "text", "instagram" "text", "stato" "text", "risposta" "text", "risposta_at" timestamp with time zone, "moderato_at" timestamp with time zone, "created_at" timestamp with time zone)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select s.id, s.categoria, s.descrizione, s.foto_path, s.lat, s.lon, s.via, s.nome,
         s.facebook, s.instagram, s.stato, s.risposta, s.risposta_at, s.moderato_at, s.created_at
  from public.segnalazioni s
  where s.user_id = auth.uid()          -- senza sessione è null → nessuna riga
  order by s.created_at desc
  limit 100;
$$;


ALTER FUNCTION "public"."mie_segnalazioni"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."notifica_animale"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
begin
  perform net.http_post(
    url := 'https://<PROJECT_REF>.supabase.co/functions/v1/segnalazioni-moderazione',
    headers := jsonb_build_object(
      'Content-Type','application/json',
      'apikey','<PUBLISHABLE_KEY>',
      'Authorization','Bearer <PUBLISHABLE_KEY>',
      'x-mod-secret','<MOD_SECRET>'
    ),
    body := jsonb_build_object('tabella','animali','record', to_jsonb(NEW))
  );
  return NEW;
end; $$;


ALTER FUNCTION "public"."notifica_animale"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."notifica_segnalazione"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
begin
  perform net.http_post(
    url := 'https://<PROJECT_REF>.supabase.co/functions/v1/segnalazioni-moderazione',
    headers := jsonb_build_object(
      'Content-Type','application/json',
      'apikey','<PUBLISHABLE_KEY>',
      'Authorization','Bearer <PUBLISHABLE_KEY>',
      'x-mod-secret','<MOD_SECRET>'
    ),
    body := jsonb_build_object('record', to_jsonb(NEW))
  );
  return NEW;
end; $$;


ALTER FUNCTION "public"."notifica_segnalazione"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."push_freno_conta"("p_ip" "text", "p_secondi" integer DEFAULT 60) RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare c int;
begin
  insert into public.push_freno as f (chiave, finestra, conteggio)
  values (md5(p_ip), now(), 1)
  on conflict (chiave) do update
    set conteggio = case when f.finestra < now() - make_interval(secs => p_secondi)
                         then 1 else f.conteggio + 1 end,
        finestra  = case when f.finestra < now() - make_interval(secs => p_secondi)
                         then now() else f.finestra end
  returning f.conteggio into c;

  -- pulizia occasionale, per non far crescere la tabella all'infinito
  if random() < 0.01 then
    delete from public.push_freno where finestra < now() - interval '1 day';
  end if;

  return c;
end $$;


ALTER FUNCTION "public"."push_freno_conta"("p_ip" "text", "p_secondi" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."ristoranti_bump_usage"("p_cap" integer) RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare v_count int;
begin
  select chiamate into v_count from public.ristoranti_usage where giorno = current_date for update;
  if v_count is null then
    insert into public.ristoranti_usage (giorno, chiamate) values (current_date, 1)
    on conflict (giorno) do update set chiamate = ristoranti_usage.chiamate + 1
    returning chiamate into v_count;
    return v_count;
  end if;
  if v_count >= p_cap then
    return -v_count;
  end if;
  update public.ristoranti_usage set chiamate = v_count + 1 where giorno = current_date
    returning chiamate into v_count;
  return v_count;
end;
$$;


ALTER FUNCTION "public"."ristoranti_bump_usage"("p_cap" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."storia_ingest"("p_group" "text", "p_chat" "text", "p_url" "text", "p_raw" "text", "p_autore" "text") RETURNS TABLE("id" "uuid", "notifica" boolean)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_id uuid;
  v_notif boolean := false;
  v_titolo text := nullif(split_part(coalesce(p_raw, ''), E'\n', 1), '');
  v_resto  text := nullif(regexp_replace(coalesce(p_raw, ''), '^[^\n]*\n?', ''), '');
begin
  perform pg_advisory_xact_lock(hashtext('storia:' || coalesce(p_chat, p_group, '')));

  if p_group is not null then
    select a.id into v_id from public.storia_articoli a
      where a.tg_group = p_group and a.stato = 'in_attesa' limit 1;
  end if;
  if v_id is null and p_chat is not null then
    select a.id into v_id from public.storia_articoli a
      where a.tg_chat = p_chat and a.stato = 'in_attesa'
        and a.created_at > now() - interval '90 seconds'
      order by a.created_at desc limit 1;
  end if;

  if v_id is null then
    begin
      insert into public.storia_articoli (titolo, contenuto, autore, tg_group, tg_chat, images, image_url, stato)
      values (coalesce(v_titolo, '(senza titolo)'), coalesce(v_resto, ''),
        p_autore, p_group, p_chat,
        case when p_url is not null then jsonb_build_array(p_url) else '[]'::jsonb end,
        p_url, 'in_attesa')
      returning public.storia_articoli.id into v_id;
    exception when unique_violation then
      select a.id into v_id from public.storia_articoli a
        where a.tg_group = p_group and a.stato = 'in_attesa' limit 1;
    end;
  end if;

  if v_id is not null then
    update public.storia_articoli a set
      images = case when p_url is not null then a.images || jsonb_build_array(p_url) else a.images end,
      image_url = coalesce(a.image_url, p_url),
      titolo = case when (a.titolo is null or a.titolo = '' or a.titolo = '(senza titolo)') and v_titolo is not null
                    then v_titolo else a.titolo end,
      contenuto = case
        when coalesce(p_raw, '') = '' then a.contenuto
        when (a.titolo is null or a.titolo = '' or a.titolo = '(senza titolo)')
          then trim(both E'\n' from coalesce(a.contenuto, '') || E'\n' || coalesce(v_resto, ''))
        else trim(both E'\n' from coalesce(a.contenuto, '') || E'\n' || p_raw)
      end
    where a.id = v_id
      and (a.titolo is null or a.titolo = '' or a.titolo = '(senza titolo)'
           or coalesce(a.contenuto, '') = '' or p_url is not null
           or position(p_raw in coalesce(a.contenuto, '')) = 0);
  end if;

  update public.storia_articoli a set notificato = true
    where a.id = v_id and a.notificato = false
      and a.titolo is not null and a.titolo <> '' and a.titolo <> '(senza titolo)'
    returning true into v_notif;

  return query select v_id, coalesce(v_notif, false);
end$$;


ALTER FUNCTION "public"."storia_ingest"("p_group" "text", "p_chat" "text", "p_url" "text", "p_raw" "text", "p_autore" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."traffico_conta"("p_flow" integer, "p_incidenti" integer) RETURNS "void"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  insert into public.traffico_consumo (giorno, giri, chiamate_flow, chiamate_incidenti, aggiornato_at)
  values ((now() at time zone 'utc')::date, 1, p_flow, p_incidenti, now())
  on conflict (giorno) do update set
    giri               = traffico_consumo.giri + 1,
    chiamate_flow      = traffico_consumo.chiamate_flow + excluded.chiamate_flow,
    chiamate_incidenti = traffico_consumo.chiamate_incidenti + excluded.chiamate_incidenti,
    aggiornato_at      = now();
$$;


ALTER FUNCTION "public"."traffico_conta"("p_flow" integer, "p_incidenti" integer) OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."allerte" (
    "codice_rischio" integer NOT NULL,
    "ordinamento" integer DEFAULT 0 NOT NULL,
    "label" "text" NOT NULL,
    "zona_codice" "text" NOT NULL,
    "zona_sigla" "text" NOT NULL,
    "zona_nome" "text" NOT NULL,
    "giorno_oggi" "date" NOT NULL,
    "livello_oggi" integer NOT NULL,
    "giorno_domani" "date" NOT NULL,
    "livello_domani" integer NOT NULL,
    "data_emissione" "text",
    "data_emissione_allerta" "text",
    "link_avviso" "text",
    "link_allertalom" "text",
    "aggiornato_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."allerte" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."allerte_iscrizioni" (
    "endpoint" "text" NOT NULL,
    "p256dh" "text" NOT NULL,
    "auth" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."allerte_iscrizioni" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."allerte_livelli" (
    "codice" integer NOT NULL,
    "denominazione" "text" NOT NULL,
    "colore" "text" NOT NULL,
    "ordinamento" integer DEFAULT 0 NOT NULL
);


ALTER TABLE "public"."allerte_livelli" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."allerte_stato" (
    "id" integer DEFAULT 1 NOT NULL,
    "ultimo_liv" integer DEFAULT 0 NOT NULL,
    "ultima_data" "text",
    "notificato_at" timestamp with time zone,
    CONSTRAINT "allerte_stato_singola" CHECK (("id" = 1))
);


ALTER TABLE "public"."allerte_stato" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."animali" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "categoria" "text" NOT NULL,
    "specie" "text",
    "descrizione" "text",
    "foto_path" "text",
    "lat" double precision NOT NULL,
    "lon" double precision NOT NULL,
    "via" "text",
    "nome" "text",
    "recapito" "text",
    "stato" "text" DEFAULT 'in_attesa'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "moderato_at" timestamp with time zone,
    "sollecitato_at" timestamp with time zone,
    "facebook" "text",
    "instagram" "text",
    "risposta" "text",
    "risposta_at" timestamp with time zone,
    CONSTRAINT "animali_categoria_check" CHECK (("categoria" = ANY (ARRAY['scomparsi'::"text", 'ritrovati'::"text", 'adozione'::"text"]))),
    CONSTRAINT "animali_specie_check" CHECK (("specie" = ANY (ARRAY['cane'::"text", 'gatto'::"text", 'altro'::"text"]))),
    CONSTRAINT "animali_stato_check" CHECK (("stato" = ANY (ARRAY['in_attesa'::"text", 'in_carico'::"text", 'pubblicata'::"text", 'rifiutata'::"text", 'risolta'::"text"])))
);


ALTER TABLE "public"."animali" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."calendario" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "data" "date" NOT NULL,
    "zona" "text" NOT NULL,
    "utenza" "text" NOT NULL,
    "tipo_rifiuto" "text" NOT NULL,
    CONSTRAINT "calendario_utenza_check" CHECK (("utenza" = ANY (ARRAY['domestica'::"text", 'negozi'::"text", 'bar_ristoranti'::"text"]))),
    CONSTRAINT "calendario_zona_check" CHECK (("zona" = ANY (ARRAY['centro'::"text", 'citta'::"text"])))
);


ALTER TABLE "public"."calendario" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."carburanti" (
    "id_impianto" bigint NOT NULL,
    "bandiera" "text",
    "nome" "text",
    "indirizzo" "text",
    "comune" "text" DEFAULT 'Esempiopoli'::"text" NOT NULL,
    "lat" double precision,
    "lng" double precision,
    "benzina" numeric(5,3),
    "benzina_servito" numeric(5,3),
    "gasolio" numeric(5,3),
    "gasolio_servito" numeric(5,3),
    "gpl" numeric(5,3),
    "metano" numeric(5,3),
    "aggiornato" "date",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."carburanti" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."centri_conferimento" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "nome" "text" NOT NULL,
    "indirizzo" "text",
    "lat" double precision,
    "lon" double precision,
    "materiali" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "orari" "jsonb",
    "accesso" "text",
    "note" "text"
);


ALTER TABLE "public"."centri_conferimento" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."cinema_programmazione" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "cinema" "text" NOT NULL,
    "film" "text" NOT NULL,
    "giorno" "date" NOT NULL,
    "orari" "text"[] NOT NULL,
    "aggiornato_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."cinema_programmazione" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."e015_cache" (
    "servizio" "text" NOT NULL,
    "dati" "jsonb" NOT NULL,
    "aggiornato_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."e015_cache" OWNER TO "postgres";


COMMENT ON TABLE "public"."e015_cache" IS 'Componente di caching E015 (Linee Guida §3.2.1): ultima risposta di ogni servizio, aggiornata da cron. L''app legge da qui, mai direttamente dalle API E015.';



CREATE TABLE IF NOT EXISTS "public"."emergenze" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "messaggio" "text" NOT NULL,
    "link" "text",
    "attivo" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "livello" "text" DEFAULT 'emergenza'::"text" NOT NULL,
    CONSTRAINT "emergenze_livello_chk" CHECK (("livello" = ANY (ARRAY['emergenza'::"text", 'avviso'::"text"])))
);


ALTER TABLE "public"."emergenze" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."esposizione" (
    "zona" "text" NOT NULL,
    "testo_generale" "text" NOT NULL,
    "testo_vetro" "text" NOT NULL,
    CONSTRAINT "esposizione_zona_check" CHECK (("zona" = ANY (ARRAY['centro'::"text", 'citta'::"text"])))
);


ALTER TABLE "public"."esposizione" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."eventi" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "titolo" "text" NOT NULL,
    "descrizione" "text",
    "luogo" "text",
    "inizio" timestamp with time zone,
    "fine" timestamp with time zone,
    "fonte" "text" NOT NULL,
    "url" "text",
    "image_url" "text",
    "stato" "text" DEFAULT 'pubblicato'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "moderato_at" timestamp with time zone,
    "proposto_da" "text",
    "fb_promemoria_at" timestamp with time zone,
    "user_id" "uuid",
    CONSTRAINT "eventi_stato_check" CHECK (("stato" = ANY (ARRAY['pubblicato'::"text", 'in_attesa'::"text", 'rifiutato'::"text"])))
);


ALTER TABLE "public"."eventi" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."farmacie_turni" (
    "data" "date" NOT NULL,
    "nome" "text" NOT NULL,
    "indirizzo" "text" NOT NULL,
    "cap" "text",
    "localita" "text" DEFAULT 'Esempiopoli'::"text" NOT NULL,
    "telefono" "text",
    "orario" "text",
    "lat" double precision,
    "lng" double precision,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."farmacie_turni" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."feedback" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "tipo" "text" NOT NULL,
    "messaggio" "text" NOT NULL,
    "contatto" "text",
    "pagina" "text",
    "user_agent" "text",
    "stato" "text" DEFAULT 'nuovo'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "risolto_at" timestamp with time zone,
    "user_id" "uuid",
    "risposta" "text",
    "risposta_at" timestamp with time zone,
    CONSTRAINT "feedback_stato_check" CHECK (("stato" = ANY (ARRAY['nuovo'::"text", 'in_carico'::"text", 'implementato'::"text", 'ko'::"text", 'risolto'::"text"]))),
    CONSTRAINT "feedback_tipo_check" CHECK (("tipo" = ANY (ARRAY['errore'::"text", 'suggerimento'::"text"])))
);


ALTER TABLE "public"."feedback" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."home_prefs" (
    "user_id" "uuid" NOT NULL,
    "preferiti" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "nascoste" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "ordine" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."home_prefs" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."impostazioni" (
    "chiave" "text" NOT NULL,
    "valore" "jsonb" NOT NULL
);


ALTER TABLE "public"."impostazioni" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."luoghi_proposti" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "tipo" "text" NOT NULL,
    "nome" "text" NOT NULL,
    "categoria" "text",
    "indirizzo" "text",
    "tel" "text",
    "email" "text",
    "sito" "text",
    "facebook" "text",
    "instagram" "text",
    "note" "text",
    "lat" double precision,
    "lng" double precision,
    "proposto_da" "text",
    "stato" "text" DEFAULT 'in_attesa'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "moderato_at" timestamp with time zone,
    "descrizione" "text",
    "user_id" "uuid",
    CONSTRAINT "luoghi_proposti_stato_check" CHECK (("stato" = ANY (ARRAY['in_attesa'::"text", 'pubblicato'::"text", 'rifiutato'::"text"]))),
    CONSTRAINT "luoghi_proposti_tipo_check" CHECK (("tipo" = ANY (ARRAY['societa'::"text", 'associazione'::"text", 'impianto'::"text"])))
);


ALTER TABLE "public"."luoghi_proposti" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."milano_metro" (
    "linea" "text" NOT NULL,
    "stato" "text" NOT NULL,
    "messaggio" "text",
    "aggiornato_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."milano_metro" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."news" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "titolo" "text" NOT NULL,
    "riassunto" "text" NOT NULL,
    "categoria" "text",
    "fonte" "text" NOT NULL,
    "url" "text" NOT NULL,
    "image_url" "text",
    "pubblicato_il" timestamp with time zone,
    "stato" "text" DEFAULT 'in_attesa'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "moderato_at" timestamp with time zone,
    CONSTRAINT "news_stato_check" CHECK (("stato" = ANY (ARRAY['in_attesa'::"text", 'pubblicata'::"text", 'rifiutata'::"text"])))
);


ALTER TABLE "public"."news" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."push_freno" (
    "chiave" "text" NOT NULL,
    "finestra" timestamp with time zone DEFAULT "now"() NOT NULL,
    "conteggio" integer DEFAULT 0 NOT NULL
);


ALTER TABLE "public"."push_freno" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."push_iscrizioni" (
    "endpoint" "text" NOT NULL,
    "p256dh" "text" NOT NULL,
    "auth" "text" NOT NULL,
    "zona" "text" DEFAULT 'centro'::"text" NOT NULL,
    "utenza" "text" DEFAULT 'domestica'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "push_iscrizioni_utenza_check" CHECK (("utenza" = ANY (ARRAY['domestica'::"text", 'negozi'::"text", 'bar_ristoranti'::"text"]))),
    CONSTRAINT "push_iscrizioni_zona_check" CHECK (("zona" = ANY (ARRAY['centro'::"text", 'citta'::"text", 'misto'::"text"])))
);


ALTER TABLE "public"."push_iscrizioni" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."push_utenti" (
    "user_id" "uuid" NOT NULL,
    "endpoint" "text" NOT NULL,
    "p256dh" "text" NOT NULL,
    "auth" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."push_utenti" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."ristoranti" (
    "place_id" "text" NOT NULL,
    "nome" "text" NOT NULL,
    "categoria" "text",
    "tipi" "text"[],
    "indirizzo" "text",
    "lat" double precision NOT NULL,
    "lng" double precision NOT NULL,
    "valutazione" real,
    "recensioni" integer,
    "prezzo" smallint,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."ristoranti" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."ristoranti_dettagli" (
    "place_id" "text" NOT NULL,
    "telefono" "text",
    "sito" "text",
    "orari_testo" "text"[],
    "orari_periodi" "jsonb",
    "maps_url" "text",
    "fetched_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."ristoranti_dettagli" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."ristoranti_usage" (
    "giorno" "date" NOT NULL,
    "chiamate" integer DEFAULT 0 NOT NULL
);


ALTER TABLE "public"."ristoranti_usage" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."segnalazioni" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "categoria" "text" NOT NULL,
    "descrizione" "text",
    "foto_path" "text",
    "lat" double precision NOT NULL,
    "lon" double precision NOT NULL,
    "via" "text",
    "stato" "text" DEFAULT 'in_attesa'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "moderato_at" timestamp with time zone,
    "nome" "text",
    "recapito" "text",
    "sollecitato_at" timestamp with time zone,
    "facebook" "text",
    "instagram" "text",
    "risposta" "text",
    "risposta_at" timestamp with time zone,
    CONSTRAINT "segnalazioni_categoria_check" CHECK (("categoria" = ANY (ARRAY['buche'::"text", 'perdite'::"text", 'incidenti'::"text", 'furti'::"text", 'rifiuti'::"text", 'oggetti_ritrovati'::"text", 'altro'::"text"]))),
    CONSTRAINT "segnalazioni_stato_check" CHECK (("stato" = ANY (ARRAY['in_attesa'::"text", 'in_carico'::"text", 'pubblicata'::"text", 'rifiutata'::"text", 'risolta'::"text"])))
);


ALTER TABLE "public"."segnalazioni" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."storia_articoli" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "titolo" "text" NOT NULL,
    "contenuto" "text" NOT NULL,
    "image_url" "text",
    "autore" "text",
    "stato" "text" DEFAULT 'in_attesa'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "moderato_at" timestamp with time zone,
    "images" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "tg_group" "text",
    "notificato" boolean DEFAULT false NOT NULL,
    "tg_chat" "text",
    CONSTRAINT "storia_articoli_stato_check" CHECK (("stato" = ANY (ARRAY['in_attesa'::"text", 'pubblicato'::"text", 'rifiutato'::"text"])))
);


ALTER TABLE "public"."storia_articoli" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."storia_updates" (
    "update_id" bigint NOT NULL,
    "seen_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."storia_updates" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."tipi_rifiuto" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "codice" "text" NOT NULL,
    "nome" "text" NOT NULL,
    "colore" "text" NOT NULL,
    "icona" "text",
    "ordine" smallint DEFAULT 0 NOT NULL,
    CONSTRAINT "tipi_rifiuto_codice_check" CHECK (("codice" = ANY (ARRAY['plastica'::"text", 'carta'::"text", 'organico'::"text", 'secco'::"text", 'vetro_lattine'::"text"])))
);


ALTER TABLE "public"."tipi_rifiuto" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."traffico" (
    "id" "text" NOT NULL,
    "nome" "text" NOT NULL,
    "ordine" integer DEFAULT 0 NOT NULL,
    "livello" integer DEFAULT '-1'::integer NOT NULL,
    "descrizione" "text",
    "incidente" boolean DEFAULT false NOT NULL,
    "updated_at" timestamp with time zone,
    "segmenti" "jsonb",
    "stato_segmenti" "jsonb",
    "flow_ogni_min" integer DEFAULT 60 NOT NULL,
    "flow_agg_at" timestamp with time zone,
    "evento_dal" timestamp with time zone,
    CONSTRAINT "traffico_livello_check" CHECK (("livello" = ANY (ARRAY['-1'::integer, 0, 1, 2])))
);


ALTER TABLE "public"."traffico" OWNER TO "postgres";


COMMENT ON COLUMN "public"."traffico"."flow_ogni_min" IS 'Ogni quanti minuti rinfrescare il flusso TomTom di questa tratta (gli incidenti si leggono a ogni giro).';



COMMENT ON COLUMN "public"."traffico"."flow_agg_at" IS 'Ultimo rinfresco del flusso, per sapere quando la tratta è di nuovo "scaduta".';



COMMENT ON COLUMN "public"."traffico"."evento_dal" IS 'Da quando è in corso l''evento critico attuale (null se la tratta è libera). Serve a capire chi è già stato avvisato di questo evento.';



CREATE TABLE IF NOT EXISTS "public"."traffico_consumo" (
    "giorno" "date" DEFAULT (("now"() AT TIME ZONE 'utc'::"text"))::"date" NOT NULL,
    "giri" integer DEFAULT 0 NOT NULL,
    "chiamate_flow" integer DEFAULT 0 NOT NULL,
    "chiamate_incidenti" integer DEFAULT 0 NOT NULL,
    "aggiornato_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."traffico_consumo" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."traffico_iscrizioni" (
    "endpoint" "text" NOT NULL,
    "tratta" "text" NOT NULL,
    "p256dh" "text" NOT NULL,
    "auth" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "fasce" "text"[],
    "avvisato_at" timestamp with time zone
);


ALTER TABLE "public"."traffico_iscrizioni" OWNER TO "postgres";


COMMENT ON COLUMN "public"."traffico_iscrizioni"."avvisato_at" IS 'Ultimo avviso mandato a questa iscrizione. Confrontato con traffico.evento_dal per non ripetere lo stesso evento.';



CREATE TABLE IF NOT EXISTS "public"."treni_corse" (
    "trip_id" "text" NOT NULL,
    "numero" "text" NOT NULL,
    "linea" "text" NOT NULL,
    "origine" "text" NOT NULL,
    "destinazione" "text" NOT NULL,
    "verso_milano" boolean NOT NULL,
    "service_id" "text" NOT NULL,
    "arrivo_capolinea" "text"
);


ALTER TABLE "public"."treni_corse" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."treni_date" (
    "service_id" "text" NOT NULL,
    "data" "date" NOT NULL
);


ALTER TABLE "public"."treni_date" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."treni_fermate" (
    "trip_id" "text" NOT NULL,
    "stop_id" "text" NOT NULL,
    "stop_name" "text" NOT NULL,
    "partenza" "text",
    "arrivo" "text",
    "stop_sequence" integer NOT NULL,
    "ultima_fermata" boolean DEFAULT false NOT NULL
);


ALTER TABLE "public"."treni_fermate" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."treni_iscrizioni" (
    "endpoint" "text" NOT NULL,
    "p256dh" "text" NOT NULL,
    "auth" "text" NOT NULL,
    "stazione" "text" NOT NULL,
    "direzione" "text",
    "fasce" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."treni_iscrizioni" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."treni_meta" (
    "id" integer DEFAULT 1 NOT NULL,
    "feed_ts" timestamp with time zone,
    "static_ts" timestamp with time zone,
    "aggiornato_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "treni_meta_riga_unica" CHECK (("id" = 1))
);


ALTER TABLE "public"."treni_meta" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."treni_realtime" (
    "trip_id" "text" NOT NULL,
    "stop_id" "text" NOT NULL,
    "ritardo_min" integer,
    "soppresso" boolean DEFAULT false NOT NULL,
    "aggiornato_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."treni_realtime" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."vie" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "nome" "text" NOT NULL,
    "zona" "text" NOT NULL,
    "chiave" "text" NOT NULL,
    "lat" double precision,
    "lon" double precision,
    "fonte" "text",
    "note" "text",
    CONSTRAINT "vie_zona_check" CHECK (("zona" = ANY (ARRAY['centro'::"text", 'citta'::"text", 'misto'::"text"])))
);


ALTER TABLE "public"."vie" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."zone_geo" (
    "zona" "text" NOT NULL,
    "poligono" "jsonb" NOT NULL,
    CONSTRAINT "zone_geo_zona_check" CHECK (("zona" = ANY (ARRAY['centro'::"text", 'citta'::"text"])))
);


ALTER TABLE "public"."zone_geo" OWNER TO "postgres";


ALTER TABLE ONLY "public"."allerte_iscrizioni"
    ADD CONSTRAINT "allerte_iscrizioni_pkey" PRIMARY KEY ("endpoint");



ALTER TABLE ONLY "public"."allerte_livelli"
    ADD CONSTRAINT "allerte_livelli_pkey" PRIMARY KEY ("codice");



ALTER TABLE ONLY "public"."allerte"
    ADD CONSTRAINT "allerte_pkey" PRIMARY KEY ("codice_rischio");



ALTER TABLE ONLY "public"."allerte_stato"
    ADD CONSTRAINT "allerte_stato_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."animali"
    ADD CONSTRAINT "animali_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."calendario"
    ADD CONSTRAINT "calendario_data_zona_utenza_tipo_rifiuto_key" UNIQUE ("data", "zona", "utenza", "tipo_rifiuto");



ALTER TABLE ONLY "public"."calendario"
    ADD CONSTRAINT "calendario_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."carburanti"
    ADD CONSTRAINT "carburanti_pkey" PRIMARY KEY ("id_impianto");



ALTER TABLE ONLY "public"."centri_conferimento"
    ADD CONSTRAINT "centri_conferimento_nome_key" UNIQUE ("nome");



ALTER TABLE ONLY "public"."centri_conferimento"
    ADD CONSTRAINT "centri_conferimento_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."cinema_programmazione"
    ADD CONSTRAINT "cinema_programmazione_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."e015_cache"
    ADD CONSTRAINT "e015_cache_pkey" PRIMARY KEY ("servizio");



ALTER TABLE ONLY "public"."emergenze"
    ADD CONSTRAINT "emergenze_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."esposizione"
    ADD CONSTRAINT "esposizione_pkey" PRIMARY KEY ("zona");



ALTER TABLE ONLY "public"."eventi"
    ADD CONSTRAINT "eventi_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."eventi"
    ADD CONSTRAINT "eventi_url_key" UNIQUE ("url");



ALTER TABLE ONLY "public"."farmacie_turni"
    ADD CONSTRAINT "farmacie_turni_pkey" PRIMARY KEY ("data", "nome");



ALTER TABLE ONLY "public"."feedback"
    ADD CONSTRAINT "feedback_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."home_prefs"
    ADD CONSTRAINT "home_prefs_pkey" PRIMARY KEY ("user_id");



ALTER TABLE ONLY "public"."impostazioni"
    ADD CONSTRAINT "impostazioni_pkey" PRIMARY KEY ("chiave");



ALTER TABLE ONLY "public"."luoghi_proposti"
    ADD CONSTRAINT "luoghi_proposti_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."milano_metro"
    ADD CONSTRAINT "milano_metro_pkey" PRIMARY KEY ("linea");



ALTER TABLE ONLY "public"."news"
    ADD CONSTRAINT "news_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."news"
    ADD CONSTRAINT "news_url_key" UNIQUE ("url");



ALTER TABLE ONLY "public"."push_freno"
    ADD CONSTRAINT "push_freno_pkey" PRIMARY KEY ("chiave");



ALTER TABLE ONLY "public"."push_iscrizioni"
    ADD CONSTRAINT "push_iscrizioni_pkey" PRIMARY KEY ("endpoint");



ALTER TABLE ONLY "public"."push_utenti"
    ADD CONSTRAINT "push_utenti_pkey" PRIMARY KEY ("user_id", "endpoint");



ALTER TABLE ONLY "public"."ristoranti_dettagli"
    ADD CONSTRAINT "ristoranti_dettagli_pkey" PRIMARY KEY ("place_id");



ALTER TABLE ONLY "public"."ristoranti"
    ADD CONSTRAINT "ristoranti_pkey" PRIMARY KEY ("place_id");



ALTER TABLE ONLY "public"."ristoranti_usage"
    ADD CONSTRAINT "ristoranti_usage_pkey" PRIMARY KEY ("giorno");



ALTER TABLE ONLY "public"."segnalazioni"
    ADD CONSTRAINT "segnalazioni_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."storia_articoli"
    ADD CONSTRAINT "storia_articoli_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."storia_updates"
    ADD CONSTRAINT "storia_updates_pkey" PRIMARY KEY ("update_id");



ALTER TABLE ONLY "public"."tipi_rifiuto"
    ADD CONSTRAINT "tipi_rifiuto_codice_key" UNIQUE ("codice");



ALTER TABLE ONLY "public"."tipi_rifiuto"
    ADD CONSTRAINT "tipi_rifiuto_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."traffico_consumo"
    ADD CONSTRAINT "traffico_consumo_pkey" PRIMARY KEY ("giorno");



ALTER TABLE ONLY "public"."traffico_iscrizioni"
    ADD CONSTRAINT "traffico_iscrizioni_pkey" PRIMARY KEY ("endpoint", "tratta");



ALTER TABLE ONLY "public"."traffico"
    ADD CONSTRAINT "traffico_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."treni_corse"
    ADD CONSTRAINT "treni_corse_pkey" PRIMARY KEY ("trip_id");



ALTER TABLE ONLY "public"."treni_date"
    ADD CONSTRAINT "treni_date_pkey" PRIMARY KEY ("service_id", "data");



ALTER TABLE ONLY "public"."treni_fermate"
    ADD CONSTRAINT "treni_fermate_pkey" PRIMARY KEY ("trip_id", "stop_id");



ALTER TABLE ONLY "public"."treni_iscrizioni"
    ADD CONSTRAINT "treni_iscrizioni_pkey" PRIMARY KEY ("endpoint");



ALTER TABLE ONLY "public"."treni_meta"
    ADD CONSTRAINT "treni_meta_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."treni_realtime"
    ADD CONSTRAINT "treni_realtime_pkey" PRIMARY KEY ("trip_id", "stop_id");



ALTER TABLE ONLY "public"."vie"
    ADD CONSTRAINT "vie_chiave_key" UNIQUE ("chiave");



ALTER TABLE ONLY "public"."vie"
    ADD CONSTRAINT "vie_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."zone_geo"
    ADD CONSTRAINT "zone_geo_pkey" PRIMARY KEY ("zona");



CREATE INDEX "idx_animali_stato" ON "public"."animali" USING "btree" ("stato", "created_at" DESC);



CREATE INDEX "idx_animali_user" ON "public"."animali" USING "btree" ("user_id");



CREATE INDEX "idx_calendario_lookup" ON "public"."calendario" USING "btree" ("data", "zona", "utenza");



CREATE INDEX "idx_carburanti_comune" ON "public"."carburanti" USING "btree" ("comune");



CREATE INDEX "idx_cinema_prog_cinema_giorno" ON "public"."cinema_programmazione" USING "btree" ("cinema", "giorno");



CREATE INDEX "idx_eventi_inizio" ON "public"."eventi" USING "btree" ("inizio");



CREATE INDEX "idx_eventi_user" ON "public"."eventi" USING "btree" ("user_id");



CREATE INDEX "idx_farmacie_turni_data" ON "public"."farmacie_turni" USING "btree" ("data");



CREATE INDEX "idx_feedback_stato" ON "public"."feedback" USING "btree" ("stato", "created_at" DESC);



CREATE INDEX "idx_feedback_user" ON "public"."feedback" USING "btree" ("user_id", "created_at" DESC);



CREATE INDEX "idx_luoghi_proposti_stato" ON "public"."luoghi_proposti" USING "btree" ("tipo", "stato");



CREATE INDEX "idx_luoghi_proposti_user" ON "public"."luoghi_proposti" USING "btree" ("user_id");



CREATE INDEX "idx_news_stato" ON "public"."news" USING "btree" ("stato", "pubblicato_il" DESC);



CREATE INDEX "idx_push_utenti_user" ON "public"."push_utenti" USING "btree" ("user_id");



CREATE INDEX "idx_push_zona" ON "public"."push_iscrizioni" USING "btree" ("zona");



CREATE INDEX "idx_ristoranti_categoria" ON "public"."ristoranti" USING "btree" ("categoria");



CREATE INDEX "idx_segn_stato" ON "public"."segnalazioni" USING "btree" ("stato", "created_at" DESC);



CREATE INDEX "idx_segn_user" ON "public"."segnalazioni" USING "btree" ("user_id");



CREATE UNIQUE INDEX "idx_storia_group" ON "public"."storia_articoli" USING "btree" ("tg_group");



CREATE INDEX "idx_storia_pub" ON "public"."storia_articoli" USING "btree" ("stato", "created_at" DESC);



CREATE INDEX "idx_storia_updates_seen" ON "public"."storia_updates" USING "btree" ("seen_at");



CREATE INDEX "idx_traffico_isc_tratta" ON "public"."traffico_iscrizioni" USING "btree" ("tratta");



CREATE INDEX "idx_vie_chiave" ON "public"."vie" USING "btree" ("chiave");



CREATE INDEX "idx_vie_zona" ON "public"."vie" USING "btree" ("zona");



CREATE INDEX "treni_date_data_idx" ON "public"."treni_date" USING "btree" ("data");



CREATE INDEX "treni_fermate_stop_idx" ON "public"."treni_fermate" USING "btree" ("stop_id");



CREATE OR REPLACE TRIGGER "trg_notifica_animale" AFTER INSERT ON "public"."animali" FOR EACH ROW EXECUTE FUNCTION "public"."notifica_animale"();



CREATE OR REPLACE TRIGGER "trg_notifica_segnalazione" AFTER INSERT ON "public"."segnalazioni" FOR EACH ROW EXECUTE FUNCTION "public"."notifica_segnalazione"();



ALTER TABLE ONLY "public"."animali"
    ADD CONSTRAINT "animali_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."calendario"
    ADD CONSTRAINT "calendario_tipo_rifiuto_fkey" FOREIGN KEY ("tipo_rifiuto") REFERENCES "public"."tipi_rifiuto"("codice");



ALTER TABLE ONLY "public"."eventi"
    ADD CONSTRAINT "eventi_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."feedback"
    ADD CONSTRAINT "feedback_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."home_prefs"
    ADD CONSTRAINT "home_prefs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."luoghi_proposti"
    ADD CONSTRAINT "luoghi_proposti_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."push_utenti"
    ADD CONSTRAINT "push_utenti_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."ristoranti_dettagli"
    ADD CONSTRAINT "ristoranti_dettagli_place_id_fkey" FOREIGN KEY ("place_id") REFERENCES "public"."ristoranti"("place_id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."segnalazioni"
    ADD CONSTRAINT "segnalazioni_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."traffico_iscrizioni"
    ADD CONSTRAINT "traffico_iscrizioni_tratta_fkey" FOREIGN KEY ("tratta") REFERENCES "public"."traffico"("id") ON DELETE CASCADE;



ALTER TABLE "public"."allerte" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."allerte_iscrizioni" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."allerte_livelli" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "allerte_livelli_read" ON "public"."allerte_livelli" FOR SELECT USING (true);



CREATE POLICY "allerte_read" ON "public"."allerte" FOR SELECT USING (true);



ALTER TABLE "public"."allerte_stato" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."animali" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "animali auth insert" ON "public"."animali" FOR INSERT TO "authenticated" WITH CHECK ((("auth"."uid"() = "user_id") AND ("stato" = 'in_attesa'::"text")));



CREATE POLICY "animali own read" ON "public"."animali" FOR SELECT TO "authenticated" USING (("auth"."uid"() = "user_id"));



CREATE POLICY "animali public read" ON "public"."animali" FOR SELECT USING (("stato" = 'pubblicata'::"text"));



ALTER TABLE "public"."calendario" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "calendario public read" ON "public"."calendario" FOR SELECT USING (true);



ALTER TABLE "public"."carburanti" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "carburanti public read" ON "public"."carburanti" FOR SELECT USING (true);



ALTER TABLE "public"."centri_conferimento" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "centri_conferimento public read" ON "public"."centri_conferimento" FOR SELECT USING (true);



ALTER TABLE "public"."cinema_programmazione" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "cinema_programmazione: lettura pubblica" ON "public"."cinema_programmazione" FOR SELECT TO "authenticated", "anon" USING (true);



CREATE POLICY "consumo_read" ON "public"."traffico_consumo" FOR SELECT USING (true);



ALTER TABLE "public"."e015_cache" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "e015_cache_read" ON "public"."e015_cache" FOR SELECT USING (true);



ALTER TABLE "public"."emergenze" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "emergenze lettura pubblica" ON "public"."emergenze" FOR SELECT USING (true);



ALTER TABLE "public"."esposizione" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "esposizione public read" ON "public"."esposizione" FOR SELECT USING (true);



ALTER TABLE "public"."eventi" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "eventi own read" ON "public"."eventi" FOR SELECT TO "authenticated" USING (("auth"."uid"() = "user_id"));



CREATE POLICY "eventi public read" ON "public"."eventi" FOR SELECT USING (("stato" = 'pubblicato'::"text"));



ALTER TABLE "public"."farmacie_turni" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "farmacie_turni public read" ON "public"."farmacie_turni" FOR SELECT USING (true);



ALTER TABLE "public"."feedback" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "feedback own read" ON "public"."feedback" FOR SELECT TO "authenticated" USING (("auth"."uid"() = "user_id"));



ALTER TABLE "public"."home_prefs" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "home_prefs own insert" ON "public"."home_prefs" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "home_prefs own select" ON "public"."home_prefs" FOR SELECT USING (("auth"."uid"() = "user_id"));



CREATE POLICY "home_prefs own update" ON "public"."home_prefs" FOR UPDATE USING (("auth"."uid"() = "user_id")) WITH CHECK (("auth"."uid"() = "user_id"));



ALTER TABLE "public"."impostazioni" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "impostazioni public read" ON "public"."impostazioni" FOR SELECT USING (true);



ALTER TABLE "public"."luoghi_proposti" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "luoghi_proposti own read" ON "public"."luoghi_proposti" FOR SELECT TO "authenticated" USING (("auth"."uid"() = "user_id"));



CREATE POLICY "luoghi_proposti public read" ON "public"."luoghi_proposti" FOR SELECT USING (("stato" = 'pubblicato'::"text"));



ALTER TABLE "public"."milano_metro" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "milano_metro public read" ON "public"."milano_metro" FOR SELECT USING (true);



ALTER TABLE "public"."news" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "news public read" ON "public"."news" FOR SELECT USING (("stato" = 'pubblicata'::"text"));



CREATE POLICY "public read calendario" ON "public"."calendario" FOR SELECT USING (true);



CREATE POLICY "public read centri_conferimento" ON "public"."centri_conferimento" FOR SELECT USING (true);



CREATE POLICY "public read esposizione" ON "public"."esposizione" FOR SELECT USING (true);



CREATE POLICY "public read impostazioni" ON "public"."impostazioni" FOR SELECT USING (true);



CREATE POLICY "public read tipi_rifiuto" ON "public"."tipi_rifiuto" FOR SELECT USING (true);



CREATE POLICY "public read vie" ON "public"."vie" FOR SELECT USING (true);



CREATE POLICY "public read zone_geo" ON "public"."zone_geo" FOR SELECT USING (true);



ALTER TABLE "public"."push_freno" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."push_iscrizioni" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."push_utenti" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."ristoranti" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "ristoranti public read" ON "public"."ristoranti" FOR SELECT USING (true);



ALTER TABLE "public"."ristoranti_dettagli" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "ristoranti_dettagli public read" ON "public"."ristoranti_dettagli" FOR SELECT USING (true);



ALTER TABLE "public"."ristoranti_usage" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "segn auth insert" ON "public"."segnalazioni" FOR INSERT TO "authenticated" WITH CHECK ((("auth"."uid"() = "user_id") AND ("stato" = 'in_attesa'::"text")));



CREATE POLICY "segn own read" ON "public"."segnalazioni" FOR SELECT TO "authenticated" USING (("auth"."uid"() = "user_id"));



CREATE POLICY "segn public read" ON "public"."segnalazioni" FOR SELECT USING ((("moderato_at" IS NOT NULL) AND ((("stato" = ANY (ARRAY['pubblicata'::"text", 'in_carico'::"text"])) AND ("moderato_at" > ("now"() - '7 days'::interval))) OR (("stato" = 'risolta'::"text") AND ("moderato_at" > ("now"() - '30 days'::interval))))));



ALTER TABLE "public"."segnalazioni" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "storia public read" ON "public"."storia_articoli" FOR SELECT USING (("stato" = 'pubblicato'::"text"));



ALTER TABLE "public"."storia_articoli" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."storia_updates" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."tipi_rifiuto" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "tipi_rifiuto public read" ON "public"."tipi_rifiuto" FOR SELECT USING (true);



ALTER TABLE "public"."traffico" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "traffico public read" ON "public"."traffico" FOR SELECT USING (true);



ALTER TABLE "public"."traffico_consumo" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."traffico_iscrizioni" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."treni_corse" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "treni_corse_read" ON "public"."treni_corse" FOR SELECT USING (true);



ALTER TABLE "public"."treni_date" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "treni_date_read" ON "public"."treni_date" FOR SELECT USING (true);



ALTER TABLE "public"."treni_fermate" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "treni_fermate_read" ON "public"."treni_fermate" FOR SELECT USING (true);



ALTER TABLE "public"."treni_iscrizioni" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."treni_meta" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "treni_meta_read" ON "public"."treni_meta" FOR SELECT USING (true);



ALTER TABLE "public"."treni_realtime" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "treni_realtime_read" ON "public"."treni_realtime" FOR SELECT USING (true);



ALTER TABLE "public"."vie" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "vie public read" ON "public"."vie" FOR SELECT USING (true);



ALTER TABLE "public"."zone_geo" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "zone_geo public read" ON "public"."zone_geo" FOR SELECT USING (true);





ALTER PUBLICATION "supabase_realtime" OWNER TO "postgres";








GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";











































































































































































REVOKE ALL ON FUNCTION "public"."conta_utenti"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."conta_utenti"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."mie_segnalazioni"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."mie_segnalazioni"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."mie_segnalazioni"() TO "service_role";



GRANT ALL ON FUNCTION "public"."notifica_animale"() TO "anon";
GRANT ALL ON FUNCTION "public"."notifica_animale"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."notifica_animale"() TO "service_role";



GRANT ALL ON FUNCTION "public"."notifica_segnalazione"() TO "anon";
GRANT ALL ON FUNCTION "public"."notifica_segnalazione"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."notifica_segnalazione"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."push_freno_conta"("p_ip" "text", "p_secondi" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."push_freno_conta"("p_ip" "text", "p_secondi" integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."ristoranti_bump_usage"("p_cap" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."ristoranti_bump_usage"("p_cap" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."ristoranti_bump_usage"("p_cap" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."storia_ingest"("p_group" "text", "p_chat" "text", "p_url" "text", "p_raw" "text", "p_autore" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."storia_ingest"("p_group" "text", "p_chat" "text", "p_url" "text", "p_raw" "text", "p_autore" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."traffico_conta"("p_flow" integer, "p_incidenti" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."traffico_conta"("p_flow" integer, "p_incidenti" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."traffico_conta"("p_flow" integer, "p_incidenti" integer) TO "service_role";
























GRANT ALL ON TABLE "public"."allerte" TO "anon";
GRANT ALL ON TABLE "public"."allerte" TO "authenticated";
GRANT ALL ON TABLE "public"."allerte" TO "service_role";



GRANT ALL ON TABLE "public"."allerte_iscrizioni" TO "anon";
GRANT ALL ON TABLE "public"."allerte_iscrizioni" TO "authenticated";
GRANT ALL ON TABLE "public"."allerte_iscrizioni" TO "service_role";



GRANT ALL ON TABLE "public"."allerte_livelli" TO "anon";
GRANT ALL ON TABLE "public"."allerte_livelli" TO "authenticated";
GRANT ALL ON TABLE "public"."allerte_livelli" TO "service_role";



GRANT ALL ON TABLE "public"."allerte_stato" TO "anon";
GRANT ALL ON TABLE "public"."allerte_stato" TO "authenticated";
GRANT ALL ON TABLE "public"."allerte_stato" TO "service_role";



GRANT INSERT,REFERENCES,DELETE,TRIGGER,TRUNCATE,MAINTAIN,UPDATE ON TABLE "public"."animali" TO "anon";
GRANT INSERT,REFERENCES,DELETE,TRIGGER,TRUNCATE,MAINTAIN,UPDATE ON TABLE "public"."animali" TO "authenticated";
GRANT ALL ON TABLE "public"."animali" TO "service_role";



GRANT SELECT("id") ON TABLE "public"."animali" TO "anon";
GRANT SELECT("id") ON TABLE "public"."animali" TO "authenticated";



GRANT SELECT("user_id") ON TABLE "public"."animali" TO "anon";
GRANT SELECT("user_id") ON TABLE "public"."animali" TO "authenticated";



GRANT SELECT("categoria") ON TABLE "public"."animali" TO "anon";
GRANT SELECT("categoria") ON TABLE "public"."animali" TO "authenticated";



GRANT SELECT("specie") ON TABLE "public"."animali" TO "anon";
GRANT SELECT("specie") ON TABLE "public"."animali" TO "authenticated";



GRANT SELECT("descrizione") ON TABLE "public"."animali" TO "anon";
GRANT SELECT("descrizione") ON TABLE "public"."animali" TO "authenticated";



GRANT SELECT("foto_path") ON TABLE "public"."animali" TO "anon";
GRANT SELECT("foto_path") ON TABLE "public"."animali" TO "authenticated";



GRANT SELECT("lat") ON TABLE "public"."animali" TO "anon";
GRANT SELECT("lat") ON TABLE "public"."animali" TO "authenticated";



GRANT SELECT("lon") ON TABLE "public"."animali" TO "anon";
GRANT SELECT("lon") ON TABLE "public"."animali" TO "authenticated";



GRANT SELECT("via") ON TABLE "public"."animali" TO "anon";
GRANT SELECT("via") ON TABLE "public"."animali" TO "authenticated";



GRANT SELECT("nome") ON TABLE "public"."animali" TO "anon";
GRANT SELECT("nome") ON TABLE "public"."animali" TO "authenticated";



GRANT SELECT("stato") ON TABLE "public"."animali" TO "anon";
GRANT SELECT("stato") ON TABLE "public"."animali" TO "authenticated";



GRANT SELECT("created_at") ON TABLE "public"."animali" TO "anon";
GRANT SELECT("created_at") ON TABLE "public"."animali" TO "authenticated";



GRANT SELECT("moderato_at") ON TABLE "public"."animali" TO "anon";
GRANT SELECT("moderato_at") ON TABLE "public"."animali" TO "authenticated";



GRANT SELECT("facebook") ON TABLE "public"."animali" TO "anon";
GRANT SELECT("facebook") ON TABLE "public"."animali" TO "authenticated";



GRANT SELECT("instagram") ON TABLE "public"."animali" TO "anon";
GRANT SELECT("instagram") ON TABLE "public"."animali" TO "authenticated";



GRANT ALL ON TABLE "public"."calendario" TO "anon";
GRANT ALL ON TABLE "public"."calendario" TO "authenticated";
GRANT ALL ON TABLE "public"."calendario" TO "service_role";



GRANT ALL ON TABLE "public"."carburanti" TO "anon";
GRANT ALL ON TABLE "public"."carburanti" TO "authenticated";
GRANT ALL ON TABLE "public"."carburanti" TO "service_role";



GRANT ALL ON TABLE "public"."centri_conferimento" TO "anon";
GRANT ALL ON TABLE "public"."centri_conferimento" TO "authenticated";
GRANT ALL ON TABLE "public"."centri_conferimento" TO "service_role";



GRANT ALL ON TABLE "public"."cinema_programmazione" TO "anon";
GRANT ALL ON TABLE "public"."cinema_programmazione" TO "authenticated";
GRANT ALL ON TABLE "public"."cinema_programmazione" TO "service_role";



GRANT ALL ON TABLE "public"."e015_cache" TO "anon";
GRANT ALL ON TABLE "public"."e015_cache" TO "authenticated";
GRANT ALL ON TABLE "public"."e015_cache" TO "service_role";



GRANT ALL ON TABLE "public"."emergenze" TO "anon";
GRANT ALL ON TABLE "public"."emergenze" TO "authenticated";
GRANT ALL ON TABLE "public"."emergenze" TO "service_role";



GRANT SELECT("livello") ON TABLE "public"."emergenze" TO "anon";
GRANT SELECT("livello") ON TABLE "public"."emergenze" TO "authenticated";



GRANT ALL ON TABLE "public"."esposizione" TO "anon";
GRANT ALL ON TABLE "public"."esposizione" TO "authenticated";
GRANT ALL ON TABLE "public"."esposizione" TO "service_role";



GRANT ALL ON TABLE "public"."eventi" TO "anon";
GRANT ALL ON TABLE "public"."eventi" TO "authenticated";
GRANT ALL ON TABLE "public"."eventi" TO "service_role";



GRANT ALL ON TABLE "public"."farmacie_turni" TO "anon";
GRANT ALL ON TABLE "public"."farmacie_turni" TO "authenticated";
GRANT ALL ON TABLE "public"."farmacie_turni" TO "service_role";



GRANT ALL ON TABLE "public"."feedback" TO "anon";
GRANT ALL ON TABLE "public"."feedback" TO "authenticated";
GRANT ALL ON TABLE "public"."feedback" TO "service_role";



GRANT ALL ON TABLE "public"."home_prefs" TO "anon";
GRANT ALL ON TABLE "public"."home_prefs" TO "authenticated";
GRANT ALL ON TABLE "public"."home_prefs" TO "service_role";



GRANT ALL ON TABLE "public"."impostazioni" TO "anon";
GRANT ALL ON TABLE "public"."impostazioni" TO "authenticated";
GRANT ALL ON TABLE "public"."impostazioni" TO "service_role";



GRANT INSERT,REFERENCES,DELETE,TRIGGER,TRUNCATE,MAINTAIN,UPDATE ON TABLE "public"."luoghi_proposti" TO "anon";
GRANT INSERT,REFERENCES,DELETE,TRIGGER,TRUNCATE,MAINTAIN,UPDATE ON TABLE "public"."luoghi_proposti" TO "authenticated";
GRANT ALL ON TABLE "public"."luoghi_proposti" TO "service_role";



GRANT SELECT("id") ON TABLE "public"."luoghi_proposti" TO "anon";
GRANT SELECT("id") ON TABLE "public"."luoghi_proposti" TO "authenticated";



GRANT SELECT("tipo") ON TABLE "public"."luoghi_proposti" TO "anon";
GRANT SELECT("tipo") ON TABLE "public"."luoghi_proposti" TO "authenticated";



GRANT SELECT("nome") ON TABLE "public"."luoghi_proposti" TO "anon";
GRANT SELECT("nome") ON TABLE "public"."luoghi_proposti" TO "authenticated";



GRANT SELECT("categoria") ON TABLE "public"."luoghi_proposti" TO "anon";
GRANT SELECT("categoria") ON TABLE "public"."luoghi_proposti" TO "authenticated";



GRANT SELECT("indirizzo") ON TABLE "public"."luoghi_proposti" TO "anon";
GRANT SELECT("indirizzo") ON TABLE "public"."luoghi_proposti" TO "authenticated";



GRANT SELECT("tel") ON TABLE "public"."luoghi_proposti" TO "anon";
GRANT SELECT("tel") ON TABLE "public"."luoghi_proposti" TO "authenticated";



GRANT SELECT("email") ON TABLE "public"."luoghi_proposti" TO "anon";
GRANT SELECT("email") ON TABLE "public"."luoghi_proposti" TO "authenticated";



GRANT SELECT("sito") ON TABLE "public"."luoghi_proposti" TO "anon";
GRANT SELECT("sito") ON TABLE "public"."luoghi_proposti" TO "authenticated";



GRANT SELECT("facebook") ON TABLE "public"."luoghi_proposti" TO "anon";
GRANT SELECT("facebook") ON TABLE "public"."luoghi_proposti" TO "authenticated";



GRANT SELECT("instagram") ON TABLE "public"."luoghi_proposti" TO "anon";
GRANT SELECT("instagram") ON TABLE "public"."luoghi_proposti" TO "authenticated";



GRANT SELECT("lat") ON TABLE "public"."luoghi_proposti" TO "anon";
GRANT SELECT("lat") ON TABLE "public"."luoghi_proposti" TO "authenticated";



GRANT SELECT("lng") ON TABLE "public"."luoghi_proposti" TO "anon";
GRANT SELECT("lng") ON TABLE "public"."luoghi_proposti" TO "authenticated";



GRANT SELECT("stato") ON TABLE "public"."luoghi_proposti" TO "anon";
GRANT SELECT("stato") ON TABLE "public"."luoghi_proposti" TO "authenticated";



GRANT SELECT("created_at") ON TABLE "public"."luoghi_proposti" TO "anon";
GRANT SELECT("created_at") ON TABLE "public"."luoghi_proposti" TO "authenticated";



GRANT SELECT("moderato_at") ON TABLE "public"."luoghi_proposti" TO "anon";
GRANT SELECT("moderato_at") ON TABLE "public"."luoghi_proposti" TO "authenticated";



GRANT SELECT("descrizione") ON TABLE "public"."luoghi_proposti" TO "anon";
GRANT SELECT("descrizione") ON TABLE "public"."luoghi_proposti" TO "authenticated";



GRANT ALL ON TABLE "public"."milano_metro" TO "anon";
GRANT ALL ON TABLE "public"."milano_metro" TO "authenticated";
GRANT ALL ON TABLE "public"."milano_metro" TO "service_role";



GRANT ALL ON TABLE "public"."news" TO "anon";
GRANT ALL ON TABLE "public"."news" TO "authenticated";
GRANT ALL ON TABLE "public"."news" TO "service_role";



GRANT ALL ON TABLE "public"."push_freno" TO "anon";
GRANT ALL ON TABLE "public"."push_freno" TO "authenticated";
GRANT ALL ON TABLE "public"."push_freno" TO "service_role";



GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."push_iscrizioni" TO "anon";
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."push_iscrizioni" TO "authenticated";
GRANT ALL ON TABLE "public"."push_iscrizioni" TO "service_role";



GRANT ALL ON TABLE "public"."push_utenti" TO "anon";
GRANT ALL ON TABLE "public"."push_utenti" TO "authenticated";
GRANT ALL ON TABLE "public"."push_utenti" TO "service_role";



GRANT ALL ON TABLE "public"."ristoranti" TO "anon";
GRANT ALL ON TABLE "public"."ristoranti" TO "authenticated";
GRANT ALL ON TABLE "public"."ristoranti" TO "service_role";



GRANT ALL ON TABLE "public"."ristoranti_dettagli" TO "anon";
GRANT ALL ON TABLE "public"."ristoranti_dettagli" TO "authenticated";
GRANT ALL ON TABLE "public"."ristoranti_dettagli" TO "service_role";



GRANT ALL ON TABLE "public"."ristoranti_usage" TO "anon";
GRANT ALL ON TABLE "public"."ristoranti_usage" TO "authenticated";
GRANT ALL ON TABLE "public"."ristoranti_usage" TO "service_role";



GRANT INSERT,REFERENCES,DELETE,TRIGGER,TRUNCATE,MAINTAIN,UPDATE ON TABLE "public"."segnalazioni" TO "anon";
GRANT INSERT,REFERENCES,DELETE,TRIGGER,TRUNCATE,MAINTAIN,UPDATE ON TABLE "public"."segnalazioni" TO "authenticated";
GRANT ALL ON TABLE "public"."segnalazioni" TO "service_role";



GRANT SELECT("id") ON TABLE "public"."segnalazioni" TO "anon";
GRANT SELECT("id") ON TABLE "public"."segnalazioni" TO "authenticated";



GRANT SELECT("user_id") ON TABLE "public"."segnalazioni" TO "anon";
GRANT SELECT("user_id") ON TABLE "public"."segnalazioni" TO "authenticated";



GRANT SELECT("categoria") ON TABLE "public"."segnalazioni" TO "anon";
GRANT SELECT("categoria") ON TABLE "public"."segnalazioni" TO "authenticated";



GRANT SELECT("descrizione") ON TABLE "public"."segnalazioni" TO "anon";
GRANT SELECT("descrizione") ON TABLE "public"."segnalazioni" TO "authenticated";



GRANT SELECT("foto_path") ON TABLE "public"."segnalazioni" TO "anon";
GRANT SELECT("foto_path") ON TABLE "public"."segnalazioni" TO "authenticated";



GRANT SELECT("lat") ON TABLE "public"."segnalazioni" TO "anon";
GRANT SELECT("lat") ON TABLE "public"."segnalazioni" TO "authenticated";



GRANT SELECT("lon") ON TABLE "public"."segnalazioni" TO "anon";
GRANT SELECT("lon") ON TABLE "public"."segnalazioni" TO "authenticated";



GRANT SELECT("via") ON TABLE "public"."segnalazioni" TO "anon";
GRANT SELECT("via") ON TABLE "public"."segnalazioni" TO "authenticated";



GRANT SELECT("stato") ON TABLE "public"."segnalazioni" TO "anon";
GRANT SELECT("stato") ON TABLE "public"."segnalazioni" TO "authenticated";



GRANT SELECT("created_at") ON TABLE "public"."segnalazioni" TO "anon";
GRANT SELECT("created_at") ON TABLE "public"."segnalazioni" TO "authenticated";



GRANT SELECT("moderato_at") ON TABLE "public"."segnalazioni" TO "anon";
GRANT SELECT("moderato_at") ON TABLE "public"."segnalazioni" TO "authenticated";



GRANT SELECT("nome") ON TABLE "public"."segnalazioni" TO "anon";
GRANT SELECT("nome") ON TABLE "public"."segnalazioni" TO "authenticated";



GRANT SELECT("facebook") ON TABLE "public"."segnalazioni" TO "anon";
GRANT SELECT("facebook") ON TABLE "public"."segnalazioni" TO "authenticated";



GRANT SELECT("instagram") ON TABLE "public"."segnalazioni" TO "anon";
GRANT SELECT("instagram") ON TABLE "public"."segnalazioni" TO "authenticated";



GRANT ALL ON TABLE "public"."storia_articoli" TO "anon";
GRANT ALL ON TABLE "public"."storia_articoli" TO "authenticated";
GRANT ALL ON TABLE "public"."storia_articoli" TO "service_role";



GRANT ALL ON TABLE "public"."storia_updates" TO "anon";
GRANT ALL ON TABLE "public"."storia_updates" TO "authenticated";
GRANT ALL ON TABLE "public"."storia_updates" TO "service_role";



GRANT ALL ON TABLE "public"."tipi_rifiuto" TO "anon";
GRANT ALL ON TABLE "public"."tipi_rifiuto" TO "authenticated";
GRANT ALL ON TABLE "public"."tipi_rifiuto" TO "service_role";



GRANT ALL ON TABLE "public"."traffico" TO "anon";
GRANT ALL ON TABLE "public"."traffico" TO "authenticated";
GRANT ALL ON TABLE "public"."traffico" TO "service_role";



GRANT ALL ON TABLE "public"."traffico_consumo" TO "anon";
GRANT ALL ON TABLE "public"."traffico_consumo" TO "authenticated";
GRANT ALL ON TABLE "public"."traffico_consumo" TO "service_role";



GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."traffico_iscrizioni" TO "anon";
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."traffico_iscrizioni" TO "authenticated";
GRANT ALL ON TABLE "public"."traffico_iscrizioni" TO "service_role";



GRANT ALL ON TABLE "public"."treni_corse" TO "anon";
GRANT ALL ON TABLE "public"."treni_corse" TO "authenticated";
GRANT ALL ON TABLE "public"."treni_corse" TO "service_role";



GRANT ALL ON TABLE "public"."treni_date" TO "anon";
GRANT ALL ON TABLE "public"."treni_date" TO "authenticated";
GRANT ALL ON TABLE "public"."treni_date" TO "service_role";



GRANT ALL ON TABLE "public"."treni_fermate" TO "anon";
GRANT ALL ON TABLE "public"."treni_fermate" TO "authenticated";
GRANT ALL ON TABLE "public"."treni_fermate" TO "service_role";



GRANT ALL ON TABLE "public"."treni_iscrizioni" TO "anon";
GRANT ALL ON TABLE "public"."treni_iscrizioni" TO "authenticated";
GRANT ALL ON TABLE "public"."treni_iscrizioni" TO "service_role";



GRANT ALL ON TABLE "public"."treni_meta" TO "anon";
GRANT ALL ON TABLE "public"."treni_meta" TO "authenticated";
GRANT ALL ON TABLE "public"."treni_meta" TO "service_role";



GRANT ALL ON TABLE "public"."treni_realtime" TO "anon";
GRANT ALL ON TABLE "public"."treni_realtime" TO "authenticated";
GRANT ALL ON TABLE "public"."treni_realtime" TO "service_role";



GRANT ALL ON TABLE "public"."vie" TO "anon";
GRANT ALL ON TABLE "public"."vie" TO "authenticated";
GRANT ALL ON TABLE "public"."vie" TO "service_role";



GRANT ALL ON TABLE "public"."zone_geo" TO "anon";
GRANT ALL ON TABLE "public"."zone_geo" TO "authenticated";
GRANT ALL ON TABLE "public"."zone_geo" TO "service_role";









ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";































