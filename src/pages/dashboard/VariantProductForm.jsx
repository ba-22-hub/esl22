// =============================================================================
// HISTORIQUE DES MODIFICATIONS
// =============================================================================
//
// Date          Auteur        Description
// ----------    ----------    -------------------------------------------------
// 2026-12-14    Louvel       #121 : formulaire d'ajout d'un produit avec
//                            variantes (taille, couleur, flux…). Affiché par
//                            ProductTable quand l'admin répond « Oui » à la
//                            question « Ce produit existe-t-il en plusieurs
//                            tailles, couleurs… ? ».
// 2026-12-16    Louvel       #121 : champ « Maximum par commande, toutes
//                            variantes confondues » (product_group.max_order),
//                            pré-rempli avec la limite habituelle.
// 2026-12-16    Louvel       #121 : une seule limite pour un produit à
//                            variantes : celle du modèle (obligatoire), recopiée
//                            sur chaque variante ; plus de colonne « Max » par
//                            variante dans le tableau.
//
// =============================================================================
//
// Déroulé :
//   1. l'admin décrit le modèle (nom, catégorie, description/guide, image) ;
//   2. il choisit les options et leurs valeurs (Taille : S, M, L…) ;
//   3. il donne des valeurs par défaut (prix, poids, stock, max) ;
//   4. « Générer les variantes » crée le tableau de toutes les combinaisons,
//      sans rien enregistrer ;
//   5. il ajuste prix et stocks ligne par ligne, puis « Enregistrer ».
// L'enregistrement crée le modèle (product_group) puis une ligne products par
// variante. Si l'insertion des variantes échoue, le modèle est supprimé pour
// ne pas laisser de modèle vide.

import { useMemo, useRef, useState } from "react";
import { supabase } from "@lib/supabaseClient";
import { uploadImage, normalizeFileName, prepareImage } from "@lib/uploadImage.js";
import { displayNotification } from "@lib/displayNotification.jsx";
import {
  SUGGESTED_OPTIONS,
  cleanOptions,
  checkOptions,
  buildRows,
  checkRows,
  rowsToProducts,
  variantLabel,
} from "@lib/variants.js";

const inputClass =
  "w-full h-10 px-3 rounded-lg border-2 border-rayonblue focus:ring-2 focus:ring-rayonorange";
const cellInputClass =
  "w-full h-8 px-2 rounded border border-gray-300 focus:ring-2 focus:ring-rayonorange text-sm";

// Champs numériques communs aux valeurs par défaut et aux lignes du tableau.
const NUMBER_FIELDS = [
  { key: "price", label: "Prix en magasin (€)", step: "0.01" },
  { key: "salePrice", label: "Prix esl22 (€)", step: "0.01" },
  { key: "weight", label: "Poids (g)", step: "1" },
  { key: "stock", label: "Stock", step: "1" },
];

function InfoBubble({ children }) {
  return (
    <span className="relative group inline-block align-middle ml-1 cursor-help">
      <span aria-hidden="true">ℹ️</span>
      <span className="absolute left-0 bottom-full mb-2 hidden group-hover:block z-10
                       bg-gray-800 text-white text-xs font-normal rounded-lg px-3 py-2 w-80 shadow-lg pointer-events-none">
        {children}
        <span className="absolute top-full left-3 border-4 border-transparent border-t-gray-800" />
      </span>
    </span>
  );
}

/**
 * Formulaire d'ajout d'un produit avec variantes.
 * @param {Object} props
 * @param {string[]} props.categoriesList Catégories proposées.
 * @param {Object} props.settings Paramètres (max_order, stockIncertainThreshold).
 * @param {() => void} props.onSaved Appelé après un enregistrement réussi.
 */
