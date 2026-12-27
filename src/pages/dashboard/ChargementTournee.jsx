// =============================================================================
// HISTORIQUE DES MODIFICATIONS
// =============================================================================
//
// Date          Auteur        Description
// ----------    ----------    -------------------------------------------------
// 2026-12-27    Louvel       lerayon56 : liste de chargement d'une tournée, à
//                            imprimer. Page 1 : total par article, pour remplir
//                            le camion. Puis une page par commune, pour la
//                            répartition et l'encaissement sur place.
//
// =============================================================================

import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { supabase } from "@lib/supabaseClient";
import { formatDeadline, formatTourneeDate, isOrderable } from "@lib/tournees.js";
import { formatEuro, formatKg } from "@lib/format";
import Loading from "@common/Loading.jsx";

const CATEGORY_ORDER = ["légumes", "fruits", "féculents", "conserves", "hygiène", "autre"];
// Au-delà, les colonnes par commune ne tiennent plus sur une feuille A4 en
// hauteur : seul le total reste, le détail étant sur les pages suivantes.
const MAX_COMMUNE_COLUMNS = 5;

const byName = (a, b) => a.name.localeCompare(b.name, "fr");
const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const plural = (n, word) => `${n} ${word}${n > 1 ? "s" : ""}`;

/** Regroupe les commandes par commune et par article. */
function summarize(orders, categoryById, categoryOrder) {
  const communes = new Map();
  const articles = new Map();
  let weight = 0;
  let price = 0;

  for (const order of orders) {
    if (!communes.has(order.communeId)) {
      communes.set(order.communeId, { ...order.Commune, id: order.communeId, orders: [], price: 0 });
    }
    const commune = communes.get(order.communeId);
    commune.orders.push(order);
    commune.price += order.price;
    price += order.price;

    for (const item of order.content) {
      weight += Number(item.weight) * item.quantity;
      if (!articles.has(item.id)) {
        articles.set(item.id, {
          id: item.id, name: item.name, category: categoryById[item.id] || "autre", total: 0, perCommune: {},
        });
      }
      const article = articles.get(item.id);
      article.total += item.quantity;
      article.perCommune[order.communeId] = (article.perCommune[order.communeId] || 0) + item.quantity;
    }
  }

  const rank = (category) => {
    const i = categoryOrder.indexOf(category);
    return i === -1 ? categoryOrder.length : i;
  };
  const categories = [...new Set([...articles.values()].map((a) => a.category))]
    .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, "fr"))
    .map((name) => ({ name, articles: [...articles.values()].filter((a) => a.category === name).sort(byName) }));

  const communeList = [...communes.values()].sort(byName);
  communeList.forEach((c) => c.orders.sort((a, b) =>
    `${a.User?.lastName} ${a.User?.firstName}`.localeCompare(`${b.User?.lastName} ${b.User?.firstName}`, "fr")));

  return {
    communes: communeList, categories, weight, price,
    units: [...articles.values()].reduce((n, a) => n + a.total, 0),
  };
}

/** Case à cocher au stylo. */
const Box = () => <span className="inline-block w-4 h-4 border border-black align-middle" />;

