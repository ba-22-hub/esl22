-- lerayon56 (BA56) — modifier ou annuler sa commande, limite paramétrable (27/12/2026).
--
-- Limite de commande
--   constants.tourneeDeadlineDay   jour, 1 = lundi … 7 = dimanche (4 = jeudi)
--   constants.tourneeDeadlineHour  heure de Paris, 0 à 23 (12)
--   Réglées dans l'admin, page Tournées. Elles servent à la création d'une
--   tournée ; la limite de chaque tournée reste modifiable séparément.
--
-- Commande
--   save_tournee_order()    crée une commande, ou modifie celle donnée en p_order
--                           (remplace create_tournee_order)
--   cancel_tournee_order()  supprime la commande
--   Les deux rendent le stock et les compteurs de l'ancienne version. Elles sont
--   possibles tant que la commande est « Enregistrée » et la limite non passée,
--   ou si la tournée a été annulée.
--
-- cart."quotaWeight" / "quotaMonth" : poids compté dans le quota, et mois où il
-- l'a été. Les compteurs repartent à zéro le 1er : une commande de décembre
-- annulée en janvier ne doit rien retirer aux compteurs de janvier.
--
-- À passer sur la base BA56 (kwnzybxfzvpnrbjngpmo) uniquement, après
-- 20261226180000_commande_tournee.sql. Peut être relancée.

begin;

-- 1. Limite de commande ------------------------------------------------------

insert into public.constants (name, value, unit) values
  ('tourneeDeadlineDay', 4, 'jour'),
  ('tourneeDeadlineHour', 12, 'h')
on conflict (name) do nothing;

-- Limite d'une tournée : dernier jour choisi strictement avant sa date.
create or replace function public.tournee_deadline_for(p_date date)
returns timestamptz language sql stable set search_path = '' as $$
  select ((p_date - ((extract(isodow from p_date)::int - c.day - 1 + 7) % 7 + 1))
          + make_interval(hours => c.hour)) at time zone 'Europe/Paris'
    from (select coalesce(max(value) filter (where name = 'tourneeDeadlineDay'), 4)::int as day,
                 coalesce(max(value) filter (where name = 'tourneeDeadlineHour'), 12)::int as hour
            from public.constants) c;
$$;

create or replace function public.tournee_default_deadline()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new."orderDeadline" is null then
    new."orderDeadline" := public.tournee_deadline_for(new.date);
  end if;
  return new;
end;
$$;

-- Enregistre le réglage ; p_apply l'applique aussi aux tournées ouvertes à venir.
-- Les droits sont ceux de l'appelant : seuls les admins peuvent écrire.
create or replace function public.set_tournee_deadline(p_day int, p_hour int, p_apply boolean)
returns void language plpgsql set search_path = '' as $$
begin
  if p_day not between 1 and 7 or p_hour not between 0 and 23 then
    raise exception 'Jour ou heure invalide.';
  end if;
  update public.constants set value = p_day where name = 'tourneeDeadlineDay';
  if not found then
    raise exception 'Réglage réservé aux administrateurs.';
  end if;
  update public.constants set value = p_hour where name = 'tourneeDeadlineHour';
  if p_apply then
    update public."Tournee" set "orderDeadline" = public.tournee_deadline_for(date)
     where status = 'ouverte' and date > (now() at time zone 'Europe/Paris')::date;
  end if;
end;
$$;
revoke all on function public.set_tournee_deadline(int, int, boolean) from public, anon;
grant execute on function public.set_tournee_deadline(int, int, boolean) to authenticated;

-- 2. Suivi du quota ----------------------------------------------------------

-- Mois en cours, en UTC comme la tâche reset_user_counters_monthly.
create or replace function public.quota_month(p_at timestamptz default now())
returns date language sql stable set search_path = '' as $$
  select date_trunc('month', p_at at time zone 'UTC')::date;
$$;

alter table public.cart
  add column if not exists "quotaWeight" numeric,
  add column if not exists "quotaMonth" date;

-- Commandes de tournée déjà enregistrées
update public.cart c
   set "quotaMonth" = public.quota_month(c.created_at),
       "quotaWeight" = coalesce((select sum((e->>'weight')::numeric * (e->>'quantity')::int)
                                   from jsonb_array_elements(c.content::jsonb) e), 0)
                     + coalesce((select value::numeric from public.constants where name = 'packagingWeight'), 0)
 where c."tourneeId" is not null and c."quotaMonth" is null;

