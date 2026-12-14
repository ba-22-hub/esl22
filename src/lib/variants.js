// =============================================================================
// HISTORIQUE DES MODIFICATIONS
// =============================================================================
//
// Date          Auteur        Description
// ----------    ----------    -------------------------------------------------
// 2026-12-14    Louvel       #121 : variantes de produits (taille, couleur…).
//                            Fonctions pures, sans accès à la base, utilisées
//                            par le formulaire d'ajout d'un produit à variantes.
//
// =============================================================================
//
// Rappel du principe (#121) : chaque variante est une ligne ordinaire de la
// table products (prix, poids, stock, max_order), rattachée à un modèle
// (product_group) par group_id, avec ses valeurs dans variant :
//   { "Taille": "M", "Couleur": "Noir", "Flux": "Fort" }
// Son nom est complet : « Culotte menstruelle – M / Noir / Fort ». Panier,
// paiement, stock, facture, DPD et mails n'ont donc rien à savoir des variantes.

// Options proposées en un clic dans l'admin : des noms identiques d'un produit
// à l'autre, sans faute de frappe. Une option libre reste possible.
export const SUGGESTED_OPTIONS = ["Taille", "Couleur", "Flux", "Pointure"];

// Séparateur entre le nom du modèle et les valeurs de la variante.
export const NAME_SEPARATOR = " – ";

/**
 * Nettoie la liste des options saisie dans le formulaire : noms et valeurs
 * sans espaces superflus, options vides retirées.
 * @param {{name: string, values: string[]}[]} options
 * @returns {{name: string, values: string[]}[]}
 */
export function cleanOptions(options) {
  return options
    .map((o) => ({
      name: String(o.name || "").trim(),
      values: (o.values || []).map((v) => String(v).trim()).filter(Boolean),
    }))
    .filter((o) => o.name && o.values.length > 0);
}

/**
 * Contrôle des options avant génération. Renvoie la liste des problèmes
 * (vide si tout va bien), formulés pour l'admin.
 * @param {{name: string, values: string[]}[]} options Options déjà nettoyées.
 * @returns {string[]}
 */
export function checkOptions(options) {
  const problems = [];
  if (options.length === 0) {
    problems.push("Ajoutez au moins une option (par exemple Taille) avec ses valeurs.");
  }
  const seenNames = new Set();
  options.forEach((o) => {
    const key = o.name.toLowerCase();
    if (seenNames.has(key)) problems.push(`L'option « ${o.name} » est en double.`);
    seenNames.add(key);
    const seenValues = new Set();
    o.values.forEach((v) => {
      const vKey = v.toLowerCase();
      if (seenValues.has(vKey)) problems.push(`La valeur « ${v} » est en double dans « ${o.name} ».`);
      seenValues.add(vKey);
    });
  });
  return problems;
}

/**
 * Toutes les combinaisons de valeurs, dans l'ordre de saisie.
 * Ex. Taille [S, M] × Couleur [Noir] → [{Taille:S, Couleur:Noir}, {Taille:M, Couleur:Noir}]
 * @param {{name: string, values: string[]}[]} options
 * @returns {Object<string, string>[]}
 */
export function combinations(options) {
  return options.reduce(
    (acc, option) =>
      acc.flatMap((combo) => option.values.map((value) => ({ ...combo, [option.name]: value }))),
    [{}]
  );
}

/**
 * Clé stable d'une variante, indépendante de l'ordre des clés de l'objet.
 * @param {Object<string, string>} variant
 * @param {{name: string}[]} options
 */
export function variantKey(variant, options) {
  return options.map((o) => variant[o.name]).join("|");
}

/**
 * Libellé court d'une variante : « M / Noir / Fort ».
 */
export function variantLabel(variant, options) {
  return options.map((o) => variant[o.name]).join(" / ");
}

/**
 * Nom complet enregistré dans products.name.
 */
export function variantProductName(groupName, variant, options) {
  return `${String(groupName).trim()}${NAME_SEPARATOR}${variantLabel(variant, options)}`;
}

/**
 * Construit les lignes du tableau des variantes. Les lignes déjà présentes
 * (même combinaison) gardent les valeurs saisies par l'admin : on peut donc
 * ajouter une couleur et relancer la génération sans tout retaper. Les
 * nouvelles combinaisons reçoivent les valeurs par défaut et sont marquées.
 * @param {{name: string, values: string[]}[]} options Options nettoyées.
 * @param {Object} defaults Valeurs par défaut (price, salePrice, weight, stock, max_order).
 * @param {Object[]} [previousRows] Lignes du tableau précédent.
 * @returns {Object[]}
 */
export function buildRows(options, defaults, previousRows = []) {
  const previous = new Map(previousRows.map((r) => [r.key, r]));
  const hadRows = previousRows.length > 0;
  return combinations(options).map((variant) => {
    const key = variantKey(variant, options);
    const old = previous.get(key);
    if (old) return { ...old, variant, isNew: false };
    return { key, variant, ...defaults, isNew: hadRows };
  });
}

/**
 * Contrôle des lignes avant enregistrement.
 * @returns {string[]} Problèmes trouvés (vide si tout va bien).
 */
export function checkRows(rows, options) {
  const problems = [];
  if (rows.length === 0) problems.push("Aucune variante à enregistrer : cliquez d'abord sur « Générer les variantes ».");
  rows.forEach((r) => {
    const label = variantLabel(r.variant, options);
    const num = (v) => (v === "" || v === null || v === undefined ? NaN : Number(v));
    if (!(num(r.salePrice) >= 0)) problems.push(`${label} : prix esl22 manquant.`);
    if (!(num(r.price) >= 0)) problems.push(`${label} : prix en magasin manquant.`);
    if (!(num(r.weight) > 0)) problems.push(`${label} : poids manquant.`);
    if (!(num(r.stock) >= 0) || !Number.isInteger(num(r.stock))) problems.push(`${label} : stock invalide.`);
    if (!(num(r.max_order) >= 1) || !Number.isInteger(num(r.max_order))) problems.push(`${label} : maximum par commande invalide.`);
  });
  return problems;
}

/**
 * Lignes à insérer dans products pour un modèle donné.
 * @param {Object} group { id, name, category, description, image_name }
 * @param {Object[]} rows Lignes du tableau.
 * @param {{name: string}[]} options
 * @param {number|null} stockIncertainThreshold Seuil par défaut des paramètres.
 */
export function rowsToProducts(group, rows, options, stockIncertainThreshold = null) {
  return rows.map((r) => ({
    name: variantProductName(group.name, r.variant, options),
    price: Number(r.price),
    salePrice: Number(r.salePrice),
    weight: Number(r.weight),
    stock: Number(r.stock),
    max_order: Number(r.max_order),
    category: group.category,
    description: group.description || null,
    image_name: group.image_name || null,
    productStockIncertainThreshold:
      stockIncertainThreshold === "" || stockIncertainThreshold === null || stockIncertainThreshold === undefined
        ? null
        : Number(stockIncertainThreshold),
    group_id: group.id,
    variant: Object.fromEntries(options.map((o) => [o.name, r.variant[o.name]])),
  }));
}
