import { useNavigate } from "react-router-dom";
import { useCart } from "@context/CartContext.jsx";
import { formatTourneeDate } from "@lib/tournees.js";

/**
 * Bandeau affiché tant que le bénéficiaire modifie une commande de tournée
 * (lerayon56). Il rappelle que rien n'est changé avant la confirmation.
 */
function OrderEditBanner() {
    const { editedOrder, endOrderEdit } = useCart();
    const navigate = useNavigate();

    if (!editedOrder) return null;

    const abandon = () => {
        endOrderEdit();
        navigate("/delivery");
    };

    return (
        <div className="bg-[#3435FF] text-white sticky top-0 z-40 shadow-md">
            <div className="px-4 sm:px-6 lg:px-8 py-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm">
                    <span className="font-semibold">Vous modifiez votre commande du {formatTourneeDate(editedOrder.date)}.</span>
                    {" "}Elle reste inchangée tant que vous n'avez pas enregistré.
                </p>
                <div className="flex items-center gap-2">
                    <button type="button" onClick={() => navigate("/cart")} className="px-3 py-1 bg-white text-[#3435FF] rounded-lg text-xs font-bold">
                        Voir le panier
                    </button>
                    <button type="button" onClick={abandon} className="px-3 py-1 border border-white rounded-lg text-xs font-semibold">
                        Ne rien changer
                    </button>
                </div>
            </div>
        </div>
    );
}

export default OrderEditBanner;