function VariantProductForm({ categoriesList, settings, onSaved }) {
  const [group, setGroup] = useState({ name: "", category: "", description: "" });
  const [image, setImage] = useState(null);
  // Limite du modèle entier par commande (décision du 16/12) : la limite
  // habituelle, appliquée à toutes les variantes confondues.
  const [groupMax, setGroupMax] = useState(settings?.max_order ?? "");
  const inputFile = useRef(null);

  const [options, setOptions] = useState([]); // [{ name, values: [], draft: "" }]
  const [defaults, setDefaults] = useState({
    price: "",
    salePrice: "",
    weight: "",
    stock: "",
  });
  const [rows, setRows] = useState([]);
  const [generatedFor, setGeneratedFor] = useState(""); // signature des options du tableau
  const [problems, setProblems] = useState([]);
  const [saving, setSaving] = useState(false);
  const [priceBy, setPriceBy] = useState({ option: "", values: {} });

  const cleaned = useMemo(() => cleanOptions(options), [options]);
  const signature = JSON.stringify(cleaned);
  const tableIsStale = rows.length > 0 && signature !== generatedFor;
  const combinationsCount = cleaned.reduce((n, o) => n * o.values.length, cleaned.length ? 1 : 0);

  // ── Options ─────────────────────────────────────────────────────────────
  const usedNames = new Set(options.map((o) => o.name.trim().toLowerCase()));

  const addOption = (name = "") =>
    setOptions((prev) => [...prev, { name, values: [], draft: "" }]);

  const updateOption = (index, patch) =>
    setOptions((prev) => prev.map((o, i) => (i === index ? { ...o, ...patch } : o)));

  const removeOption = (index) => setOptions((prev) => prev.filter((_, i) => i !== index));

  // Ajoute la valeur en cours de saisie. Une virgule sépare plusieurs valeurs :
  // « S, M, L » ajoute les trois d'un coup.
  const commitDraft = (index) => {
    const option = options[index];
    const newValues = option.draft.split(",").map((v) => v.trim()).filter(Boolean);
    if (newValues.length === 0) return;
    const existing = new Set(option.values.map((v) => v.toLowerCase()));
    const toAdd = newValues.filter((v) => !existing.has(v.toLowerCase()));
    updateOption(index, { values: [...option.values, ...toAdd], draft: "" });
  };

  const removeValue = (index, value) =>
    updateOption(index, { values: options[index].values.filter((v) => v !== value) });

  // ── Génération ──────────────────────────────────────────────────────────
  const generate = () => {
    const found = [];
    if (!group.name.trim()) found.push("Indiquez le nom du produit.");
    found.push(...checkOptions(cleaned));
    setProblems(found);
    if (found.length > 0) return;

    setRows((prev) => buildRows(cleaned, defaults, prev));
    setGeneratedFor(signature);
  };

  const updateRow = (key, field, value) =>
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, [field]: value } : r)));

  // Raccourci : un prix esl22 par valeur d'une option (ex. selon le flux).
  const applyPriceBy = () => {
    const { option, values } = priceBy;
    if (!option) return;
    setRows((prev) =>
      prev.map((r) => {
        const v = values[r.variant[option]];
        return v === undefined || v === "" ? r : { ...r, salePrice: v };
      })
    );
  };

  // ── Image ───────────────────────────────────────────────────────────────
  const handleImage = async (e) => {
    const { files } = e.target;
    if (!files || !files.length) return;
    setImage(await prepareImage(files[0]));
  };

  // ── Enregistrement ──────────────────────────────────────────────────────
  const save = async () => {
    const found = [];
    if (!group.name.trim()) found.push("Indiquez le nom du produit.");
    if (!group.category) found.push("Choisissez une catégorie.");
    const maxOk = Number.isInteger(Number(groupMax)) && Number(groupMax) >= 1;
    if (!maxOk) {
      found.push("Indiquez le maximum par commande (toutes variantes confondues) : un nombre entier, au moins 1.");
    }
    if (tableIsStale) found.push("Les options ont changé depuis la génération : cliquez de nouveau sur « Générer les variantes ».");
    // Chaque variante reçoit la limite du modèle : une seule limite à gérer.
    const rowsToSave = rows.map((r) => ({ ...r, max_order: maxOk ? Number(groupMax) : "" }));
    found.push(...checkRows(rowsToSave, cleaned).filter((p) => !p.includes("maximum par commande")));
    setProblems(found);
    if (found.length > 0) return;

    setSaving(true);
    try {
      let imageName = null;
      if (image) {
        const result = await uploadImage(image, image.name);
        if (!result.success) return;
        imageName = normalizeFileName(image.name);
      }

      const { data: created, error: groupError } = await supabase
        .from("product_group")
        .insert({
          name: group.name.trim(),
          category: group.category,
          description: group.description.trim() || null,
          image_name: imageName,
          options: cleaned,
          max_order: Number(groupMax),
        })
        .select()
        .single();

      if (groupError) {
        displayNotification("Erreur lors de la création du modèle", groupError.message, "danger");
        return;
      }

      const productsToInsert = rowsToProducts(created, rowsToSave, cleaned, settings?.stockIncertainThreshold);
      const { error: productsError } = await supabase.from("products").insert(productsToInsert);

      if (productsError) {
        // Pas de modèle sans variantes : on annule la création du modèle.
        await supabase.from("product_group").delete().eq("id", created.id);
        displayNotification("Erreur lors de l'enregistrement des variantes", productsError.message, "danger");
        return;
      }

      displayNotification(
        `${created.name} : ${productsToInsert.length} variantes enregistrées`,
        "",
        "success"
      );
      onSaved?.();
    } finally {
      setSaving(false);
    }
  };

  // ── Affichage ───────────────────────────────────────────────────────────
  return (
    <div>
      {/* 1. Le modèle */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
        <div>
          <label className="text-rayonblue">Nom du produit<span className="text-red"> *</span></label>
          <input
            className={inputClass}
            value={group.name}
            placeholder="Culotte menstruelle"
            onChange={(e) => setGroup({ ...group, name: e.target.value })}
          />
          <p className="text-xs text-gray-500 mt-1">
            Chaque variante s'appellera « {group.name.trim() || "Nom"} – {cleaned.length ? cleaned.map((o) => o.values[0]).join(" / ") : "M / Noir"} ».
          </p>
        </div>
        <div>
          <p className="text-rayonblue mb-2 font-medium">Catégorie <span className="text-red-500">*</span></p>
          <div className="grid grid-cols-2 gap-2">
            {categoriesList.map((category) => (
              <label key={category} className="flex items-center cursor-pointer">
                <input
                  type="radio"
                  name="variant-category"
                  value={category}
                  checked={group.category === category}
                  onChange={(e) => setGroup({ ...group, category: e.target.value })}
                  className="mr-2 accent-rayonorange"
                />
                <span className="text-rayonblue">{category}</span>
              </label>
            ))}
          </div>
        </div>
        <div>
          <label className="text-rayonblue">
            Description et guide de choix (optionnel)
            <InfoBubble>
              Affiché au-dessus des choix dans la fiche du produit. Par exemple :
              « Taille S = 36-38, M = 40-42, L = 44-46. Flux faible pour le début
              ou la fin des règles, fort pour la nuit. »
            </InfoBubble>
          </label>
          <textarea
            className="w-full px-3 py-2 rounded-lg border-2 border-rayonblue focus:ring-2 focus:ring-rayonorange"
            rows={3}
            value={group.description}
            onChange={(e) => setGroup({ ...group, description: e.target.value })}
          />
        </div>
        <div>
          <label className="text-rayonblue">
            Maximum par commande, toutes variantes confondues<span className="text-red"> *</span>
            <InfoBubble>
              Nombre total d'articles de ce produit qu'une personne peut mettre
              dans une commande, toutes tailles et couleurs confondues. Pré-rempli
              avec la limite habituelle des paramètres. C'est la seule limite
              d'un produit à variantes : modifiable ensuite depuis la fiche de
              n'importe laquelle de ses variantes.
            </InfoBubble>
          </label>
          <input
            type="number"
            min="1"
            step="1"
            className={inputClass}
            value={groupMax}
            onChange={(e) => setGroupMax(e.target.value)}
          />
        </div>
        <div>
          <p className="text-rayonblue mb-2 font-medium">Image du produit (une seule pour toutes les variantes)</p>
          <input style={{ display: "none" }} ref={inputFile} onChange={handleImage} type="file" accept="image/*" />
          <div className="flex items-center gap-3">
            <div
              className="bg-rayonorange px-3 py-2 rounded button text-white text-center cursor-pointer hover:opacity-90 transition"
              onClick={() => inputFile.current.click()}
            >
              📷 Parcourir
            </div>
            {image && <span className="text-sm text-gray-600 truncate">{image.name}</span>}
          </div>
        </div>
      </div>

      {/* 2. Les options */}
      <div className="mb-6">
        <p className="text-rayonblue font-semibold mb-2">
          Options et valeurs <span className="text-red-500">*</span>
          <InfoBubble>
            Une option est ce qui change d'une variante à l'autre (Taille, Couleur…).
            Tapez une valeur puis Entrée ; une virgule permet d'en saisir
            plusieurs d'un coup : « S, M, L ».
          </InfoBubble>
        </p>

        {options.map((option, index) => (
          <div key={index} className="flex flex-wrap items-center gap-2 mb-2 p-2 bg-gray-50 rounded-lg">
            <input
              className="w-32 h-8 px-2 rounded border border-gray-300 font-medium text-rayonblue"
              value={option.name}
              placeholder="Nom de l'option"
              onChange={(e) => updateOption(index, { name: e.target.value })}
            />
            {option.values.map((value) => (
              <span key={value} className="inline-flex items-center gap-1 bg-blue-100 text-rayonblue text-sm px-2 py-1 rounded">
                {value}
                <button
                  type="button"
                  onClick={() => removeValue(index, value)}
                  className="hover:text-red-600"
                  aria-label={`Retirer ${value}`}
                >
                  ✕
                </button>
              </span>
            ))}
            <input
              className="w-40 h-8 px-2 rounded border border-gray-300 text-sm"
              value={option.draft}
              placeholder="+ valeur (Entrée)"
              onChange={(e) => updateOption(index, { draft: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commitDraft(index);
                }
              }}
              onBlur={() => commitDraft(index)}
            />
            <button
              type="button"
              onClick={() => removeOption(index)}
              className="ml-auto text-sm text-red-600 hover:underline"
            >
              Retirer l'option
            </button>
          </div>
        ))}

        <div className="flex flex-wrap gap-2 mt-2">
          {SUGGESTED_OPTIONS.filter((name) => !usedNames.has(name.toLowerCase())).map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => addOption(name)}
              className="px-3 py-1 rounded-lg border border-rayonblue text-rayonblue text-sm hover:bg-blue-50"
            >
              + {name}
            </button>
          ))}
          <button
            type="button"
            onClick={() => addOption("")}
            className="px-3 py-1 rounded-lg border border-gray-400 text-gray-600 text-sm hover:bg-gray-100"
          >
            + Autre option
          </button>
        </div>
      </div>

      {/* 3. Valeurs par défaut */}
      <div className="mb-4">
        <p className="text-rayonblue font-semibold mb-2">
          Valeurs par défaut des variantes
          <InfoBubble>
            Recopiées sur chaque variante au moment de la génération ; vous les
            ajustez ensuite ligne par ligne dans le tableau.
          </InfoBubble>
        </p>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {NUMBER_FIELDS.map((f) => (
            <div key={f.key}>
              <label className="text-sm text-rayonblue">{f.label}</label>
              <input
                type="number"
                step={f.step}
                min="0"
                className={inputClass}
                value={defaults[f.key]}
                onChange={(e) => setDefaults({ ...defaults, [f.key]: e.target.value })}
              />
            </div>
          ))}
        </div>
      </div>

      {/* 4. Génération */}
      <div className="flex items-center gap-2 mb-4">
        <button
          type="button"
          onClick={generate}
          className="px-6 py-2 bg-rayonblue hover:opacity-90 text-white rounded-lg font-semibold transition"
        >
          {rows.length ? "↻ Générer de nouveau" : "Générer les variantes"}
          {combinationsCount > 0 && ` (${combinationsCount})`}
        </button>
        <InfoBubble>
          Crée automatiquement une ligne pour chaque combinaison (ex. 3 tailles ×
          2 couleurs × 3 flux = 18 lignes). Rien n'est encore enregistré : vous
          remplissez ensuite prix et stock, puis cliquez sur « Enregistrer ».
          Si vous ajoutez une valeur plus tard, les lignes déjà remplies sont
          conservées.
        </InfoBubble>
      </div>

      {problems.length > 0 && (
        <ul className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700 list-disc list-inside">
          {problems.slice(0, 8).map((p) => <li key={p}>{p}</li>)}
          {problems.length > 8 && <li>… et {problems.length - 8} autre(s).</li>}
        </ul>
      )}

      {/* 5. Tableau des variantes */}
      {rows.length > 0 && (
        <div className="mb-4">
          {tableIsStale && (
            <p className="mb-2 p-2 bg-yellow-50 border border-yellow-300 rounded text-sm text-yellow-800">
              Les options ont changé : cliquez sur « Générer de nouveau » pour mettre le tableau à jour.
            </p>
          )}

          {cleaned.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 mb-3 text-sm">
              <span className="text-gray-600">Prix esl22 selon</span>
              <select
                className="h-8 px-2 rounded border border-gray-300"
                value={priceBy.option}
                onChange={(e) => setPriceBy({ option: e.target.value, values: {} })}
              >
                <option value="">— option —</option>
                {cleaned.map((o) => <option key={o.name} value={o.name}>{o.name}</option>)}
              </select>
              {priceBy.option &&
                cleaned.find((o) => o.name === priceBy.option)?.values.map((v) => (
                  <label key={v} className="flex items-center gap-1">
                    {v}
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      className="w-20 h-8 px-2 rounded border border-gray-300"
                      value={priceBy.values[v] ?? ""}
                      onChange={(e) => setPriceBy({ ...priceBy, values: { ...priceBy.values, [v]: e.target.value } })}
                    />
                  </label>
                ))}
              {priceBy.option && (
                <button type="button" onClick={applyPriceBy} className="px-3 py-1 rounded border border-rayonblue text-rayonblue hover:bg-blue-50">
                  Appliquer
                </button>
              )}
            </div>
          )}

          <div className="overflow-x-auto border rounded-lg">
            <table className="w-full text-sm">
              <thead className="bg-gray-100 text-left text-gray-700">
                <tr>
                  <th className="px-3 py-2">Variante</th>
                  {NUMBER_FIELDS.map((f) => <th key={f.key} className="px-2 py-2 w-28">{f.label}</th>)}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key} className="border-t">
                    <td className="px-3 py-1 whitespace-nowrap">
                      {variantLabel(r.variant, cleaned)}
                      {r.isNew && <span className="ml-2 text-xs text-green-700">nouvelle</span>}
                    </td>
                    {NUMBER_FIELDS.map((f) => (
                      <td key={f.key} className="px-2 py-1">
                        <input
                          type="number"
                          step={f.step}
                          min="0"
                          className={cellInputClass}
                          value={r[f.key]}
                          onChange={(e) => updateRow(r.key, f.key, e.target.value)}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={save}
        disabled={saving || rows.length === 0}
        className="w-full md:w-auto px-8 py-3 bg-green-600 hover:bg-green-700 text-white rounded-lg font-semibold transition disabled:opacity-50"
      >
        {saving ? "⏳ Enregistrement…" : `✓ Enregistrer ${rows.length || ""} variante${rows.length > 1 ? "s" : ""}`}
      </button>
    </div>
  );
}

export default VariantProductForm;
