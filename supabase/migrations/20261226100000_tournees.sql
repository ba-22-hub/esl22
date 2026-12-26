-- lerayon56 (BA56) — tournées du camion et communes desservies (26/12/2026).
-- Première brique des pré-commandes : sans lien avec le « colis urgent ».
--
--   Commune         commune desservie, avec son unique point d'arrêt
--   Tournee         un passage du camion à une date, avec sa limite de commande
--   TourneeCommune  communes desservies par une tournée donnée
--
-- Deux automatismes, à la création d'une tournée :
--   - limite de commande vide → jeudi 12 h (heure de Paris) qui précède ;
--   - toutes les communes actives sont rattachées. L'admin retire celles qui
--     ne sont pas desservies ce jour-là.
--
-- À passer sur la base BA56 (kwnzybxfzvpnrbjngpmo) uniquement : en mode dpd,
-- le site esl22 n'utilise pas ces tables.

begin;

create table public."Commune" (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (btrim(name) <> ''),
  "postalCode" text not null check ("postalCode" ~ '^[0-9]{5}$'),
  "stopPlace"  text,
  active       boolean not null default true,
  created_at   timestamptz not null default now(),
  unique (name, "postalCode")
);
comment on column public."Commune"."stopPlace" is
  'Lieu où le camion s''arrête (ex : parking de la salle des fêtes)';
comment on column public."Commune".active is
  'false = commune qui n''est plus desservie ; conservée pour l''historique';

create table public."Tournee" (
  id              uuid primary key default gen_random_uuid(),
  date            date not null unique,
  "orderDeadline" timestamptz not null,
  status          text not null default 'ouverte'
                    check (status in ('ouverte', 'annulee', 'cloturee')),
  created_at      timestamptz not null default now(),
  -- La limite tombe au plus tard le matin de la tournée.
  constraint tournee_deadline_before_date
    check ("orderDeadline" < ((date + time '12:00') at time zone 'Europe/Paris'))
);
comment on column public."Tournee"."orderDeadline" is
  'Heure limite pour commander, modifier ou annuler. Par défaut : jeudi 12 h.';

create table public."TourneeCommune" (
  "tourneeId" uuid not null references public."Tournee"(id) on delete cascade,
  "communeId" uuid not null references public."Commune"(id) on delete restrict,
  primary key ("tourneeId", "communeId")
);
create index tournee_commune_commune_idx on public."TourneeCommune" ("communeId");

-- Limite par défaut : dernier jeudi strictement avant la tournée, à 12 h.
-- isodow : lundi = 1 … jeudi = 4. Pour un lundi, on recule de 4 jours.
create function public.tournee_default_deadline()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new."orderDeadline" is null then
    new."orderDeadline" :=
      ((new.date - ((extract(isodow from new.date)::int + 2) % 7 + 1)) + time '12:00')
        at time zone 'Europe/Paris';
  end if;
  return new;
end;
$$;
create trigger trg_tournee_default_deadline
  before insert on public."Tournee"
  for each row execute function public.tournee_default_deadline();

create function public.tournee_attach_communes()
returns trigger language plpgsql set search_path = '' as $$
begin
  insert into public."TourneeCommune" ("tourneeId", "communeId")
    select new.id, c.id from public."Commune" c where c.active;
  return null;
end;
$$;
create trigger trg_tournee_attach_communes
  after insert on public."Tournee"
  for each row execute function public.tournee_attach_communes();

-- RLS : lecture pour les personnes connectées, écriture réservée aux admins.
do $$
declare t text;
begin
  foreach t in array array['Commune', 'Tournee', 'TourneeCommune'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "Lecture connectés" on public.%I for select to authenticated using (true)', t);
    execute format('create policy "Écriture admins" on public.%I for all to authenticated
                    using (auth.uid() in (select id from public."Admins"))
                    with check (auth.uid() in (select id from public."Admins"))', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

commit;

notify pgrst, 'reload schema';

-- Retour arrière :
-- drop table if exists public."TourneeCommune", public."Tournee", public."Commune";
-- drop function if exists public.tournee_default_deadline(), public.tournee_attach_communes();
