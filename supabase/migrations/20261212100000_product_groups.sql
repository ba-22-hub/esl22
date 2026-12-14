-- ESL22 — Variantes de produits (ticket #121, 12/12/2026).
-- Besoin : culotte menstruelle en 3 tailles × 2-3 couleurs × 3 flux, prix
-- pouvant varier selon la variante.
--
-- Principe : chaque variante reste une ligne normale de "products" (prix,
-- poids, stock, max_order, nom complet « Culotte menstruelle – M / Noir /
-- Fort »). Les variantes d'un même article sont rattachées à un modèle
-- (product_group) qui porte le nom, la description, la catégorie, l'image
-- unique et la liste des options. Panier, Stripe, decrement_stock, factures,
-- poids DPD et mails continuent donc de travailler sur des id de products,
-- sans modification.
--
--   product_group.options  tableau JSON des options et de leurs valeurs :
--     [{"name":"Taille","values":["S","M","L"]},
--      {"name":"Couleur","values":["Noir","Prune"]},
--      {"name":"Flux","values":["Faible","Moyen","Fort"]}]
--   products.group_id      modèle de rattachement (null = produit simple)
--   products.variant       valeurs choisies : {"Taille":"M","Couleur":"Noir","Flux":"Fort"}
--
-- Pas de limite par modèle : max_order par variante suffit.
-- À passer d'abord sur test (tzozmvnjrkiscdurtcis), puis en prod.

create table if not exists public.product_group (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  name        text not null,
  description text,
  category    text not null,
  image_name  text,
  options     jsonb not null default '[]'::jsonb
);

alter table public.products
  add column if not exists group_id uuid
    references public.product_group(id) on delete restrict,
  add column if not exists variant jsonb;

-- Une variante doit avoir ses valeurs, et une combinaison n'existe qu'une fois.
alter table public.products
  drop constraint if exists products_variant_needs_group;
alter table public.products
  add constraint products_variant_needs_group
    check ((group_id is null) = (variant is null));

create unique index if not exists products_group_variant_uniq
  on public.products (group_id, variant)
  where group_id is not null;

create index if not exists products_group_id_idx
  on public.products (group_id);

-- RLS : lecture publique (catalogue), écriture réservée aux admins,
-- sur le modèle des politiques de products.
alter table public.product_group enable row level security;

drop policy if exists "Public read access" on public.product_group;
create policy "Public read access" on public.product_group
  for select using (true);

drop policy if exists "Admins can read and write" on public.product_group;
create policy "Admins can read and write" on public.product_group
  using (auth.uid() in (select id from public."Admins"))
  with check (auth.uid() in (select id from public."Admins"));

grant select on public.product_group to anon, authenticated;
grant all on public.product_group to service_role;
grant insert, update, delete on public.product_group to authenticated;

-- Retour arrière :
-- drop index if exists public.products_group_id_idx;
-- drop index if exists public.products_group_variant_uniq;
-- alter table public.products drop constraint if exists products_variant_needs_group;
-- alter table public.products drop column if exists variant, drop column if exists group_id;
-- drop table if exists public.product_group;
