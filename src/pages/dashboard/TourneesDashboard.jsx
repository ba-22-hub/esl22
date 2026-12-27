// =============================================================================
// HISTORIQUE DES MODIFICATIONS
// =============================================================================
//
// Date          Auteur        Description
// ----------    ----------    -------------------------------------------------
// 2026-12-26    Louvel       lerayon56 : tournées du camion et communes
//                            desservies. Affiché en mode « tournee » seulement.
// 2026-12-27    Louvel       limite de commande : réglage général (constants)
//                            et modification tournée par tournée ; lien vers
//                            la liste de chargement
//
// =============================================================================

import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@lib/supabaseClient";
import { displayNotification } from "@lib/displayNotification.jsx";
import {
  formatDeadline, formatTourneeDate, isMonday, isOrderable, nextFreeMonday, todayParis, WEEKDAYS,
} from "@lib/tournees.js";
import Loading from "@common/Loading.jsx";
import PostalCodeCityInput from "@common/PostalCodeCityInput.jsx";

const INPUT = "h-10 px-3 rounded border border-gray-300 focus:ring-2 focus:ring-rayonorange";
const EMPTY_COMMUNE = { name: "", postalCode: "", stopPlace: "" };

// Messages compréhensibles pour les refus prévus par la base.
const errorText = (error) => {
  if (error.code === "23505") return "Elle existe déjà.";
  if (error.code === "23503") return "Des commandes sont déjà enregistrées pour cette commune.";
  if (error.code === "23514") return "La limite doit tomber avant midi, le jour de la tournée au plus tard.";
  return error.message;
};