-- 3. Modifier, annuler -------------------------------------------------------

-- Vérifie qu'une commande peut encore changer, puis rend son stock et ses
-- compteurs. Usage interne : appelée par les deux fonctions qui suivent.
create or replace function public.release_tournee_order(p_order uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_order   public.cart%rowtype;
  v_tournee public."Tournee"%rowtype;
begin
  select * into v_order from public.cart
   where id = p_order and client_id = p_user and "tourneeId" is not null for update;
  if not found then
    raise exception 'Cette commande n''existe plus.';
  end if;
  select * into v_tournee from public."Tournee" where id = v_order."tourneeId" for share;
  if v_order.status::text <> 'paid' then
    raise exception 'Votre commande est déjà en préparation : elle ne peut plus être changée.';
  end if;
  if v_tournee.status <> 'annulee'
     and (v_tournee.status <> 'ouverte' or v_tournee."orderDeadline" <= now()) then
    raise exception 'L''heure limite est passée : votre commande ne peut plus être changée.';
  end if;

  perform 1 from public.products
    where id::text in (select e->>'id' from jsonb_array_elements(v_order.content::jsonb) e)
    order by id for update;
  update public.products p set stock = p.stock + (e->>'quantity')::int
    from jsonb_array_elements(v_order.content::jsonb) e where p.id::text = e->>'id';

  if v_order."quotaMonth" = public.quota_month() then
    update public."User"
       set current_weight = greatest(0, current_weight - v_order."quotaWeight"),
           current_price  = greatest(0, current_price - v_order.price),
           current_order  = greatest(0, current_order - 1)
     where id = p_user;
  end if;
end;
$$;
revoke all on function public.release_tournee_order(uuid, uuid) from public, anon, authenticated;

create or replace function public.cancel_tournee_order(p_order uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public."User" where id = auth.uid() for update;
  if not found then
    raise exception 'Vous devez être connecté.';
  end if;
  perform public.release_tournee_order(p_order, auth.uid());
  delete from public.cart where id = p_order;
end;
$$;
revoke all on function public.cancel_tournee_order(uuid) from public, anon;
grant execute on function public.cancel_tournee_order(uuid) to authenticated;

-- Mêmes contrôles que create_tournee_order, avec la modification en plus.
-- p_items : contenu du panier, { "<id produit>": quantité, … }
drop function if exists public.create_tournee_order(jsonb, uuid, uuid);
create or replace function public.save_tournee_order(
  p_items jsonb, p_tournee uuid, p_commune uuid, p_order uuid default null)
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

  -- 1 bis. Modification : l'ancienne commande est d'abord « rendue » (stock et
  --    compteurs). Si un contrôle échoue plus bas, tout est annulé et elle
  --    reste telle qu'elle était. Les produits de l'ancienne et de la nouvelle
  --    version sont verrouillés ensemble, toujours dans le même ordre.
  if p_order is not null then
    perform 1 from public.products
      where id::text in (select jsonb_object_keys(case when jsonb_typeof(p_items) = 'object' then p_items else '{}' end)
                         union
                         select e->>'id' from public.cart c, jsonb_array_elements(c.content::jsonb) e
                          where c.id = p_order and c.client_id = v_user.id)
      order by id for update;
    perform public.release_tournee_order(p_order, v_user.id);
    select * into v_user from public."User" where id = v_user.id;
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
  if p_order is null then
    insert into public.cart (client_id, content, price, delivered, "tourneeId", "communeId", "quotaWeight", "quotaMonth")
      values (v_user.id, v_content, v_price, false, p_tournee, p_commune, v_weight, public.quota_month())
      returning id into v_order_id;
  else
    update public.cart
       set content = v_content, price = v_price, "tourneeId" = p_tournee, "communeId" = p_commune,
           "quotaWeight" = v_weight, "quotaMonth" = public.quota_month()
     where id = p_order
     returning id into v_order_id;
  end if;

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
revoke all on function public.save_tournee_order(jsonb, uuid, uuid, uuid) from public, anon;
grant execute on function public.save_tournee_order(jsonb, uuid, uuid, uuid) to authenticated;

commit;

notify pgrst, 'reload schema';
