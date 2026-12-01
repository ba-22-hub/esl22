-- ESL22 — Demande des préparateurs de colis (01/12/2026).
-- Le récapitulatif envoyé à DPD (n° colis, point relais, contacts, poids) était
-- ressaisi à la main depuis l'étiquette PDF, d'où des erreurs. Ces informations
-- sont connues au moment où l'étiquette est générée (OrderTable.jsx) : on les
-- fige désormais dans la commande pour pouvoir les exporter.
--
--   parcelNumber        n° de colis renvoyé par DPD (rempli dès que le proxy
--                       le transmet, cf. en-tête X-Parcel-Number)
--   pickupPointName     nom du point relais au moment de l'expédition
--   pickupPointAddress  adresse (lignes 1 et 2)
--   pickupPointZip      code postal
--   pickupPointCity     commune
--   shippingWeightKg    poids brut déclaré à DPD (produits + emballage)
--
-- Le n° du point relais est déjà dans la colonne existante "pickupPoint".
-- À passer d'abord sur test (tzozmvnjrkiscdurtcis), puis en prod.

alter table public.cart
  add column if not exists "parcelNumber"       text,
  add column if not exists "pickupPointName"    text,
  add column if not exists "pickupPointAddress" text,
  add column if not exists "pickupPointZip"     text,
  add column if not exists "pickupPointCity"    text,
  add column if not exists "shippingWeightKg"   numeric(7,3);

-- Retour arrière :
-- alter table public.cart
--   drop column if exists "parcelNumber",
--   drop column if exists "pickupPointName",
--   drop column if exists "pickupPointAddress",
--   drop column if exists "pickupPointZip",
--   drop column if exists "pickupPointCity",
--   drop column if exists "shippingWeightKg";