/** Horodatage → valeur d'un champ datetime-local, à l'heure de l'ordinateur. */
const toLocalInput = (timestamp) => {
  const d = new Date(timestamp);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

function badge(tournee) {
  if (tournee.status === "annulee") return ["Annulée", "bg-red-100 text-red-700"];
  if (tournee.status === "cloturee") return ["Clôturée", "bg-gray-200 text-gray-700"];
  return isOrderable(tournee)
    ? ["Commandes ouvertes", "bg-green-100 text-green-700"]
    : ["Commandes closes", "bg-orange-100 text-orange-700"];
}

function TourneesDashboard() {
  const [communes, setCommunes] = useState([]);
  const [tournees, setTournees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [newDate, setNewDate] = useState("");
  const [showPast, setShowPast] = useState(false);
  const [form, setForm] = useState(EMPTY_COMMUNE);
  const [communeValid, setCommuneValid] = useState(false); // code postal et commune reconnus
  const [deadline, setDeadline] = useState({ day: 4, hour: 12 }); // réglage affiché
  const [savedDeadline, setSavedDeadline] = useState({ day: 4, hour: 12 }); // réglage en base
  const [deadlineEdit, setDeadlineEdit] = useState(null); // { id, value } : limite d'une tournée
  const [editedId, setEditedId] = useState(null); // commune en cours de modification

  const load = useCallback(async () => {
    const [c, t, k] = await Promise.all([
      supabase.from("Commune").select("*").order("name"),
      supabase.from("Tournee").select("*, TourneeCommune(communeId), cart(count)").order("date"),
      supabase.from("constants").select("name, value").in("name", ["tourneeDeadlineDay", "tourneeDeadlineHour"]),
    ]);
    setLoading(false);
    const error = c.error || t.error || k.error;
    if (error) {
      displayNotification("Chargement des tournées impossible", error.message, "danger");
      return;
    }
    setCommunes(c.data);
    setTournees(t.data);
    const setting = {
      day: k.data.find((x) => x.name === "tourneeDeadlineDay")?.value ?? 4,
      hour: k.data.find((x) => x.name === "tourneeDeadlineHour")?.value ?? 12,
    };
    setDeadline(setting);
    setSavedDeadline(setting);
    setNewDate(nextFreeMonday(t.data.map((x) => x.date), undefined, setting.day));
  }, []);

  useEffect(() => { load(); }, [load]);

  // Exécute une écriture, affiche le résultat puis relit la base.
  // Renvoie true si l'écriture a réussi.
  const run = async (query, success, failure) => {
    setBusy(true);
    const { data, error } = await query;
    // Une écriture refusée par la RLS ne renvoie pas d'erreur, mais aucune ligne.
    const refused = !error && data?.length === 0;
    if (error || refused) {
      displayNotification(failure, error ? errorText(error) : "Aucune ligne modifiée : droits insuffisants ?", "danger");
    } else {
      displayNotification(success, "", "success");
    }
    await load();
    setBusy(false);
    return !error && !refused;
  };

  const createTournee = async (e) => {
    e.preventDefault();
    if (newDate <= todayParis()) {
      displayNotification("Date à corriger", "La tournée doit être dans le futur.", "danger");
      return;
    }
    if (!isMonday(newDate) && !window.confirm(`Le ${formatTourneeDate(newDate)} n'est pas un lundi. Créer quand même ?`)) return;
    // Limite de commande et communes sont remplies par la base.
    await run(
      supabase.from("Tournee").insert({ date: newDate }).select("id"),
      `Tournée du ${formatTourneeDate(newDate)} créée`, "Tournée non créée"
    );
  };

  const saveDeadline = (e) => {
    e.preventDefault();
    const open = tournees.filter((t) => t.status === "ouverte" && t.date > todayParis()).length;
    const apply = open > 0 && window.confirm(
      `Appliquer aussi cette limite aux ${open} tournée(s) déjà créée(s) ?\n\nOK : oui, y compris celles dont la limite a été changée à la main.\nAnnuler : non, seulement aux prochaines.`
    );
    run(
      supabase.rpc("set_tournee_deadline", { p_day: deadline.day, p_hour: deadline.hour, p_apply: apply }),
      "Limite de commande enregistrée", "Limite non enregistrée"
    );
  };

  const saveTourneeDeadline = async (tournee) => {
    const ok = await run(
      supabase.from("Tournee").update({ orderDeadline: new Date(deadlineEdit.value).toISOString() }).eq("id", tournee.id).select("id"),
      "Limite de la tournée modifiée", "Limite non modifiée"
    );
    if (ok) setDeadlineEdit(null);
  };

  const setStatus = (tournee, status) => {
    const orders = tournee.cart[0].count;
    const warning = orders > 0 ? `\n\n${orders} commande(s) enregistrée(s) : les bénéficiaires ne sont pas prévenus automatiquement.` : "";
    if (status === "annulee" && !window.confirm(`Annuler la tournée du ${formatTourneeDate(tournee.date)} ?${warning}`)) return;
    run(
      supabase.from("Tournee").update({ status }).eq("id", tournee.id).select("id"),
      status === "annulee" ? "Tournée annulée" : "Tournée rétablie", "Tournée non modifiée"
    );
  };

  const toggleCommune = (tournee, commune, served) => {
    const table = supabase.from("TourneeCommune");
    run(
      served
        ? table.delete().eq("tourneeId", tournee.id).eq("communeId", commune.id).select()
        : table.insert({ tourneeId: tournee.id, communeId: commune.id }).select(),
      `${commune.name} ${served ? "retirée de" : "ajoutée à"} la tournée`, "Tournée non modifiée"
    );
  };

  const resetForm = () => { setForm(EMPTY_COMMUNE); setEditedId(null); };

  const saveCommune = async (e) => {
    e.preventDefault();
    const values = {
      name: form.name.trim(),
      postalCode: form.postalCode.trim(),
      stopPlace: form.stopPlace.trim() || null,
    };
    const ok = await run(
      editedId
        ? supabase.from("Commune").update(values).eq("id", editedId).select("id")
        : supabase.from("Commune").insert(values).select("id"),
      `${values.name} enregistrée`, "Commune non enregistrée"
    );
    if (ok) resetForm();
  };

  const toggleActive = (commune) =>
    run(
      supabase.from("Commune").update({ active: !commune.active }).eq("id", commune.id).select("id"),
      `${commune.name} ${commune.active ? "désactivée" : "réactivée"}`, "Commune non modifiée"
    );

  if (loading) return <Loading />;

  const today = todayParis();
  const past = tournees.filter((t) => t.date < today).reverse();
  const upcoming = tournees.filter((t) => t.date >= today);
  const activeCount = communes.filter((c) => c.active).length;

  const renderTournee = (t, readOnly) => {
    const servedIds = new Set(t.TourneeCommune.map((x) => x.communeId));
    const [text, color] = badge(t);
    const locked = readOnly || t.status !== "ouverte";
    return (
      <li key={t.id} className="bg-white rounded-lg shadow p-4">
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="text-lg font-bold text-rayonblue first-letter:uppercase">{formatTourneeDate(t.date)}</h3>
          <span className={`px-2 py-0.5 rounded text-sm font-medium ${color}`}>{text}</span>
          {t.cart[0].count > 0 && (
            <Link to={`/admin/tournees/${t.id}/chargement`} className="text-sm text-rayonblue underline">Liste de chargement</Link>
          )}
          {!readOnly && t.status !== "cloturee" && (
            <button
              type="button" disabled={busy}
              onClick={() => setStatus(t, t.status === "annulee" ? "ouverte" : "annulee")}
              className="ml-auto px-3 py-1 rounded border border-gray-400 text-sm text-gray-700 hover:bg-gray-100 disabled:opacity-50"
            >
              {t.status === "annulee" ? "Rétablir" : "Annuler la tournée"}
            </button>
          )}
        </div>
        {deadlineEdit?.id === t.id ? (
          <div className="flex flex-wrap items-center gap-3 mt-2">
            <label className="text-sm text-gray-700">
              Commandes jusqu'au{" "}
              <input type="datetime-local" required value={deadlineEdit.value} onChange={(e) => setDeadlineEdit({ ...deadlineEdit, value: e.target.value })} className={INPUT} />
            </label>
            <button type="button" disabled={busy || !deadlineEdit.value} onClick={() => saveTourneeDeadline(t)} className="text-sm text-rayonblue underline disabled:opacity-50">Enregistrer</button>
            <button type="button" onClick={() => setDeadlineEdit(null)} className="text-sm text-gray-600 underline">Abandonner</button>
          </div>
        ) : (
          <p className="text-sm text-gray-600 mt-1">
            Commandes jusqu'au {formatDeadline(t.orderDeadline)}
            {!locked && (
              <button type="button" disabled={busy} onClick={() => setDeadlineEdit({ id: t.id, value: toLocalInput(t.orderDeadline) })} className="text-sm text-rayonblue underline mx-2 disabled:opacity-50">
                Changer
              </button>
            )}
            {" "}— {t.cart[0].count} commande{t.cart[0].count > 1 ? "s" : ""}
          </p>
        )}
        <div className="flex flex-wrap gap-x-5 gap-y-2 mt-3">
          {communes.filter((c) => c.active || servedIds.has(c.id)).map((c) => (
            <label key={c.id} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox" checked={servedIds.has(c.id)} disabled={busy || locked}
                onChange={() => toggleCommune(t, c, servedIds.has(c.id))}
              />
              {c.name}
            </label>
          ))}
          {servedIds.size === 0 && <span className="text-sm text-red-600">Aucune commune desservie</span>}
        </div>
      </li>
    );
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-10">
      <section>
        <h2 className="text-2xl font-bold text-rayonblue mb-4">Tournées</h2>
        <form onSubmit={createTournee} className="bg-white rounded-lg shadow p-4 flex flex-wrap items-end gap-3 mb-2">
          <label className="text-sm text-gray-700">
            Date de la tournée
            <input type="date" required value={newDate} onChange={(e) => setNewDate(e.target.value)} className={`${INPUT} block mt-1`} />
          </label>
          <button
            type="submit" disabled={busy || activeCount === 0}
            className="h-10 px-5 bg-green-600 hover:bg-green-700 text-white rounded-lg font-semibold disabled:opacity-50"
          >
            Créer la tournée
          </button>
          <p className="text-sm text-gray-600 basis-full">
            {activeCount === 0
              ? "Ajoutez d'abord les communes desservies, plus bas."
              : `Les ${activeCount} communes actives y seront rattachées ; décochez ensuite celles qui ne sont pas desservies. Commandes possibles jusqu'au ${WEEKDAYS[savedDeadline.day - 1]} ${savedDeadline.hour} h qui précède.`}
          </p>
        </form>

        <form onSubmit={saveDeadline} className="bg-white rounded-lg shadow p-4 flex flex-wrap items-center gap-3 text-sm text-gray-700">
          <span>Limite pour commander, modifier ou annuler : le</span>
          <select aria-label="Jour limite" value={deadline.day} onChange={(e) => setDeadline({ ...deadline, day: Number(e.target.value) })} className={INPUT}>
            {WEEKDAYS.map((name, i) => <option key={name} value={i + 1}>{name}</option>)}
          </select>
          <span>à</span>
          <select aria-label="Heure limite" value={deadline.hour} onChange={(e) => setDeadline({ ...deadline, hour: Number(e.target.value) })} className={INPUT}>
            {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{h} h</option>)}
          </select>
          <span>avant la tournée</span>
          {(deadline.day !== savedDeadline.day || deadline.hour !== savedDeadline.hour) && (
            <button type="submit" disabled={busy} className="h-10 px-5 bg-green-600 hover:bg-green-700 text-white rounded-lg font-semibold disabled:opacity-50">
              Enregistrer
            </button>
          )}
        </form>

        <ul className="space-y-3 mt-4">{upcoming.map((t) => renderTournee(t, false))}</ul>
        {upcoming.length === 0 && <p className="text-gray-600">Aucune tournée à venir.</p>}

        {past.length > 0 && (
          <div className="mt-4">
            <button type="button" onClick={() => setShowPast(!showPast)} className="text-rayonblue underline text-sm">
              {showPast ? "Masquer" : "Voir"} les tournées passées ({past.length})
            </button>
            {showPast && <ul className="space-y-3 mt-3">{past.map((t) => renderTournee(t, true))}</ul>}
          </div>
        )}
      </section>

      <section>
        <h2 className="text-2xl font-bold text-rayonblue mb-4">Communes desservies</h2>
        <form onSubmit={saveCommune} className="bg-white rounded-lg shadow p-4 flex flex-wrap items-start gap-3 mb-4">
          {/* La clé relance la recherche quand on passe d'une commune à l'autre */}
          <PostalCodeCityInput
            key={editedId || "new"}
            postalCode={form.postalCode}
            city={form.name}
            required
            onChange={({ postalCode, city, isValid }) => {
              setForm((prev) => ({ ...prev, postalCode, name: city }));
              setCommuneValid(isValid);
            }}
            labelClassName="text-sm text-gray-700 block mb-1"
            inputClassName={`${INPUT} w-56`}
          />
          <label className="text-sm text-gray-700 flex-1 min-w-[14rem]">
            Point d'arrêt du camion
            <input value={form.stopPlace} onChange={(e) => setForm({ ...form, stopPlace: e.target.value })} className={`${INPUT} block mt-1 w-full`} />
          </label>
          <button type="submit" disabled={busy || !communeValid} className="mt-6 h-10 px-5 bg-green-600 hover:bg-green-700 text-white rounded-lg font-semibold disabled:opacity-50">
            {editedId ? "Enregistrer" : "Ajouter"}
          </button>
          {editedId && (
            <button type="button" onClick={resetForm} className="mt-6 h-10 px-4 rounded-lg border border-gray-400 text-gray-700 hover:bg-gray-100">
              Abandonner
            </button>
          )}
        </form>

        {communes.length > 0 && (
          <div className="overflow-x-auto bg-white rounded-lg shadow">
            <table className="w-full text-sm">
              <thead className="bg-gray-100 text-left text-gray-700">
                <tr>
                  <th className="px-4 py-2">Commune</th>
                  <th className="px-4 py-2">Code postal</th>
                  <th className="px-4 py-2">Point d'arrêt</th>
                  <th className="px-4 py-2"></th>
                </tr>
              </thead>
              <tbody>
                {communes.map((c) => (
                  <tr key={c.id} className={`border-t ${c.active ? "" : "text-gray-400"}`}>
                    <td className="px-4 py-2 font-medium">{c.name}{!c.active && " (désactivée)"}</td>
                    <td className="px-4 py-2">{c.postalCode}</td>
                    <td className="px-4 py-2">{c.stopPlace || "à préciser"}</td>
                    <td className="px-4 py-2 text-right whitespace-nowrap">
                      <button
                        type="button" disabled={busy}
                        onClick={() => { setEditedId(c.id); setForm({ name: c.name, postalCode: c.postalCode, stopPlace: c.stopPlace || "" }); }}
                        className="text-sm text-rayonblue underline mr-4 disabled:opacity-50"
                      >
                        Modifier
                      </button>
                      <button type="button" disabled={busy} onClick={() => toggleActive(c)} className="text-sm text-rayonblue underline disabled:opacity-50">
                        {c.active ? "Désactiver" : "Réactiver"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

export default TourneesDashboard;
