## V26 => V27 - 2026-12-27 et test-4.8.2 => test-4.8.3 (reprise suite à ligne Participation solidaire dans la commande 
- Traitement du ticket #118 => total-ligne-commande


## V25 - 2026-12-20 et test-4.8.1
- Produits avec variantes (#121) : un produit peut exister en plusieurs tailles, couleurs, flux… Dans l'admin, « Ajouter un produit » demande s'il a des variantes ; « Générer les variantes » crée toutes les combinaisons, chacune avec son prix, son poids et son stock. Bouton « Gérer les variantes » pour modifier prix et stocks de toutes les variantes sur un écran.
- Catalogue : une seule carte par produit à variantes (« à partir de X € »), choix taille / couleur / flux dans la fiche, combinaisons épuisées barrées.
- Limite par commande pour tout le modèle, toutes variantes confondues (ex. 3 culottes au plus) ; poids minimum du panier inchangé.
- Panier, paiement, facture, étiquette DPD et mails inchangés : chaque variante est un produit ordinaire.
- Migrations : table product_group, colonnes products.group_id / products.variant, product_group.max_order
- Nouvelle identité ESL22 (logos, favicons, pied de page) et partenaire Electro Dépôt sur la page d'accueil


## V23 - 2026-12-12
- Commandes : bouton « ↩ Nouvelle étiquette » pour renvoyer un colis endommagé, perdu ou retourné (#119). La commande repasse de « expédiée » à « payée », l'expédition annulée est archivée (n° colis, étiquette, poids, relais) et la nouvelle étiquette est enregistrée sous label-{id}-R{n}.pdf ; le stock n'est pas modifié. Migration : colonne cart.shippingHistory
- Facture : produits regroupés par rayon (légumes, fruits, féculents, conserves, hygiène, autre), avec le nombre d'articles et le poids de chaque rayon (#120). S'applique aux nouvelles factures.


## V19 et test-4.7.7 - 2026-12-02
- Récap colis : poids total, téléphone destinataire, n° colis DPD et point relais enregistrés ; export Excel
- sendmail : expéditeur réglé dans les templates Brevo
- Information Bénéficiaire visible par le bénéficiaire


## [test-4.6.3] - 2026-10-06
### Corrigé
- **Paiement refusé au-delà d'une dizaine d'articles.** Le panier était transmis à Stripe sous forme d'identifiants et de quantités ; un identifiant UUID occupant 36 caractères, la limite de 500 caractères par métadonnée était dépassée et la transaction échouait. Le panier est désormais déposé dans une nouvelle table `PendingCheckout` avant la redirection, Stripe n'en recevant plus que la référence — taille fixe, quel que soit le nombre d'articles. La ligne est supprimée une fois la commande enregistrée, et un passage quotidien à 3 h élimine les paiements abandonnés.
- **`create-checkout-session` : paramètre `payment_method_types` retiré**, Stripe ne l'acceptant plus — les moyens de paiement se règlent désormais depuis leur tableau de bord. Le défaut était latent : la fonction tournait encore sur un ancien paquet, et tout redéploiement, même sans rapport, aurait interrompu les paiements.
- **Version de la bibliothèque Stripe figée à 23.0.0** dans `create-checkout-session` et `retrieve-checkout-session`. L'import en `@latest` faisait évoluer le code au gré des redéploiements, sans modification de notre part — c'est ce qui a provoqué la rupture ci-dessus.

### Sécurité
- Le montant de la commande est recalculé à partir des tarifs lus en base, et non repris de la valeur transmise par le navigateur.

## [test-4.6.2] - 2026-10-04
### Supprimé
- Références à l'ancien réseau dans les CGU, la politique de confidentialité
  et le contenu de la page « Qui sommes-nous ».
- Images non utilisées du dossier `Photos`, dont un doublon de 3,7 Mo.


## V16 - 2026-09-25
- merge depuis branche develop (reprise complet du design du site)


## [test-4.6.1] - 2026-09-19
### Modifié
- Palette reprise des couleurs des Côtes-d'Armor : bleu `#1B62D4` et vert `#0F8140`,
  l'orange des Banques Alimentaires conservé pour les boutons et les actions.
- Pages d'accueil, « Qui sommes-nous », « Comment ça marche » et « Toujours plus » :
  les images passent en filigrane du bandeau plutôt qu'en bande pleine, ce qui
  resserre les pages de plusieurs centaines de pixels. Sections secondaires sur
  dégradé du blanc vers le vert.
- Pages légales lisibles sur mobile : titres de taille progressive et marges
  adaptées, là où `text-5xl` et `p-32` fixes débordaient sur petit écran.
- Nouveau composant `ScrollToTop` : retour en haut de page à chaque changement
  d'adresse, pour tout le site.
 - ajustements pour mobile 


## [test-4.6.0] - 2026-09-18
- merge depuis branche feature/couleurs-cotes-armor 
- retrait de toute notion rayon 
- changement des couleurs en s'inspirant du drapeau des Côtes d'Armor

## v15 - 2026-09-12 (esl22.fr)
- Merge de l'étape 2 dans la branche main
- ### Corrigé 
- **Réinitialisation de mot de passe** : le parcours était inopérant. Le secret `VITE_API_URL`, utilisé par `retrieve-password` pour construire l'adresse de retour, portait l'adresse interne du conteneur en production et n'existait pas sur l'environnement de test — produisant dans ce dernier cas une URL `undefinedreset-password` silencieusement rejetée. Corrigé sur les deux environnements, avec `https://www.esl22.fr/` en production : le domaine ne sert les routes internes qu'avec le préfixe `www`.
## [test-4.5.1] - 2026-09-01
### Ajouté


- "colis urgent: signaler une adresse déjà utilisée dès la saisie de la fiche

- Une personne inscrite à l'épicerie dispose de son propre compte : la délégation
- lui est impossible. Le centre social ne l'apprenait qu'en tentant d'autoriser,
- après avoir créé la fiche et parfois passé des commandes.

- Fonction email_belongs_to_existing_account : répond par oui ou non, le centre
  social n'ayant aucun accès à la table User et n'ayant pas à savoir qui est
  inscrit à l'épicerie
- Avertissement à la création et à la modification, pastille dans la liste,
  explication dans le détail, bouton Autoriser désactivé
- AuthorContext : maybeSingle() sur Admins, single() renvoyant une erreur 406
  à chaque connexion d'un compte non administrateur"


## [test-4.5.0] - 2026-08-28

### Ajouté
- **Colis urgent, seconde étape** : un centre social peut autoriser une personne qu'il accompagne à composer elle-même son colis, plutôt que de commander à sa place.
  - Table `UrgentAuthorization` : autorisation accordée par un centre social, bornée par un plafond de dépense et une échéance. Deux dispositifs partagent le même mécanisme et ne diffèrent que par leurs paramètres — colis urgent (48 h, une commande) et chèque d'accompagnement (durée saisie, 30 jours par défaut, plusieurs commandes jusqu'à épuisement). Les frais de livraison s'imputent sur le montant accordé.
  - Fonction `consume_urgent_authorization()` : décompte du montant à l'enregistrement d'une commande, sous verrou de ligne — deux commandes simultanées ne peuvent pas dépasser le plafond ensemble.
  - Type de compte `urgent` sur `User` : créé automatiquement au premier octroi, sans mot de passe, l'accès se faisant uniquement par lien. Colonnes `UrgentBeneficiary.userId`, `cart.billingClientId` et `cart.urgentAuthorizationId`.
  - Edge Function `authorize-urgent-beneficiary` : crée le compte si nécessaire, enregistre l'autorisation, génère un lien de connexion (`auth.admin.generateLink`) et l'envoie via Brevo. Le SMTP intégré de Supabase, limité en volume et sans personnalisation possible, n'aurait pas convenu.
  - Edge Function `create-authorized-order` : enregistre la commande sans passer par Stripe, décompte le montant accordé, et rattache la facture au centre social via `billingClientId` figé sur la commande — une personne peut être aidée successivement par des centres différents, les factures déjà émises doivent rester justes.
  - Edge Function `request-urgent-link` : renvoie un lien à une personne dont l'autorisation court encore. Le lien reçu ne vaut que quelques heures, alors qu'un chèque peut courir plusieurs semaines.
  - Edge Function `sync-urgent-beneficiary` : reporte sur le compte les coordonnées modifiées sur la fiche, adresse de connexion comprise (`auth.users`). Sans cela, une adresse corrigée n'aurait pas atteint l'étiquette de transport, et les liens suivants seraient partis à l'ancienne adresse.
  - Pages `AccesUrgent.jsx` (atterrissage du lien, vérification de l'autorisation, marquage de la première ouverture) et `DemanderUnLien.jsx` (demande d'un nouveau lien, accessible sans connexion).
  - `Cart.jsx` : montant restant affiché en permanence, contrôle du plafond à la validation, et seuil de poids selon le dispositif — 8 kg pour un colis urgent, 4 kg pour un chèque, un envoi en urgence ne se justifiant qu'au-delà d'un certain volume.
  - `UrgentBeneficiaryTable.jsx` : octroi d'une autorisation, suivi du montant restant et de l'ouverture du lien, annulation avec fermeture immédiate de l'accès.
  - `Delivery.jsx` : le centre social voit les commandes qu'il finance, distinguées de celles qu'il a lui-même composées.
  - Templates Brevo 13 (invitation adressée au bénéficiaire) et 14 (commande passée par le bénéficiaire, avec le solde restant).
  - Constantes `urgentAuthHours` et `capDefaultHours`, modifiables depuis l'écran d'administration.

### Corrigé
- **`handle_rights_lifecycle()`** : les comptes `urgent` sont exclus du cycle de droits, au même titre que les comptes `mds`. Traités comme des bénéficiaires ordinaires, ils étaient suspendus dès que `end_right` était dépassé — y compris lorsqu'une autorisation plus longue courait encore. Un troisième cas ferme désormais leur accès lorsqu'ils n'ont plus d'autorisation en cours, ce qui remplace pour eux la notion de fin de droits.
- **`authorize-urgent-beneficiary`** : `end_right` est aligné sur la nouvelle échéance à chaque octroi. Il n'était écrit qu'à la création du compte : une personne ayant reçu un colis urgent puis un chèque restait bloquée sur l'échéance des 48 heures.
- **Annulation d'une autorisation** : l'accès est fermé dans le même mouvement, via `cancel_urgent_authorization()`. Le compte restait ouvert jusqu'au passage du traitement quotidien, laissant composer un panier pour rien.
- **Adresse déjà utilisée** : une adresse électronique correspondant à un compte de l'épicerie est refusée avec un message explicite, au lieu d'une erreur technique.

### Sécurité
- `request-urgent-link` répond invariablement la même chose, que l'adresse soit connue ou non : distinguer les deux cas permettrait de découvrir, par essais successifs, qui bénéficie de l'aide alimentaire. Le lien n'est délivré qu'aux comptes `urgent` disposant d'une autorisation active, et envoyé à l'adresse enregistrée sur la fiche plutôt qu'à celle saisie.
- Les fonctions de l'étape 2 restreignent les origines autorisées à une liste connue, au lieu de refléter celle de la requête ou d'utiliser un joker.
- Policy `mds_view_billed_carts` sur `cart` : le centre social consulte, en lecture seule, les commandes qui lui sont facturées.
- Les fonctions `mark_authorization_opened()` et `cancel_urgent_authorization()` retrouvent l'autorisation à partir de l'utilisateur connecté ou vérifient l'appartenance, sans jamais se fier à un identifiant fourni par l'appelant.

>>>>>>> feature/colis_urgents_etape2
## [test-4.4.1] - 2026-08-19
### Corrigé
- **`create-invoice`** : ajout de la date sur les factures, mention obligatoire jusqu'ici absente. La date retenue est celle de la commande (`cart.created_at`) et non celle de la génération du document, afin qu'une facture regénérée porte la même date que l'originale.
- **`Delivery.jsx`** : les commandes urgentes n'étaient pas distinguables dans « Mes livraisons » côté centre social — le bénéficiaire destinataire est désormais indiqué.

## [test-4.4.0] - 2026-08-16
### Ajouté
- **Fonctionnalité « colis urgent » (étape 1)** : un centre social peut commander pour une personne accompagnée en urgence, sans paiement en ligne.
  - Colonne `accountType` (table `User`) distinguant `beneficiary` (défaut) et `mds` (centre social), avec contrainte `CHECK`. Un compte MDS est créé sans quotas (`weight_limit`/`price_limit`/`order_limit` à `NULL` = illimité) et actif immédiatement.
  - Table `UrgentBeneficiary` : fiches des bénéficiaires en urgence, gérées par le centre social, sans compte utilisateur ni authentification propre. `phone` obligatoire (notification DPD), `email` facultatif, adresse de livraison portée par la fiche.
  - Colonnes `isUrgent`, `urgentBeneficiaryId` (FK, `ON DELETE SET NULL`) et `urgentBeneficiaryName` sur la table `cart`. Le nom est conservé en instantané pour que l'historique et les factures restent lisibles après modification ou suppression de la fiche.
  - Nouvelle Edge Function `create-urgent-order` : enregistre la commande sans passer par Stripe (insertion `cart`, décrément des stocks en `allSettled`, mise à jour des compteurs, facture au centre social, notifications). Vérifie l'habilitation MDS de l'appelant et la propriété de la fiche, et **recalcule prix et poids depuis la table `products`** — aucun paiement ne venant attester des montants transmis par le client.
  - Nouveau composant `UrgentBeneficiaryTable.jsx` : CRUD complet pour le centre social, consultation seule pour un admin (avec identification du centre social propriétaire). Accessible via `/urgent-beneficiaries` (client) et `/admin/urgent-beneficiaries` (dashboard).
  - Contexte de commande urgente dans `CartContext` (`urgentBeneficiary`, `startUrgentOrder`, `clearUrgentOrder`), persisté en `sessionStorage` : survit à un rafraîchissement de page en pleine composition du panier, mais pas à la fermeture du navigateur. Bandeau de rappel permanent (`UrgentOrderBanner.jsx`).
  - Constante `urgentWeightMin` (8000 g) : poids minimal spécifique aux colis urgents, remplaçant `minCartWeight` (4000 g) pour ce parcours ; `maxCartWeight` inchangé. Éditable dans les paramètres admin (`ProductTable.jsx`).
  - Template Brevo 12 : confirmation adressée au centre social, mentionnant le bénéficiaire concerné. Le bénéficiaire reçoit le template 2 habituel, complété du point relais, si une adresse mail figure sur sa fiche.
  - `AuthorContext` expose `accountType` et `isMds` ; entrée de menu « Mes bénéficiaires » réservée aux comptes MDS.

### Corrigé
- **`handle_rights_lifecycle()`** : les comptes MDS sont exclus des deux boucles (rappel J-21 et suspension à échéance). Un centre social n'a pas de date de fin de droits pertinente et ne doit jamais être suspendu automatiquement.
- **`OrderTable.jsx`** : pour une commande urgente, l'étiquette DPD et les notifications de livraison utilisent les coordonnées du bénéficiaire (`UrgentBeneficiary`) et non celles du centre social émetteur — les colis partaient auparavant à l'adresse du centre social. Si la fiche a été supprimée depuis la commande, la génération s'interrompt avec un message explicite plutôt que de retomber silencieusement sur l'adresse du compte émetteur.
- **`ChosePickUpPoint.jsx`** : les points relais proposés pour un colis urgent sont recherchés autour du code postal du bénéficiaire, et non par géolocalisation du poste depuis lequel le centre social passe la commande.
- **`AuthorContext.jsx`** : les rôles et droits (`hasRights`, `isAdmin`, `accountType`) sont rechargés sur changement de session (`SIGNED_IN`, `SIGNED_OUT`, `USER_UPDATED`). Après une déconnexion suivie d'une reconnexion dans le même onglet, ils conservaient auparavant leur valeur précédente, `onAuthStateChange` ne mettant à jour que `user`.
- **`uploadImage.js`** : `normalizeFileName` ne retirait que les accents. Les noms de fichiers contenant des espaces ou des virgules étaient acceptés à l'upload mais devenaient impossibles à relire depuis le bucket. Les clés sont désormais normalisées (minuscules, caractères non alphanumériques remplacés par des tirets, extension préservée).
- **`AddUserModal.jsx`** : trois champs du formulaire (`address`, `addAddress`, `city`) étaient liés à des clés inexistantes de `formData` (`street`, `addr`, `region`) et restaient donc vides à l'enregistrement.
- **`createUser.js`** : les messages d'erreur affichaient `undefined` en lieu et place du nom de l'utilisateur (`user.name`, propriété inexistante).

### Sécurité
- Table `UrgentBeneficiary` : RLS active, policy `mdsId = auth.uid()` en `ALL`. L'étanchéité entre centres sociaux est imposée au niveau de la base et non par le filtrage applicatif — une requête sans filtre ne peut pas remonter les fiches d'un autre centre social. Policy distincte en `SELECT` seul pour la supervision par les admins.
- `create-urgent-order` : l'identité de l'appelant est établie via son JWT, et la propriété de la fiche bénéficiaire vérifiée par la RLS avant tout enregistrement.
- **`.gitignore`** : la ligne `supabase/` excluait l'intégralité du répertoire, laissant les migrations et les 12 Edge Functions déployées hors de tout suivi de version. Corrigée, et l'ensemble des fonctions rapatrié dans le dépôt.

### Supprimé
- Edge Function `swift-function` (fonction de test résiduelle, jamais utilisée).