function ChargementTournee() {
  const { id } = useParams();
  const [tournee, setTournee] = useState(null);
  const [orders, setOrders] = useState([]);
  const [categoryById, setCategoryById] = useState({});
  const [categoryOrder, setCategoryOrder] = useState(CATEGORY_ORDER);
  const [loadedAt, setLoadedAt] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const load = async () => {
      const [t, o, p, c] = await Promise.all([
        supabase.from("Tournee").select("id, date, status, orderDeadline").eq("id", id).single(),
        supabase
          .from("cart")
          .select("id, price, content, communeId, Commune(name, postalCode, stopPlace), User: client_id(firstName, lastName, phone)")
          .eq("tourneeId", id),
        supabase.from("products").select("id, category"),
        supabase.rpc("get_categories_enum"),
      ]);
      setLoading(false);
      const failure = t.error || o.error || p.error;
      if (failure) {
        setError(failure.message);
        return;
      }
      setTournee(t.data);
      setOrders(o.data);
      setCategoryById(Object.fromEntries(p.data.map((x) => [x.id, x.category])));
      if (Array.isArray(c.data) && c.data.length > 0) setCategoryOrder(c.data);
      setLoadedAt(new Date());
    };
    load();
  }, [id]);

  const summary = useMemo(() => summarize(orders, categoryById, categoryOrder), [orders, categoryById, categoryOrder]);

  if (loading) return <Loading />;

  const back = <Link to="/admin/tournees" className="text-rayonblue underline print:hidden">← Retour aux tournées</Link>;

  if (error || orders.length === 0) {
    return (
      <div className="p-6 max-w-4xl mx-auto space-y-4">
        {back}
        <p className={error ? "text-red-700" : "text-gray-700"}>
          {error ? `La liste n'a pas pu être chargée : ${error}` : "Aucune commande pour cette tournée."}
        </p>
      </div>
    );
  }

  const { communes, categories, weight, price, units } = summary;
  const showColumns = communes.length > 1 && communes.length <= MAX_COMMUNE_COLUMNS;
  const warning =
    tournee.status === "annulee" ? "Tournée annulée"
      : isOrderable(tournee) ? `Provisoire : commandes ouvertes jusqu'au ${formatDeadline(tournee.orderDeadline)}`
        : null;
  const title = formatTourneeDate(tournee.date);
  const editedAt = `Édité le ${loadedAt.toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}`;
  const warningBox = warning && (
    <p className="my-3 p-2 border-2 border-red-600 text-red-700 font-bold text-center">{warning}</p>
  );

  return (
    <div className="p-6 max-w-4xl mx-auto print:p-0 print:max-w-none text-black">
      <style>{"@page { size: A4; margin: 12mm; }"}</style>

      <div className="flex items-center justify-between mb-4 print:hidden">
        {back}
        <button type="button" onClick={() => window.print()} className="h-10 px-5 bg-green-600 hover:bg-green-700 text-white rounded-lg font-semibold">
          Imprimer
        </button>
      </div>

      <section className="bg-white rounded-lg shadow p-6 print:shadow-none print:rounded-none print:p-0">
        <h1 className="text-2xl font-bold">Liste de chargement</h1>
        <p className="text-lg first-letter:uppercase">{title}</p>
        <p className="text-sm">
          {plural(orders.length, "commande")}, {plural(units, "article")}, {formatKg(weight)}, {formatEuro(price)} à encaisser — {editedAt}
        </p>
        {warningBox}

        <table className="w-full mt-4 text-sm border-collapse">
          <thead>
            <tr className="border-b-2 border-black text-left">
              <th className="py-1 pr-2">Article</th>
              {showColumns && communes.map((c) => <th key={c.id} className="py-1 px-2 text-right">{c.name}</th>)}
              <th className="py-1 px-2 text-right">Total</th>
              <th className="py-1 pl-2 text-right">Chargé</th>
            </tr>
          </thead>
          {categories.map((category) => (
            <tbody key={category.name}>
              <tr className="break-after-avoid">
                <th colSpan={3 + (showColumns ? communes.length : 0)} className="pt-3 pb-1 text-left font-bold">{capitalize(category.name)}</th>
              </tr>
              {category.articles.map((a) => (
                <tr key={a.id} className="border-b border-gray-300 break-inside-avoid">
                  <td className="py-1.5 pr-2">{a.name}</td>
                  {showColumns && communes.map((c) => <td key={c.id} className="py-1.5 px-2 text-right">{a.perCommune[c.id] || ""}</td>)}
                  <td className="py-1.5 px-2 text-right text-base font-bold">{a.total}</td>
                  <td className="py-1.5 pl-2 text-right"><Box /></td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </section>

      {communes.map((c) => (
        <section key={c.id} className="mt-6 bg-white rounded-lg shadow p-6 print:mt-0 print:shadow-none print:rounded-none print:p-0 print:break-before-page">
          <h2 className="text-2xl font-bold">{c.name} ({c.postalCode})</h2>
          <p className="text-lg">{c.stopPlace || "Point d'arrêt à préciser"}</p>
          <p className="text-sm">
            <span className="inline-block first-letter:uppercase">{title}</span> — {plural(c.orders.length, "commande")}, {formatEuro(c.price)} à encaisser — {editedAt}
          </p>
          {warningBox}

          {c.orders.map((order) => (
            <article key={order.id} className="mt-4 border border-black p-3 break-inside-avoid">
              <div className="flex justify-between gap-4 border-b border-gray-400 pb-1">
                <p>
                  <strong className="text-base">{order.User?.lastName} {order.User?.firstName}</strong>
                  {order.User?.phone && <span className="ml-3 text-sm">{order.User.phone}</span>}
                </p>
                <p className="text-sm">{c.name} — réf. {order.id.slice(0, 8)}</p>
              </div>
              <ul className="my-2 text-sm columns-2 gap-8">
                {[...order.content].sort(byName).map((item) => (
                  <li key={item.id} className="break-inside-avoid py-0.5"><Box /> <strong className="ml-1">{item.quantity} ×</strong> {item.name}</li>
                ))}
              </ul>
              <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-1 border-t border-gray-400 pt-2 text-sm">
                <strong className="text-base">À payer : {formatEuro(order.price)}</strong>
                <span><Box /> Espèces</span>
                <span><Box /> Chèque</span>
                <span><Box /> Carte</span>
                <span><Box /> Organisme</span>
                <span><Box /> Absent</span>
              </div>
            </article>
          ))}
        </section>
      ))}
    </div>
  );
}

export default ChargementTournee;
