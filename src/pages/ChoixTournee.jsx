// Étape qui suit le panier en mode « tournee » (lerayon56), à la place du choix
// du point relais DPD. Page d'attente : le choix de la commune et
// l'enregistrement de la commande viendront ici. Aucun appel à DPD ni à Stripe.
import { useNavigate } from 'react-router-dom';

function ChoixTournee() {
    const navigate = useNavigate();

    return (
        <div className="min-h-screen bg-gradient-to-b from-gray-50 to-white px-6 py-16">
            <div className="max-w-2xl mx-auto bg-white rounded-2xl shadow-xl p-8 border-t-4 border-[#FF8200] text-center">
                <h1 className="text-2xl font-bold text-[#3435FF] mb-4">
                    Livraison par le camion
                </h1>
                <p className="text-gray-700 mb-6">
                    Le choix de votre commune n'est pas encore disponible.
                    Votre panier est conservé.
                </p>
                <button
                    type="button"
                    onClick={() => navigate('/cart')}
                    className="px-6 py-3 rounded-lg font-semibold bg-[#3435FF] text-white"
                >
                    Retour au panier
                </button>
            </div>
        </div>
    );
}

export default ChoixTournee;
