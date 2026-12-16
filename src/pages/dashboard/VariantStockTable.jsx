// =============================================================================
// HISTORIQUE DES MODIFICATIONS
// =============================================================================
//
// Date          Auteur        Description
// ----------    ----------    -------------------------------------------------
// 2026-12-16    Louvel       #121 : tableau de toutes les variantes d'un modèle
//                            (prix magasin, prix esl22, poids, stock), modifiable
//                            sur un seul écran et enregistré d'un clic. Sert
//                            surtout à chaque arrivage (stocks différents selon
//                            la taille, la couleur…). Ouvert depuis le bouton
//                            « Gérer les variantes » d'une variante dans
//                            ProductTable.
//
// =============================================================================

import { useMemo, useState } from "react";
import { supabase } from "@lib/supabaseClient";
import { displayNotification } from "@lib/displayNotification.jsx";
import { baseName } from "@lib/variants.js";

const FIELDS = [
  { key: "price", label: "Prix magasin (€)", step: "0.01" },
  { key: "salePrice", label: "Prix esl22 (€)", step: "0.01" },
  { key: "weight", label: "Poids (g)", step: "1" },
  { key: "stock", label: "Stock", step: "1" },
];

// Libellé court d'une variante : ses valeurs, sinon la fin de son nom.
function label(p, options) {
  if (p.variant && options.length) return options.map((o) => p.variant[o]).join(" / ");
  const i = p.name.indexOf(" – ");
  return i > 0 ? p.name.slice(i + 3) : p.name;
}

/**
 * @param {Object} props
 * @param {Object[]} props.variants Lignes products du modèle.
 * @param {() => void} props.onClose
 * @param {(updated: Object[]) => void} props.onSaved Variantes enregistrées.
 */
function VariantStockTable({ variants, onClose, onSaved }) {
  const groupName = variants[0]?.product_group?.name || baseName(variants[0] || {});
  // Options du modèle, dans l'ordre saisi par l'admin (XS, M, L…) ; à défaut,
  // les clés de variant de la première ligne.
  const modelOptions = variants[0]?.product_group?.options;
  const options = useMemo(
    () => (modelOptions?.length ? modelOptions.map((o) => o.name) : Object.keys(variants[0]?.variant || {})),
    [modelOptions, variants]
  );

  // Tri selon l'ordre des valeurs du modèle (S, M, L et non L, M, S).
  const sorted = useMemo(() => {
    const rank = (opt, value) => {
      const i = modelOptions?.find((o) => o.name === opt)?.values?.indexOf(value) ?? -1;
      return i === -1 ? Number.MAX_SAFE_INTEGER : i;
    };
    return [...variants].sort((a, b) => {
      for (const opt of options) {
        const d = rank(opt, a.variant?.[opt]) - rank(opt, b.variant?.[opt]);
        if (d) return d;
      }
      return label(a, options).localeCompare(label(b, options), "fr", { numeric: true });
    });
  }, [variants, options, modelOptions]);

  const [values, setValues] = useState(() =>
    Object.fromEntries(sorted.map((p) => [p.id, Object.fromEntries(FIELDS.map((f) => [f.key, p[f.key] ?? ""]))]))
  );
  const [saving, setSaving] = useState(false);

  const isChanged = (p) => FIELDS.some((f) => String(values[p.id][f.key]) !== String(p[f.key] ?? ""));
  const changed = sorted.filter(isChanged);
  const totalStock = sorted.reduce((n, p) => n + (Number(values[p.id].stock) || 0), 0);

  const setValue = (id, key, value) =>
    setValues((prev) => ({ ...prev, [id]: { ...prev[id], [key]: value } }));

  const save = async () => {
    const invalid = changed.filter((p) => {
      const v = values[p.id];
      return !(Number(v.price) >= 0) || !(Number(v.salePrice) >= 0) || !(Number(v.weight) > 0)
        || !(Number.isInteger(Number(v.stock)) && Number(v.stock) >= 0) || FIELDS.some((f) => v[f.key] === "");
    });
    if (invalid.length) {
      displayNotification(
        "Valeurs à corriger",
        `${invalid.map((p) => label(p, options)).join(", ")} : prix et poids positifs, stock entier ≥ 0.`,
        "danger"
      );
      return;
    }

    setSaving(true);
    const results = await Promise.all(
      changed.map(async (p) => {
        const v = values[p.id];
        const update = {
          price: Number(v.price),
          salePrice: Number(v.salePrice),
          weight: Number(v.weight),
          stock: Number(v.stock),
        };
        const { error } = await supabase.from("products").update(update).eq("id", p.id);
        return { p, update, error };
      })
    );
    setSaving(false);

    const failed = results.filter((r) => r.error);
    const ok = results.filter((r) => !r.error).map((r) => ({ ...r.p, ...r.update }));
    if (ok.length) onSaved(ok);
    if (failed.length) {
      displayNotification(
        `${failed.length} variante(s) non enregistrée(s)`,
        failed.map((r) => `${label(r.p, options)} : ${r.error.message}`).join(" ; "),
        "danger"
      );
      return;
    }
    displayNotification(`${groupName} : ${ok.length} variante(s) mise(s) à jour`, "", "success");
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div
        className="bg-white rounded-lg shadow-xl w-full max-w-4xl max-h-[90vh] overflow-y-auto p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between items-start mb-4">
          <div>
            <h2 className="text-2xl font-bold text-rayonblue">{groupName}</h2>
            <p className="text-sm text-gray-600">
              {sorted.length} variantes — stock total {totalStock}
              {changed.length > 0 && <span className="ml-2 text-rayonorange font-semibold">{changed.length} modifiée(s)</span>}
            </p>
          </div>
          <button onClick={onClose} className="text-2xl text-gray-500 hover:text-gray-800" aria-label="Fermer">✕</button>
        </div>

        <div className="overflow-x-auto border rounded-lg">
          <table className="w-full text-sm">
            <thead className="bg-gray-100 text-left text-gray-700">
              <tr>
                <th className="px-3 py-2">Variante</th>
                {FIELDS.map((f) => <th key={f.key} className="px-2 py-2 w-28">{f.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {sorted.map((p) => (
                <tr key={p.id} className={"border-t " + (isChanged(p) ? "bg-orange-50" : "")}>
                  <td className="px-3 py-1 whitespace-nowrap">
                    {label(p, options)}
                    {Number(values[p.id].stock) === 0 && <span className="ml-2 text-xs text-red-600">épuisé</span>}
                  </td>
                  {FIELDS.map((f) => (
                    <td key={f.key} className="px-2 py-1">
                      <input
                        type="number"
                        min="0"
                        step={f.step}
                        value={values[p.id][f.key]}
                        onChange={(e) => setValue(p.id, f.key, e.target.value)}
                        className="w-full h-8 px-2 rounded border border-gray-300 focus:ring-2 focus:ring-rayonorange"
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex justify-end gap-3 mt-4">
          <button onClick={onClose} className="px-6 py-2 rounded-lg border border-gray-400 text-gray-700 hover:bg-gray-100">
            Annuler
          </button>
          <button
            onClick={save}
            disabled={saving || changed.length === 0}
            className="px-6 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg font-semibold disabled:opacity-50"
          >
            {saving ? "⏳ Enregistrement…" : `✓ Enregistrer ${changed.length || ""} modification${changed.length > 1 ? "s" : ""}`}
          </button>
        </div>
      </div>
    </div>
  );
}

export default VariantStockTable;
