-- Vigevano.city — "Proponi un evento": gli eventi inviati dai cittadini.
-- Entrano in public.eventi con stato 'in_attesa' (via Edge Function eventi-proponi, service role)
-- e vengono moderati su Telegram come segnalazioni/animali. Una volta approvati diventano
-- 'pubblicato' → compaiono nella sezione Eventi e nella rassegna FB (nessun post FB ad-hoc).

-- url non più obbligatorio: gli eventi proposti dai cittadini non hanno una pagina sorgente.
alter table public.eventi alter column url drop not null;

-- timestamp di moderazione (come segnalazioni) e nome di chi ha proposto (solo per il messaggio Telegram).
alter table public.eventi add column if not exists moderato_at timestamptz;
alter table public.eventi add column if not exists proposto_da text;

-- Nota: il vincolo UNIQUE su url resta valido (Postgres ammette più NULL), quindi la dedup
-- per url continua a funzionare per le fonti automatiche.
