-- Vigevano.city — notifica Telegram su nuova segnalazione (Piano B).
-- Sostituisce i Database Webhooks (che richiedono lo schema supabase_functions):
-- usa un trigger + pg_net per chiamare direttamente la Edge Function.

create extension if not exists pg_net;

create or replace function public.notifica_segnalazione()
returns trigger
language plpgsql
security definer
as $$
begin
  perform net.http_post(
    url := 'https://<PROJECT_REF>.supabase.co/functions/v1/segnalazioni-moderazione', -- ⬅️ il ref del TUO progetto Supabase
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      -- il gateway Edge Functions richiede l'apikey anche con Verify JWT off
      'apikey', '<PUBLISHABLE_KEY>',                -- ⬅️ la publishable/anon key del TUO progetto
      'Authorization', 'Bearer <PUBLISHABLE_KEY>',  -- ⬅️ la publishable/anon key del TUO progetto
      -- Sostituire col MOD_SECRET corrente (vedi Supabase Secrets). NON committare il valore.
      -- Se si ruota MOD_SECRET, aggiornare anche questa funzione (e notifica_animale).
      'x-mod-secret', '<MOD_SECRET>'
    ),
    body := jsonb_build_object('record', to_jsonb(NEW))
  );
  return NEW;
end;
$$;

drop trigger if exists trg_notifica_segnalazione on public.segnalazioni;
create trigger trg_notifica_segnalazione
  after insert on public.segnalazioni
  for each row execute function public.notifica_segnalazione();
