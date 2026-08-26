-- Notifiche push per le allerte di Protezione Civile (zona di Vigevano, IM-12).
-- Iscrizioni per device (endpoint) + stato per dedup (no spam: si notifica solo su nuova allerta).

create table if not exists public.allerte_iscrizioni (
  endpoint   text primary key,
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz not null default now()
);

-- Riga singola di stato (id=1): ultimo livello/giorno notificato, per non rinotificare la stessa allerta.
create table if not exists public.allerte_stato (
  id            int primary key default 1,
  ultimo_liv    int not null default 0,
  ultima_data   text,            -- data (YYYY-MM-DD Europe/Rome) della previsione notificata
  notificato_at timestamptz,
  constraint allerte_stato_singola check (id = 1)
);
insert into public.allerte_stato (id) values (1) on conflict (id) do nothing;

-- Scrittura SOLO via Edge Function service_role (come le altre push): niente policy per anon.
alter table public.allerte_iscrizioni enable row level security;
alter table public.allerte_stato enable row level security;
