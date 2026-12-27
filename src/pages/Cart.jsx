// =============================================================================
// HISTORIQUE DES MODIFICATIONS
// =============================================================================
//
// Date          Auteur        Description
// ----------    ----------    -------------------------------------------------
// 2026-08-12    Louvel       colis urgent : limite de poids basse spécifique
//                            (urgentWeightMin) et rappel du bénéficiaire dans
//                            l'en-tête du panier
// 2026-10-30    Louvel       message explicite au retour d'un paiement
//                            refusé ou interrompu : la personne retombait
//                            sur son panier sans explication
// 2026-08-26    Louvel       étape 2 : affichage du montant restant au
//                            bénéficiaire, contrôle du plafond à la validation
//                            et seuil de poids selon le motif de l'aide
//
// 2026-10-28    Louvel       mobile : erreurs de poids affichées près du
//                            bouton, poids en kg, avertissement de reliquat
//                            de quota inutilisable, prix minimum à 0,50 €
// 2026-12-16    Louvel       #121 : produits à variantes, limite par commande
//                            du modèle entier (product_group.max_order)
// 2026-12-22    Louvel       mode « tournee » (lerayon56) : pas de frais de
//                            port, paiement à la livraison
// =============================================================================
// Importing dependencies
import { useState, useEffect, useRef, useMemo, useCallback, memo } from 'react';
import { useAuthor } from '@context/AuthorContext.jsx'
import { useNavigate } from 'react-router-dom';
import { useCart } from "@context/CartContext.jsx";
import { supabase } from "@lib/supabaseClient";
import { displayNotification } from '@lib/displayNotification.jsx';
import { formatKg } from "@lib/format";
import { IS_TOURNEE } from "@lib/deliveryMode.js";
import { groupQuantityInCart, groupLimitMessage } from "@lib/variants.js";

// Importing common components
import Loading from "@common/Loading.jsx";

// Importing assets
import roundLogo from "@assets/logos/roundLogo.png"

import { getImageUrl } from '@lib/imageUrl.js'

// Composant mémoïsé pour éviter les re-renders inutiles
const DisplayProductCard = memo(({ product, quantity, onAdd, onRemove, roundTwoDigits }) => {
    return (
        <div className="bg-white rounded-xl shadow-md hover:shadow-lg transition-all p-3 sm:p-4 border border-gray-100">
            <div className="flex items-center gap-3 sm:gap-4">
                <div className="w-16 h-16 sm:w-20 sm:h-20 flex-shrink-0 bg-gray-50 rounded-lg p-2">
                    <img
                        src={product.imageUrl || roundLogo}
                        alt={product.name}
                        className="w-full h-full object-contain"
                    />
                </div>

                <div className="flex-1 min-w-0">
                    <h3 className="text-[#3435FF] font-bold text-lg truncate">
                        {product.name}
                    </h3>
                    <p className="text-sm text-gray-600">
                        {formatKg(product.weight)} • {product.category}
                    </p>

                    <div className="flex items-center gap-2 mt-2">
                        {quantity === 1 ? (
                            <button
                                onClick={onRemove}
                                className="w-8 h-8 bg-[#FF8200] hover:bg-[#ff9800] text-white rounded-full flex items-center justify-center transition-all shadow-md"
                            >
                                <svg viewBox="0 0 32 32" fill="currentColor" className="h-4 w-4">
                                    <path d="M13.5 6.5V7h5v-.5a2.5 2.5 0 0 0-5 0Zm-2 .5v-.5a4.5 4.5 0 1 1 9 0V7H28a1 1 0 1 1 0 2h-1.508L24.6 25.568A5 5 0 0 1 19.63 30h-7.26a5 5 0 0 1-4.97-4.432L5.508 9H4a1 1 0 0 1 0-2h7.5Zm2.5 6.5a1 1 0 1 0-2 0v10a1 1 0 1 0 2 0v-10Zm5-1a1 1 0 0 0-1 1v10a1 1 0 1 0 2 0v-10a1 1 0 0 0-1-1Z" />
                                </svg>
                            </button>
                        ) : (
                            <button
                                onClick={onRemove}
                                className="w-8 h-8 bg-[#FF8200] hover:bg-[#ff9800] text-white rounded-full font-bold flex items-center justify-center transition-all shadow-md"
                            >
                                −
                            </button>
                        )}
                        <span className="text-[#3435FF] text-xl font-bold min-w-[2rem] text-center">
                            {quantity}
                        </span>
                        <button
                            onClick={onAdd}
                            className="w-8 h-8 bg-[#3435FF] hover:bg-[#5253ff] text-white rounded-full font-bold flex items-center justify-center transition-all shadow-md"
                        >
                            +
                        </button>
                    </div>
                </div>

                <div className="text-right flex-shrink-0">
                    <div className="text-sm text-gray-500 hidden lg:block">
                        {quantity} × {product.salePrice}€
                    </div>
                    <div className="text-[#FF8200] text-xl sm:text-2xl font-bold">
                        {roundTwoDigits(quantity * product.salePrice)}€
                    </div>
                </div>
            </div>
        </div>
    );
}, (prevProps, nextProps) => {
    // Comparaison personnalisée pour éviter les re-renders inutiles
    return prevProps.product.id === nextProps.product.id &&
        prevProps.quantity === nextProps.quantity &&
        prevProps.product.imageUrl === nextProps.product.imageUrl;
});

