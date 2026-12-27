// =============================================================================
// HISTORIQUE DES MODIFICATIONS
// =============================================================================
//
// Date          Auteur        Description
// ----------    ----------    -------------------------------------------------
// 2026-12-22    Louvel       page d'attente du mode « tournee » (lerayon56)
// 2026-12-26    Louvel       choix de la tournée et de la commune, puis
//                            enregistrement par create_tournee_order (sans
//                            Stripe ni DPD). La commune de la fiche du
//                            bénéficiaire est proposée d'office.
// 2026-12-27    Louvel       modification d'une commande déjà enregistrée
//
// =============================================================================
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@lib/supabaseClient.js';
import { useAuthor } from '@context/AuthorContext.jsx';
import { useCart } from '@context/CartContext.jsx';
import { displayNotification } from '@lib/displayNotification.jsx';
import { formatDeadline, formatTourneeDate, isOrderable } from '@lib/tournees.js';
import { formatKg } from '@lib/format';
import Loading from '@common/Loading.jsx';

const normalize = (text) => (text || '').trim().toUpperCase();

/** Commune de la fiche, si la tournée y passe. */
const homeCommune = (tournee, profile) =>
    tournee?.communes.find((c) =>
        normalize(c.name) === normalize(profile?.city) && c.postalCode === String(profile?.postalCode ?? ''));

