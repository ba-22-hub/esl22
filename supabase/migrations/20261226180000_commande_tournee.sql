-- lerayon56 (BA56) — commande pour une tournée, payée à la livraison (26/12/2026).
--
-- cart."tourneeId" / "communeId"  tournée et commune de livraison
-- create_tournee_order()          enregistre la commande d'un seul bloc :
--   contrôles (droits, limite de commande, stock, maximums, poids, quota),
--   insertion, décompte du stock et des compteurs. Au moindre refus, rien
--   n'est enregistré et le message en français est affiché tel quel.
--
-- Prix et poids sont relus dans products : le navigateur n'envoie que les
-- quantités. Le statut reste celui par défaut (« paid »), affiché
-- « Enregistrée » pour une commande de tournée.
--
-- À passer sur la base BA56 (kwnzybxfzvpnrbjngpmo) uniquement, après
-- 20261226100000_tournees.sql. Peut être relancée.

begin;

alter table public.cart
  add column if not exists "tourneeId" uuid references public."Tournee"(id) on delete restrict,
  add column if not exists "communeId" uuid references public."Commune"(id) on delete restrict;

-- Empêche de retirer d'une tournée une commune où des commandes sont passées.
alter table public.cart drop constraint if exists cart_tournee_commune_fkey;
alter table public.cart
  add constraint cart_tournee_commune_fkey foreign key ("tourneeId", "communeId")
    references public."TourneeCommune" ("tourneeId", "communeId") on delete restrict;

create index if not exists cart_tournee_idx on public.cart ("tourneeId", "communeId");

-- Une commande de tournée ne se crée que par la fonction ci-dessous.
drop policy if exists "Tournée : création par la fonction" on public.cart;
create policy "Tournée : création par la fonction" on public.cart
  as restrictive for insert to anon, authenticated
  with check ("tourneeId" is null);

-- p_items : contenu du panier, { "<id produit>": quantité, … }
create or replace function public.create_tournee_order(p_items jsonb, p_tournee uuid, p_commune uuid)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_user      public."User"%rowtype;
  v_tournee   public."Tournee"%rowtype;
  v_line      record;
  v_content   jsonb;
  v_price     numeric;
  v_weight    numeric;
  v_packaging numeric;
  v_min       numeric;
  v_max       numeric;
  v_order_id  uuid;