DisplayProductCard.displayName = 'DisplayProductCard';

function Cart() {
    const [productsInCart, setProductsInCart] = useState([])
    const [shippingCost, setShippingCost] = useState(IS_TOURNEE ? 0 : 1.35)
    const [packagingWeight, setPackagingWeight] = useState(300)
    const isNotified = useRef(false)
    const [loading, setLoading] = useState(true);
    const [stockIncertainThreshold, setStockIncertainThreshold] = useState(3);
    const shippingCostFetched = useRef(false)
    const packagingWeightFetched = useRef(false)
    const prevCartIds = useRef([])

    const { user, loading: authorLoading, checkHasRights, accountType } = useAuthor()
    const { cart, setCart, isUrgentOrder, urgentBeneficiary, editedOrder, availableStock } = useCart()

    // Autorisation en cours lorsque c'est le bénéficiaire lui-même qui compose
    // son panier (étape 2). À distinguer du cas où le centre social commande à
    // sa place (isUrgentOrder), qui relève du contexte de panier.
    const [authorization, setAuthorization] = useState(null);

    // Retour d'un paiement interrompu : refus de la banque, ou abandon sur la
    // page de paiement. Sans ce repère, la personne retombe sur son panier
    // sans explication et croit à un dysfonctionnement du site.
    const [paiementInterrompu, setPaiementInterrompu] = useState(false);

    let navigate = useNavigate()

    // Fonction utilitaire mémoïsée
    const roundTwoDigits = useCallback((nb) => {
        return Math.round(nb * 100) / 100
    }, []);

    // Le montant accordé couvre les produits ET la participation aux frais de
    // livraison : ce que la personne peut consacrer aux produits est donc
    // inférieur au solde affiché.
    const remainingAmount = authorization
        ? roundTwoDigits(authorization.spendingLimit - authorization.spentAmount)
        : null;
    const availableForProducts = remainingAmount !== null
        ? roundTwoDigits(Math.max(0, remainingAmount - shippingCost))
        : null;

    // Calculs mémoïsés - ne recalculent que si productsInCart ou cart.content changent
    const { productsPriceTotal, productsWeightTotal, productsNumberTotal } = useMemo(() => {
        if (productsInCart.length === 0 || !cart?.content) {
            return {
                productsPriceTotal: 0,
                productsWeightTotal: 0,
                productsNumberTotal: 0
            };
        }

        const priceTotal = roundTwoDigits(
            productsInCart
                .map((product) => parseFloat(product.salePrice) * parseFloat(cart.content[product.id] || 0))
                .reduce((total, price) => total + price, 0)
        );

        const weightTotal = roundTwoDigits(
            productsInCart
                .map((product) => parseFloat(product.weight) * parseFloat(cart.content[product.id] || 0))
                .reduce((total, weight) => total + weight, 0)
            + packagingWeight
        );

        const numberTotal = Object.keys(cart.content)
            .map(k => cart.content[k])
            .reduce((acc, number) => acc + number, 0);

        return {
            productsPriceTotal: priceTotal,
            productsWeightTotal: weightTotal,
            productsNumberTotal: numberTotal
        };
    }, [productsInCart, cart?.content, roundTwoDigits, packagingWeight]);

    const [validationError, setValidationError] = useState(null);
    const errorRef = useRef(null);

    const [quotaWarning, setQuotaWarning] = useState(null);
    const warningRef = useRef(null);

    useEffect(() => {
        if (quotaWarning) {
            warningRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
        }
    }, [quotaWarning]);

    useEffect(() => {
        setValidationError(null);
        setQuotaWarning(null);
    }, [cart?.content]);

    // Fait défiler jusqu'au message quand une erreur apparaît
    useEffect(() => {
        if (validationError) {
            errorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
        }
    }, [validationError]);

    // Charger le threshold
    // Autorisation en cours du bénéficiaire connecté. Relue à chaque passage
    // sur le panier plutôt que mise en cache : le montant restant évolue à
    // chaque commande, une valeur figée deviendrait fausse.
    useEffect(() => {
        if (authorLoading || !user || accountType !== 'urgent') return;

        const fetchAuthorization = async () => {
            const { data, error } = await supabase
                .from('UrgentAuthorization')
                .select('*')
                .eq('status', 'active')
                .order('created_at', { ascending: false })
                .limit(1)
                .maybeSingle();

            if (!error && data) {
                setAuthorization(data);
            }
        };
        fetchAuthorization();
    }, [user, accountType, authorLoading]);

    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        if (params.get('paiement') === 'interrompu') {
            setPaiementInterrompu(true);
            // L'adresse est nettoyée pour que le message ne réapparaisse pas
            // au moindre rafraîchissement.
            window.history.replaceState({}, '', '/cart');
        }
    }, []);

    useEffect(() => {
        const fetchStockIncertainThreshold = async () => {
            const { data, error } = await supabase
                .from('constants')
                .select('value')
                .eq("name", "stockIncertainThreshold")
                .maybeSingle();
            if (!error && data) {
                setStockIncertainThreshold(data.value)
            }
        };
        fetchStockIncertainThreshold();
    }, []);

    useEffect(() => {
        if (authorLoading) return;
        if (!user) {
            navigate('/login')
            notify("Vous devez être connectés et avoir les droits pour passer commande")
        } else {
            checkHasRights(user.id)
                .then((rights) => {
                    if (!rights) {
                        notify("Votre compte n'est pas encore activé. Le service social qui vous accompagne doit nous transmettre vos droits ; en cas de question, contactez-le.")
                        navigate('/account')
                    }
                })
        }
    }, [authorLoading])

    function notify(message) {
        if (isNotified.current) return;
        isNotified.current = true
        displayNotification(message, "", "warn")
    }

    // Charger les frais de livraison
    useEffect(() => {
        // En tournée, pas de frais de port : la constante shippingCost est ignorée.
        if (IS_TOURNEE || shippingCostFetched.current) return;

        const fetchShippingCost = async () => {
            const { data, error } = await supabase
                .from('constants')
                .select('value')
                .eq("name", "shippingCost")
                .maybeSingle();
            if (!error && data) {
                setShippingCost(data.value)
                shippingCostFetched.current = true
            }
        };

        fetchShippingCost();
    }, []);

    // Charger le poids d'emballage
    useEffect(() => {
        if (packagingWeightFetched.current) return;

        const fetchPackagingWeight = async () => {
            const { data, error } = await supabase
                .from('constants')
                .select('value')
                .eq("name", "packagingWeight")
                .maybeSingle();
            if (!error && data) {
                setPackagingWeight(parseFloat(data.value))
                packagingWeightFetched.current = true
            }
        };

        fetchPackagingWeight();
    }, []);

    // Charger les produits uniquement quand la liste d'IDs change
    useEffect(() => {
        if (cart === null) {
            setLoading(true)
            return;
        }

        if (!cart.content) {
            setProductsInCart([])
            setLoading(false)
            return;
        }

        const cartKeys = Object.keys(cart.content).sort()
        const prevKeys = prevCartIds.current

        const idsChanged =
            cartKeys.length !== prevKeys.length ||
            cartKeys.some((id, i) => id !== prevKeys[i])

        if (!idsChanged) {
            setLoading(false)
            return
        }

        prevCartIds.current = cartKeys

        if (cartKeys.length === 0) {
            setProductsInCart([])
            setLoading(false)
            return
        }

        const fetchDataProductsInCart = async () => {
            setLoading(true);
            // #121 : pour une variante, on lit aussi la limite de son modèle.
            const { data, error } = await supabase
                .from('products')
                .select('*, product_group(name, max_order)')
                .in("id", cartKeys);

            if (error) {
                displayNotification("Erreur de chargement des produits", error.message, "danger")
                setLoading(false);
            } else {
                const productsWithImages = data.map(product => ({
                    ...product,
                    imageUrl: getImageUrl(product.image_name)
                }));
                setProductsInCart(productsWithImages);
                setLoading(false);
            }
        };

        fetchDataProductsInCart();
    }, [cart]);

    // Handlers mémoïsés pour éviter de recréer les fonctions à chaque render
    const handleAddToCart = useCallback((product) => {
        const productId = product.id.toString();
        const productInCart = cart?.content?.[productId];
        // Produit à variantes (#121) : limite du modèle, toutes variantes confondues.
        const group = product.product_group;
        if (product.group_id && group?.max_order &&
            groupQuantityInCart(cart?.content, productsInCart, product.group_id) >= group.max_order) {
            const msg = groupLimitMessage(group.name, group.max_order);
            displayNotification(msg.title, msg.text, "danger");
            return;
        }
        if (availableStock(product) > productInCart) {
            if (productInCart < product.max_order) {
                setCart(prev => ({
                    ...prev,
                    content: {
                        ...prev.content,
                        [productId]: (prev.content[productId] || 0) + 1,
                    }
                }));
            } else {
                displayNotification(
                    "Quantité de " + product.name + " maximale atteinte",
                    "Vous ne pouvez pas commander plus de " + product.max_order + " rations de " + product.name + " à la fois.",
                    "danger"
                );
            }
        } else {
            displayNotification(
                "Stock de " + product.name + " insuffisant",
                "",
                "danger"
            );
        }
    }, [setCart, cart, productsInCart, availableStock]);

    const handleRemoveFromCart = useCallback((productId) => {
        setCart(prevData => {
            if (!prevData?.content || !prevData.content[productId]) return prevData;

            if (prevData.content[productId] <= 1) {
                const newCart = { ...prevData };
                delete newCart.content[productId];
                return newCart;
            } else {
                return {
                    ...prevData,
                    content: {
                        ...prevData.content,
                        [productId]: prevData.content[productId] - 1,
                    }
                };
            }
        });
    }, [setCart]);

    const handleClearCart = useCallback(() => {
        if (!window.confirm("Vider tout le panier ?")) return;
        setCart(prev => ({ ...prev, content: {} }));
    }, [setCart]);

    const handleValidate = useCallback(async (skipQuotaWarning = false) => {
        if (!cart?.content || Object.keys(cart.content).length === 0) {
            displayNotification("Échec de validation du panier", "Le panier est vide", "danger")
            return;
        }

        // Minimum imposé par Stripe : sans objet quand on paie à la livraison.
        if (!IS_TOURNEE && productsPriceTotal < 0.5) {
            displayNotification("Échec de validation du panier", "Le total produits doit être d'au moins 0.5€ pour pouvoir procéder au payement en ligne", "danger")
            return;
        }

        const { data: userData, error: userError } = await supabase
            .from("User")
            .select("weight_limit, current_weight, price_limit, current_price, order_limit, current_order")
            .eq('id', user.id)
            .single();

        if (userError) {
            displayNotification("Échec de validation du panier", "Erreur lors du chargement des limites liées à votre compte : " + userError.message, "danger")
            return;
        }

        // Commande en cours de modification : son poids est déjà dans le compteur.
        const userLimits = {
            ...userData,
            current_weight: Math.max(0, (userData.current_weight || 0) - (editedOrder?.quotaWeight || 0)),
        };

        if (userLimits.weight_limit && (userLimits.current_weight + productsWeightTotal) > userLimits.weight_limit) {
            setValidationError(
                "Ce panier dépasse votre quota du mois : il vous reste " +
                formatKg(Math.max(0, userLimits.weight_limit - (userLimits.current_weight || 0))) +
                " et votre panier pèse " + formatKg(productsWeightTotal) + "."
            );
            return;
        }

        const { data: generalMaxWeightData, error: generalMaxWeightError } = await supabase
            .from('constants')
            .select('value, unit')
            .eq("name", "maxCartWeight")
            .maybeSingle();

        // Le poids minimal exigé dépend du motif : un envoi en urgence ne se
        // justifie qu'au-delà d'un certain volume (urgentWeightMin), tandis
        // qu'une dépense étalée sur un chèque relève du seuil ordinaire.
        // La limite haute (maxCartWeight) reste commune.
        const usesUrgentThreshold = isUrgentOrder || authorization?.type === 'colis_urgent';

        const { data: generalMinWeightData, error: generalMinWeightError } = await supabase
            .from('constants')
            .select('value, unit')
            .eq("name", usesUrgentThreshold ? "urgentWeightMin" : "minCartWeight")
            .maybeSingle();

        if (generalMaxWeightError || generalMinWeightError) {
            displayNotification("Échec de validation du panier", "Erreur lors du chargement des limites générales de poids : " + (generalMaxWeightError || generalMinWeightError).message, "danger")
            return;
        }

        const generalMaxWeightLimit = generalMaxWeightData;
        const generalMinWeightLimit = generalMinWeightData;

        if (generalMaxWeightLimit.value && generalMinWeightLimit.value && ((generalMinWeightLimit.value > productsWeightTotal) || (productsWeightTotal > generalMaxWeightLimit.value))) {
            setValidationError(
                "Votre panier pèse " + formatKg(productsWeightTotal) +
                ". Son poids doit être compris entre " + formatKg(generalMinWeightLimit.value) +
                " et " + formatKg(generalMaxWeightLimit.value) + "."
            );
            return;
        }

        const outOfStockProducts = productsInCart.filter(p => cart.content[p.id] > availableStock(p));
        if (outOfStockProducts.length > 0) {
            displayNotification("Échec de validation du panier", "Stock insuffisant", "danger", 7000);
            return;
        }

        // Contrôle du montant accordé, lorsque c'est le bénéficiaire lui-même
        // qui commande. Le décompte définitif se fera côté serveur à
        // l'enregistrement : ce contrôle sert à l'avertir avant qu'il aille
        // plus loin dans le parcours.
        if (authorization) {
            if (new Date(authorization.expiresAt) < new Date()) {
                displayNotification(
                    "Votre accès est terminé",
                    "La date jusqu'à laquelle vous pouviez commander est passée. Rapprochez-vous du service social qui vous accompagne.",
                    "danger", 0
                );
                return;
            }

            const total = roundTwoDigits(productsPriceTotal + shippingCost);
            if (total > remainingAmount) {
                displayNotification(
                    "Montant dépassé",
                    `Votre panier revient à ${total.toFixed(2).replace('.', ',')} € (frais de livraison compris), ` +
                    `alors qu'il vous reste ${remainingAmount.toFixed(2).replace('.', ',')} €. ` +
                    `Retirez quelques produits pour pouvoir valider.`,
                    "danger", 0
                );
                return;
            }
        }
        // Reliquat de quota trop petit pour une future commande : on prévient,
        // sans bloquer, tant qu'il est encore possible de compléter le panier
        // sans dépasser le poids maximum.
        if (!skipQuotaWarning && userLimits.weight_limit) {
            const remainingAfter = userLimits.weight_limit - (userLimits.current_weight || 0) - productsWeightTotal;
            const minW = generalMinWeightLimit.value;
            const maxW = generalMaxWeightLimit.value;
            if (minW && remainingAfter > 0 && remainingAfter < minW
                && (!maxW || productsWeightTotal + remainingAfter <= maxW)) {
                setQuotaWarning({ remaining: remainingAfter, minWeight: minW });
                return;
            }
        }
        navigate("/chose-pickup-point")
    }, [cart, productsPriceTotal, productsWeightTotal, productsInCart, user, navigate, isUrgentOrder, authorization, shippingCost, remainingAmount, roundTwoDigits, editedOrder, availableStock]);

    return (
        <>
            {loading || authorLoading ? (
                <Loading />
            ) : (
                <div className="min-h-screen bg-gradient-to-b from-gray-50 to-white">

                    {paiementInterrompu && (
                        <div className="bg-orange-50 border-b-2 border-[#FF8200]">
                            <div className="max-w-7xl mx-auto px-6 lg:px-12 py-5">
                                <div className="flex items-start gap-4">
                                    <span className="text-3xl flex-shrink-0">💳</span>
                                    <div className="flex-1">
                                        <p className="font-bold text-[#C25E00] mb-1">
                                            Le paiement n'a pas abouti
                                        </p>
                                        <p className="text-gray-700 text-sm leading-relaxed mb-2">
                                            Votre banque a refusé l'opération, ou celle-ci a été interrompue.
                                            Votre panier est conservé : vous pouvez réessayer, avec la même
                                            carte ou une autre.
                                        </p>
                                        <p className="text-gray-600 text-sm leading-relaxed">
                                            Si le refus se répète, rapprochez-vous de votre banque :
                                            elle seule peut vous en indiquer la raison.
                                        </p>
                                    </div>
                                    <button
                                        onClick={() => setPaiementInterrompu(false)}
                                        className="text-gray-400 hover:text-gray-600 text-xl flex-shrink-0"
                                        title="Fermer"
                                    >✕</button>
                                </div>
                            </div>
                        </div>
                    )}

                    <div className="bg-gradient-to-br from-[#3435FF] via-[#2526B7] to-[#1F2099] relative overflow-hidden">
                        <div className="absolute top-0 right-0 w-96 h-96 bg-[#FF8200] opacity-10 rounded-full blur-3xl"></div>
                        <div className="max-w-7xl mx-auto px-6 lg:px-12 py-12 relative z-10 text-center">
                            <div className="flex flex-wrap items-baseline justify-center gap-x-3 gap-y-1">
                                <h1 className="text-3xl lg:text-6xl font-bold text-white">Mon Panier</h1>
                                <p className="text-blue-100 text-base lg:text-lg whitespace-nowrap">
                                    {productsNumberTotal} {productsNumberTotal > 1 ? 'produits' : 'produit'} • {formatKg(productsWeightTotal)}
                                </p>
                            </div>
                            {isUrgentOrder && urgentBeneficiary && (
                                <p className="mt-2 inline-block bg-[#FF8200] text-white text-sm font-semibold px-3 py-1 rounded-full">
                                    🆘 Colis urgent pour {urgentBeneficiary.firstName} {urgentBeneficiary.lastName}
                                </p>
                            )}

                            {authorization && (
                                <div className="mt-4 inline-block bg-white/95 rounded-xl px-5 py-3">
                                    <p className="text-xs uppercase tracking-wide text-gray-500">
                                        Il vous reste
                                    </p>
                                    <p className={`text-2xl font-bold ${productsPriceTotal > availableForProducts ? 'text-red-600' : 'text-[#FF8200]'}`}>
                                        {remainingAmount.toFixed(2).replace('.', ',')} €
                                    </p>
                                    <p className="text-xs text-gray-600 mt-1">
                                        dont {shippingCost.toFixed(2).replace('.', ',')} € de participation aux frais de
                                        livraison, soit <strong>{availableForProducts.toFixed(2).replace('.', ',')} €</strong> pour vos produits
                                    </p>
                                    {productsPriceTotal > availableForProducts && (
                                        <p className="text-xs font-semibold text-red-600 mt-2">
                                            Votre panier dépasse de{' '}
                                            {(productsPriceTotal - availableForProducts).toFixed(2).replace('.', ',')} €.
                                            Retirez quelques produits pour pouvoir valider.
                                        </p>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-12 py-12">
                        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                            <div className="lg:col-span-2 space-y-4 min-w-0">
                                <div className="flex flex-wrap justify-between items-center gap-2 mb-4">
                                    <h2 className="text-2xl font-bold text-[#3435FF]">
                                        Produits ({productsNumberTotal})
                                    </h2>
                                    <div className="flex items-center gap-3">
                                        {productsInCart.length > 0 && (
                                            <button
                                               onClick={handleClearCart}
                                                className="text-red-400 hover:text-red-600 font-semibold text-sm transition-colors flex items-center gap-1"
                                            >
                                                <svg viewBox="0 0 32 32" fill="currentColor" className="h-4 w-4">
                                                    <path d="M13.5 6.5V7h5v-.5a2.5 2.5 0 0 0-5 0Zm-2 .5v-.5a4.5 4.5 0 1 1 9 0V7H28a1 1 0 1 1 0 2h-1.508L24.6 25.568A5 5 0 0 1 19.63 30h-7.26a5 5 0 0 1-4.97-4.432L5.508 9H4a1 1 0 0 1 0-2h7.5Zm2.5 6.5a1 1 0 1 0-2 0v10a1 1 0 1 0 2 0v-10Zm5-1a1 1 0 0 0-1 1v10a1 1 0 1 0 2 0v-10a1 1 0 0 0-1-1Z" />
                                                </svg>
                                                Vider le panier
                                            </button>
                                        )}

                                        <a
                                            href="/catalog"
                                            className="text-[#FF8200] hover:text-[#ff9800] font-semibold text-sm transition-colors"
                                        >
                                            + Ajouter des produits
                                        </a>
                                    </div>
                                </div>

                                {productsInCart.length === 0 ? (
                                    <div className="bg-white rounded-xl shadow-md p-12 text-center">
                                        <div className="text-6xl mb-4">🛒</div>
                                        <h3 className="text-2xl font-bold text-gray-800 mb-2">
                                            Votre panier est vide
                                        </h3>
                                        <p className="text-gray-600 mb-6">
                                            Découvrez nos produits et ajoutez-les à votre panier
                                        </p>
                                        <a
                                            onClick={() => navigate("/catalog")}
                                            className="inline-block bg-[#3435FF] hover:bg-[#5253ff] text-white px-8 py-3 rounded-lg font-semibold transition-all shadow-lg hover:shadow-xl"
                                        >
                                            Voir les produits
                                        </a>
                                    </div>
                                ) : (
                                    <div className="space-y-3">
                                        {productsInCart.map((product) => (
                                            cart?.content?.[product.id] && (
                                                <DisplayProductCard
                                                    key={product.id}
                                                    product={product}
                                                    quantity={cart.content[product.id]}
                                                    onAdd={() => handleAddToCart(product)}
                                                    onRemove={() => handleRemoveFromCart(product.id)}
                                                    roundTwoDigits={roundTwoDigits}
                                                />
                                            )
                                        ))}
                                    </div>
                                )}
                            </div>

                            <div className="lg:col-span-1  min-w-0">
                                <div className="bg-white rounded-2xl shadow-xl p-6 sticky top-6 border-t-4 border-[#FF8200]">
                                    <h2 className="text-2xl font-bold text-[#3435FF] mb-6">
                                        Récapitulatif
                                    </h2>

                                    <div className="space-y-4 mb-6">
                                        <div className="flex justify-between text-gray-700">
                                            <span>Total produits</span>
                                            <span className="font-semibold">{productsPriceTotal}€</span>
                                        </div>

                                        <div className="flex justify-between text-gray-700">
                                            <span className="relative group inline-flex items-center gap-1">
                                                Poids total
                                                <span className="cursor-help">ℹ️</span>
                                                <span className="absolute left-0 bottom-full mb-2 hidden group-hover:block z-10
                                                                bg-gray-800 text-white text-xs rounded-lg px-3 py-2 w-64 shadow-lg pointer-events-none">
                                                    💡 Le poids de l'emballage est inclus dans ce total.
                                                    <span className="absolute top-full left-4 border-4 border-transparent border-t-gray-800" />
                                                </span>
                                            </span>
                                            <span className="font-semibold">{formatKg(productsWeightTotal)}</span>
                                        </div>

                                        {!IS_TOURNEE && (
                                            <div className="flex justify-between text-gray-700">
                                                <span className="text-sm">Participation solidaire</span>
                                                <span className="font-semibold">{shippingCost}€</span>
                                            </div>
                                        )}

                                        <div className="flex justify-between text-gray-700">
                                            <span>Nombre de produits</span>
                                            <span className="font-semibold">{productsNumberTotal}</span>
                                        </div>

                                        <div className="border-t-2 border-gray-200 pt-4">
                                            <div className="flex justify-between items-center">
                                                <span className="text-2xl font-bold text-[#3435FF]">Total</span>
                                                <span className="text-3xl font-bold text-[#FF8200]">
                                                    {roundTwoDigits(productsPriceTotal + shippingCost)}€
                                                </span>
                                            </div>
                                        </div>
                                    </div>

                                    {quotaWarning && (
                                        <div
                                            ref={warningRef}
                                            role="alert"
                                            className="mb-4 p-4 rounded-lg bg-orange-50 border border-[#FF8200] text-sm text-gray-800"
                                        >
                                            <p className="font-bold text-[#c25e00] mb-2">
                                                Attention : après cette commande, il ne vous restera que {formatKg(quotaWarning.remaining)} sur votre quota du mois !
                                            </p>
                                            <p className="mb-2">
                                                Une commande devant peser au moins {formatKg(quotaWarning.minWeight)}, ce reliquat ne pourra plus être utilisé.
                                            </p>
                                            <p className="mb-3">
                                                Vous pouvez ajouter jusqu'à {formatKg(quotaWarning.remaining)} de produits maintenant pour profiter de la totalité de votre quota mensuel.
                                            </p>
                                            <div className="flex flex-col sm:flex-row gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() => navigate("/catalog")}
                                                    className="flex-1 py-2 rounded-lg font-semibold bg-[#3435FF] text-white"
                                                >
                                                    Ajouter des produits
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => { setQuotaWarning(null); handleValidate(true); }}
                                                    className="flex-1 py-2 rounded-lg font-semibold border border-gray-300 text-gray-700 bg-white"
                                                >
                                                    Commander quand même
                                                </button>
                                            </div>
                                        </div>
                                    )}

                                    {validationError && (
                                        <div
                                            ref={errorRef}
                                            role="alert"
                                            className="mb-4 p-3 rounded-lg bg-red-50 border border-red-300 text-red-700 text-sm font-medium"
                                        >
                                            {validationError}
                                        </div>
                                    )}

                                    <button
                                        onClick={() => handleValidate()}
                                        disabled={!cart?.content || Object.keys(cart.content).length === 0}
                                        className={`w-full py-4 rounded-lg font-bold text-lg transition-all shadow-lg ${!cart?.content || Object.keys(cart.content).length === 0
                                            ? 'bg-gray-300 text-gray-500 cursor-not-allowed'
                                            : 'bg-gradient-to-r from-[#FF8200] to-[#ff9800] hover:from-[#ff9800] hover:to-[#FF8200] text-white hover:shadow-xl transform hover:-translate-y-1'
                                            }`}
                                    >
                                        {!cart?.content || Object.keys(cart.content).length === 0
                                            ? 'Panier vide'
                                            : 'Valider ma commande'
                                        }
                                    </button>

                                    <div className="mt-4 text-xs text-center text-gray-500">
                                        <p>{IS_TOURNEE ? 'Paiement à la livraison' : '🔒 Paiement sécurisé'}</p>
                                        {/* Conseil paiement par téléphone : uniquement quand la personne paie
                                            elle-même (pas pour un colis urgent ni une commande sur autorisation) */}
                                        {!IS_TOURNEE && !isUrgentOrder && !authorization && (
                                            <div className="mt-4 p-3 rounded-lg bg-blue-50 border border-blue-200 text-sm text-gray-700">
                                                <p className="font-semibold text-[#3435FF] mb-1">💡 Payez avec votre téléphone</p>
                                                <p>
                                                    Votre carte est enregistrée dans Google Wallet ou Apple Pay ?
                                                    Sur la page de paiement, touchez simplement le bouton
                                                    Google Pay ou Apple Pay : pas de numéro de carte à saisir.
                                                </p>
                                                <a href="/Faq#googlepay" className="inline-block mt-2 text-[#3435FF] font-semibold underline">
                                                    Comment enregistrer ma carte ?
                                                </a>
                                            </div>
                                        )}

                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div >
            )
            }
        </>
    )
}
export default Cart