function ChoixTournee() {
    const navigate = useNavigate();
    const { user, loading: authorLoading } = useAuthor();
    const { cart, setCart, isLoaded, cartTotals, editedOrder, endOrderEdit } = useCart();

    const [tournees, setTournees] = useState([]);
    const [profile, setProfile] = useState(null);
    const [tourneeId, setTourneeId] = useState('');
    const [communeId, setCommuneId] = useState('');
    const [loading, setLoading] = useState(true);
    const [sending, setSending] = useState(false);
    const [error, setError] = useState(null);

    useEffect(() => {
        if (authorLoading || !isLoaded) return;
        if (!user) {
            navigate('/login');
            return;
        }
        const load = async () => {
            const [t, u] = await Promise.all([
                supabase
                    .from('Tournee')
                    .select('id, date, orderDeadline, status, TourneeCommune(Commune(id, name, postalCode, stopPlace))')
                    .eq('status', 'ouverte')
                    .gt('orderDeadline', new Date().toISOString())
                    .order('date'),
                supabase.from('User').select('city, postalCode').eq('id', user.id).single(),
            ]);
            setLoading(false);
            if (t.error) {
                setError("Les tournées n'ont pas pu être chargées. Réessayez dans un instant.");
                return;
            }
            const list = t.data
                .map((x) => ({
                    ...x,
                    communes: x.TourneeCommune.map((tc) => tc.Commune).sort((a, b) => a.name.localeCompare(b.name, 'fr')),
                }))
                .filter((x) => x.communes.length > 0);
            setTournees(list);
            setProfile(u.data);

            // Modification : on repart de la tournée et de la commune déjà choisies.
            const current = list.find((x) => x.id === editedOrder?.tourneeId);
            if (current) {
                setTourneeId(current.id);
                setCommuneId(current.communes.find((c) => c.id === editedOrder.communeId)?.id || '');
                return;
            }

            // Première tournée qui passe dans la commune du bénéficiaire, sinon la prochaine.
            const first = list.find((x) => homeCommune(x, u.data)) || list[0];
            if (first) {
                setTourneeId(first.id);
                setCommuneId(homeCommune(first, u.data)?.id || '');
            }
        };
        load();
    }, [authorLoading, isLoaded, user, navigate, editedOrder?.id, editedOrder?.tourneeId, editedOrder?.communeId]);

    const tournee = useMemo(() => tournees.find((t) => t.id === tourneeId), [tournees, tourneeId]);
    const commune = tournee?.communes.find((c) => c.id === communeId);
    // La commune du bénéficiaire en tête de liste, les autres par ordre alphabétique.
    const home = homeCommune(tournee, profile);
    const communeOptions = home
        ? [home, ...tournee.communes.filter((c) => c !== home)]
        : tournee?.communes;
    const isEmpty = !cart?.content || Object.keys(cart.content).length === 0;

    const chooseTournee = (t) => {
        setError(null);
        setTourneeId(t.id);
        // On garde l'arrêt choisi si cette tournée le dessert aussi.
        const kept = t.communes.find((c) => c.id === communeId) || homeCommune(t, profile);
        setCommuneId(kept?.id || '');
    };

    const confirm = async () => {
        if (sending) return;
        if (!isOrderable(tournee)) {
            setError("L'heure limite de commande pour cette tournée est passée.");
            return;
        }
        setSending(true);
        setError(null);
        const { error: orderError } = await supabase.rpc('save_tournee_order', {
            p_items: cart.content,
            p_tournee: tournee.id,
            p_commune: commune.id,
            p_order: editedOrder?.id ?? null,
        });
        setSending(false);
        if (orderError) {
            // P0001 : refus rédigé en français par la base, à montrer tel quel.
            setError(orderError.code === 'P0001'
                ? orderError.message
                : "L'enregistrement n'a pas abouti. Votre panier est conservé, réessayez dans un instant.");
            return;
        }
        displayNotification(
            editedOrder ? 'Votre commande est modifiée' : 'Votre commande est enregistrée',
            `Livraison le ${formatTourneeDate(tournee.date)} à ${commune.name}. Vous paierez à la livraison. ` +
            `Vous pouvez la modifier ou l'annuler ici jusqu'au ${formatDeadline(tournee.orderDeadline)}.`,
            'success', 15000
        );
        if (editedOrder) endOrderEdit();
        else setCart({ content: {} });
        navigate('/delivery');
    };

    if (loading || authorLoading || !isLoaded) return <Loading />;

    return (
        <div className="min-h-screen bg-gradient-to-b from-gray-50 to-white px-4 sm:px-6 py-10">
            <div className="max-w-2xl mx-auto bg-white rounded-2xl shadow-xl p-6 sm:p-8 border-t-4 border-[#FF8200]">
                <h1 className="text-2xl font-bold text-[#3435FF] mb-6">Livraison par le camion</h1>

                {tournees.length === 0 ? (
                    <p className="text-gray-700 mb-6">
                        {error || "Aucune tournée n'est ouverte aux commandes pour le moment. Votre panier est conservé."}
                    </p>
                ) : isEmpty ? (
                    <p className="text-gray-700 mb-6">Votre panier est vide.</p>
                ) : (
                    <>
                        <fieldset className="mb-6">
                            <legend className="font-semibold text-gray-800 mb-2">Date de livraison</legend>
                            <div className="space-y-2">
                                {tournees.map((t) => (
                                    <label
                                        key={t.id}
                                        className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer ${t.id === tourneeId ? 'border-[#3435FF] bg-blue-50' : 'border-gray-300'}`}
                                    >
                                        <input type="radio" name="tournee" className="mt-1" checked={t.id === tourneeId} onChange={() => chooseTournee(t)} />
                                        <span>
                                            <span className="block font-semibold text-gray-800 first-letter:uppercase">{formatTourneeDate(t.date)}</span>
                                            <span className="block text-sm text-gray-600">Commandes jusqu'au {formatDeadline(t.orderDeadline)}</span>
                                        </span>
                                    </label>
                                ))}
                            </div>
                        </fieldset>

                        <label className="block mb-6">
                            <span className="block font-semibold text-gray-800 mb-2">Commune où retirer votre commande</span>
                            <select
                                value={communeId}
                                onChange={(e) => { setError(null); setCommuneId(e.target.value); }}
                                className="w-full h-11 px-3 rounded-lg border border-gray-300 bg-white"
                            >
                                <option value="">Choisissez la commune</option>
                                {communeOptions.map((c) => (
                                    <option key={c.id} value={c.id}>
                                        {c.name} ({c.postalCode}){c === home ? ' — votre commune' : ''}
                                    </option>
                                ))}
                            </select>
                            {commune && (
                                <span className="block mt-2 text-sm text-gray-700">
                                    📍 {commune.stopPlace || "Le lieu d'arrêt du camion vous sera précisé."}
                                </span>
                            )}
                        </label>

                        <div className="mb-6 p-4 rounded-lg bg-gray-50 border border-gray-200 text-gray-800">
                            <div className="flex justify-between text-lg font-bold">
                                <span>À payer à la livraison</span>
                                <span className="text-[#C25E00]">{cartTotals.price.toFixed(2).replace('.', ',')} €</span>
                            </div>
                            <p className="text-sm text-gray-600 mt-1">
                                {cartTotals.count} article{cartTotals.count > 1 ? 's' : ''}, {formatKg(cartTotals.weight)}
                            </p>
                        </div>

                        <p className="mb-4 p-3 rounded-lg bg-blue-50 border border-blue-200 text-gray-800 text-sm">
                            Vous pourrez modifier ou annuler votre commande jusqu'au{' '}
                            <strong>{formatDeadline(tournee.orderDeadline)}</strong>, dans « Mes livraisons ».
                        </p>

                        {error && (
                            <p role="alert" className="mb-4 p-3 rounded-lg bg-red-50 border border-red-300 text-red-700 text-sm font-medium">
                                {error}
                            </p>
                        )}

                        <button
                            type="button"
                            onClick={confirm}
                            disabled={sending || !commune || !cartTotals.ready}
                            className="w-full py-4 rounded-lg font-bold text-lg bg-[#FF8200] hover:bg-[#ff9800] text-white disabled:bg-gray-300 disabled:text-gray-500 disabled:cursor-not-allowed"
                        >
                            {sending ? 'Enregistrement…' : editedOrder ? 'Enregistrer les modifications' : 'Confirmer ma commande'}
                        </button>
                    </>
                )}

                <button type="button" onClick={() => navigate('/cart')} className="mt-4 w-full py-3 rounded-lg font-semibold text-[#3435FF] border border-[#3435FF]">
                    Retour au panier
                </button>
            </div>
        </div>
    );
}

export default ChoixTournee;
