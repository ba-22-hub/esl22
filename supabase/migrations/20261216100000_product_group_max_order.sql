-- ESL22 — Limite par commande d'un produit à variantes (ticket #121, 16/12/2026).
-- Décision du 16/12 : un produit à variantes (ex. culotte menstruelle) se
-- commande dans un panier normal (poids minimum habituel), avec la limite
-- habituelle par commande, mais appliquée au modèle entier : toutes tailles,
-- couleurs… confondues. Sans cette colonne, la limite max_order de chaque
-- variante se contournait en panachant les variantes.
--
--   product_group.max_order   nombre maximal d'articles du modèle par commande,
--                             toutes variantes confondues ; vide = pas de
--                             limite globale (seule celle de chaque variante).
--
-- À passer sur test, puis en prod, AVANT de déployer le code.

alter table public.product_group
  add column if not exists max_order integer;

alter table public.product_group
  drop constraint if exists product_group_max_order_check;
alter table public.product_group
  add constraint product_group_max_order_check
    check (max_order is null or max_order >= 1);

notify pgrst, 'reload schema';

-- Retour arrière :
-- alter table public.product_group drop constraint if exists product_group_max_order_check;
-- alter table public.product_group drop column if exists max_order;