begin
  -- 1. La personne et ses droits. La ligne est verrouillée : deux commandes
  --    simultanées ne peuvent pas dépasser le quota ensemble.
  select * into v_user from public."User" where id = auth.uid() for update;
  if not found then
    raise exception 'Vous devez être connecté pour commander.';
  end if;
  if not v_user.has_right
     or v_user.end_right < (now() at time zone 'Europe/Paris')::date then
    raise exception 'Votre compte n''est pas actif. Contactez le service social qui vous accompagne.';
  end if;

  -- 2. La tournée, encore ouverte, et la commune desservie.
  select * into v_tournee from public."Tournee" where id = p_tournee for share;
  if not found or v_tournee.status <> 'ouverte' then
    raise exception 'Cette tournée n''est plus disponible.';
  end if;
  if v_tournee."orderDeadline" <= now() then
    raise exception 'L''heure limite de commande pour cette tournée est passée.';
  end if;
  if not exists (select 1 from public."TourneeCommune"
                  where "tourneeId" = p_tournee and "communeId" = p_commune) then
    raise exception 'Cette commune n''est pas desservie par la tournée.';
  end if;

  -- 3. Le panier. Produits verrouillés, toujours dans le même ordre.
  if p_items is null or jsonb_typeof(p_items) <> 'object' or p_items = '{}'::jsonb then
    raise exception 'Votre panier est vide.';
  end if;
  if exists (select 1 from jsonb_each_text(p_items) where value !~ '^[1-9][0-9]{0,3}$') then
    raise exception 'Le panier contient une quantité invalide.';
  end if;
  perform 1 from public.products
    where id::text in (select jsonb_object_keys(p_items)) order by id for update;

  for v_line in
    select p.id, p.name, p.stock, p.max_order, i.value::int as qty
      from jsonb_each_text(p_items) i
      left join public.products p on p.id::text = i.key
     order by p.name
  loop
    if v_line.id is null then
      raise exception 'Un produit du panier n''existe plus. Retirez-le du panier.';
    elsif v_line.stock < v_line.qty then
      raise exception 'Stock insuffisant pour « % » : il en reste %.', v_line.name, greatest(v_line.stock, 0);
    elsif v_line.qty > v_line.max_order then
      raise exception 'Vous ne pouvez pas commander plus de % « % ».', v_line.max_order, v_line.name;
    end if;
  end loop;

  -- Produits à variantes : limite du modèle, toutes variantes confondues (#121).
  for v_line in
    select g.name, g.max_order
      from jsonb_each_text(p_items) i
      join public.products p on p.id::text = i.key
      join public.product_group g on g.id = p.group_id
     where g.max_order is not null
     group by g.id, g.name, g.max_order
    having sum(i.value::int) > g.max_order
  loop
    raise exception 'Vous ne pouvez pas commander plus de % « % », toutes variantes confondues.',
      v_line.max_order, v_line.name;
  end loop;

  select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'salePrice', p."salePrice",
                                      'weight', p.weight, 'quantity', i.value::int) order by p.name),
         round(sum(p."salePrice"::numeric * i.value::int), 2),
         sum(p.weight::numeric * i.value::int)
    into v_content, v_price, v_weight
    from jsonb_each_text(p_items) i
    join public.products p on p.id::text = i.key;

  -- 4. Poids du panier et quota du mois, comme dans Cart.jsx (0 = pas de limite).
  select max(value) filter (where name = 'packagingWeight'),
         max(value) filter (where name = 'minCartWeight'),
         max(value) filter (where name = 'maxCartWeight')
    into v_packaging, v_min, v_max
    from public.constants;
  v_weight := v_weight + coalesce(v_packaging, 0);

  if v_weight < coalesce(v_min, 0) then
    raise exception 'Votre panier est trop léger : il doit peser au moins % kg.', trim_scale(round(v_min / 1000, 2));
  end if;
  if coalesce(v_max, 0) > 0 and v_weight > v_max then
    raise exception 'Votre panier est trop lourd : il doit peser au plus % kg.', trim_scale(round(v_max / 1000, 2));
  end if;
  if coalesce(v_user.weight_limit, 0) > 0
     and coalesce(v_user.current_weight, 0) + v_weight > v_user.weight_limit then
    raise exception 'Ce panier dépasse votre quota du mois.';
  end if;

  -- 5. Enregistrement.
  insert into public.cart (client_id, content, price, delivered, "tourneeId", "communeId")
    values (v_user.id, v_content, v_price, false, p_tournee, p_commune)
    returning id into v_order_id;

  update public.products p set stock = p.stock - i.value::int
    from jsonb_each_text(p_items) i where p.id::text = i.key;

  update public."User"
     set current_weight = coalesce(current_weight, 0) + v_weight,
         current_price  = coalesce(current_price, 0) + v_price,
         current_order  = coalesce(current_order, 0) + 1
   where id = v_user.id;

  return v_order_id;
end;
$$;
revoke all on function public.create_tournee_order(jsonb, uuid, uuid) from public, anon;
grant execute on function public.create_tournee_order(jsonb, uuid, uuid) to authenticated;

commit;

notify pgrst, 'reload schema';

-- Retour arrière :
-- drop function if exists public.create_tournee_order(jsonb, uuid, uuid);
-- drop policy if exists "Tournée : création par la fonction" on public.cart;
-- alter table public.cart drop column if exists "tourneeId", drop column if exists "communeId";
