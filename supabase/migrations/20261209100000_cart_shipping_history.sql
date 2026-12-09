-- ESL22 — Retour arrière d'une expédition (09/12/2026).
-- Cas réel : un colis endommagé par DPD a dû être renvoyé ; il fallait une
-- nouvelle étiquette DPD, donc repasser la commande au statut "paid" (bricolé
-- à la main dans la base). OrderTable.jsx propose désormais un bouton
-- « Nouvelle étiquette » qui fait ce retour arrière proprement.
--
-- Avant de vider les champs de l'expédition annulée (n° de colis, étiquette,
-- point relais figé, poids), on les archive dans shippingHistory : le n° du
-- colis endommagé/perdu reste ainsi disponible pour la réclamation DPD.
--
--   shippingHistory  tableau JSON, une entrée par expédition annulée :
--                    { date, fromStatus, reason, parcelNumber,
--                      referenceNumber, labelFileName, shippingWeightKg,
--                      pickupPointName }
--
-- À passer d'abord sur test (tzozmvnjrkiscdurtcis), puis en prod.

alter table public.cart
  add column if not exists "shippingHistory" jsonb not null default '[]'::jsonb;

-- Retour arrière :
-- alter table public.cart drop column if exists "shippingHistory";
