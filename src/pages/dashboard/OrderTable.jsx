// =============================================================================
// HISTORIQUE DES MODIFICATIONS
// =============================================================================
//
// Date          Auteur        Description
// ----------    ----------    -------------------------------------------------
// 2026-06-07    Louvel       Ajout shippingCost dans la facture
// 2026-06-08    Louvel       Ajout packagingWeight pour le calcul du poids brut
//                            du colis : poids des produits + poids de l'emballage
// 2026-06-08    Louvel       Traitement du colis en mode "relais"
// 2026-06-08    Louvel       Blindage complet du code pour le mode "relais" (validation des champs, gestion des erreurs)
// 2026-06-09    Louvel       create-dpd-label => dpd-create-label-relay
// 2026-06-27    Louvel       ajout du shippingCost de l'expédition sur la facture de l'utilisateur
// 2026-08-02    Louvel       prise en compte bucket "invoices"
// 2026-08-12    Louvel       colis urgent : étiquette DPD établie au nom du
//                            bénéficiaire (UrgentBeneficiary) et non du centre
//                            social émetteur de la commande ; badge dans la
//                            liste des commandes
// 2026-11-02    Louvel       clé "ville" du destinataire (était "vville") ;
//                            affichage du message d'erreur renvoyé par
//                            l'Edge Function (refus DPD lisible, ex. code postal)
// 2026-12-01    Louvel       Demande des préparateurs de colis : poids total et
//                            téléphone du destinataire affichés dans la commande ;
//                            n° de colis, point relais et poids figés dans la
//                            commande à la génération de l'étiquette ; export CSV
//                            du récap colis (fichier des livraisons DPD)
// 2026-12-02    Louvel       Export du récap colis en Excel (.xlsx) au lieu du
//                            CSV : le tableur supprimait le 0 du téléphone et
//                            affichait le n° colis en notation scientifique
// 2026-12-09    Louvel       Retour arrière d'une expédition (colis endommagé
//                            par DPD, à renvoyer) : bouton « Nouvelle étiquette »
//                            (commandes Expédiées uniquement, avec mise en garde)
//                            qui repasse la commande en "Payée" ; l'expédition
//                            annulée (n° colis, étiquette…) est archivée dans
//                            shippingHistory ; référence DPD suffixée -R1, -R2…
// 2026-12-27    Louvel       #118 : le détail d'une commande affiche le total de
//                            la ligne (prix × quantité) et non plus le seul
//                            prix unitaire, désormais rappelé à côté ; ligne
//                            « Participation solidaire » au-dessus du total
//
// =============================================================================

// Importing dependencies
import { useEffect, useState } from "react";
import { useAuthor } from "@context/AuthorContext";
import { useNavigate } from "react-router-dom";
import { displayNotification } from '@lib/displayNotification.jsx';
import { IS_TOURNEE } from "@lib/deliveryMode.js";
import { formatTourneeDate, withTourneeStatus } from "@lib/tournees.js";
import { supabase } from "@lib/supabaseClient";
import { getPickupPoint } from '@lib/pudo_helper.js';

// Importing common components
import Loading from "@common/Loading.jsx";

// Importing content
import content from "../../content/sender_content.json";

/**
 * Component to display and manage orders in the admin dashboard.
 * Allows admins to view, confirm delivery, and manage orders.
 * @returns {React.ReactElement} OrderTable component.
 */
function OrderTable() {
    const [orders, setOrders] = useState([]);
    const [loadingOrders, setLoadingOrders] = useState(true);
    const [expandedOrder, setExpandedOrder] = useState(null);
    const [activeTab, setActiveTab] = useState('paid');
    const [isGeneratingLabel, setIsGeneratingLabel] = useState(false);
    const [isExporting, setIsExporting] = useState(false);
    // Poids de l'emballage (g), lu une fois dans constants
    const [packagingWeightG, setPackagingWeightG] = useState(0);
    // Coordonnées des bénéficiaires de colis urgents, par id
    const [urgentContacts, setUrgentContacts] = useState({});

    const { isAdmin, loading } = useAuthor();
    const navigate = useNavigate();

    useEffect(() => {
        if (loading) return;
        if (!isAdmin) {
            navigate("/admin");
            return;
        }
        fetchOrders();
    }, [loading]);

    const fetchOrders = async () => {
        setLoadingOrders(true);
        const { data, error } = await supabase
            .from("cart")
            .select(`
                id,
                client_id,
                content,
                price,
                delivered,
                created_at,
                status,
                referenceNumber,
                shippingLabelFileName,
                invoiceFileName,
                pickupPoint,
                isUrgent,
                urgentBeneficiaryId,
                urgentBeneficiaryName,
                parcelNumber,
                pickupPointName,
                pickupPointAddress,
                pickupPointZip,
                pickupPointCity,
                shippingWeightKg,
                shippingHistory,
                ${IS_TOURNEE ? "Tournee(date, status), Commune(name)," : ""}
                User: client_id (
                firstName,
                lastName,
                email,
                phone
                )
            `)
            .order("created_at", { ascending: false });

        if (error) {
            displayNotification("Erreur de chargement", error.message, "danger")
            setLoadingOrders(false);
            return;
        }
        setOrders(data);

        // Poids de l'emballage, pour le poids total affiché
        const { data: packagingData } = await supabase
            .from('constants')
            .select('value')
            .eq('name', 'packagingWeight')
            .maybeSingle();
        setPackagingWeightG(parseFloat(packagingData?.value ?? 0) || 0);

        // Colis urgents : le destinataire est le bénéficiaire, pas le centre
        // social titulaire du compte. On charge ses coordonnées en une requête.
        const urgentIds = [...new Set(data.filter(o => o.isUrgent && o.urgentBeneficiaryId).map(o => o.urgentBeneficiaryId))];
        if (urgentIds.length > 0) {
            const { data: benefData } = await supabase
                .from("UrgentBeneficiary")
                .select("id, phone, email")
                .in("id", urgentIds);
            setUrgentContacts(Object.fromEntries((benefData ?? []).map(b => [b.id, b])));
        } else {
            setUrgentContacts({});
        }
        setLoadingOrders(false);
    };

    // ── Helpers colisage ─────────────────────────────────────────────────────
    const parseContent = (content) => {
        try {
            return Array.isArray(content) ? content : JSON.parse(content || "[]");
        } catch {
            return [];
        }
    };

    // Poids brut du colis en kg : poids figé à l'expédition s'il existe,
    // sinon produits (weight en g × quantité) + emballage.
    const orderWeightKg = (order) => {
        if (order.shippingWeightKg != null) return parseFloat(order.shippingWeightKg);
        const productsG = parseContent(order.content).reduce(
            (acc, p) => acc + (parseFloat(p.weight) || 0) * (parseFloat(p.quantity) || 0), 0);
        return (productsG + packagingWeightG) / 1000;
    };

    const formatKg = (kg) => `${kg.toLocaleString('fr-FR', { minimumFractionDigits: 3, maximumFractionDigits: 3 })} kg`;

    // Participation solidaire (transport) comprise dans le prix de la commande.
    // Déduite du prix enregistré, et non lue dans constants : elle reste juste
    // pour les anciennes commandes si le tarif change.
    const participationOf = (order) => {
        const products = parseContent(order.content).reduce(
            (acc, p) => acc + (parseFloat(p.salePrice) || 0) * (parseFloat(p.quantity) || 0), 0);
        return Math.round(((order.price || 0) - products) * 100) / 100;
    };

    // Téléphone / mail du destinataire réel du colis
    const recipientContact = (order) => {
        if (order.isUrgent && order.urgentBeneficiaryId) {
            const b = urgentContacts[order.urgentBeneficiaryId];
            return { phone: b?.phone || "", email: b?.email || "" };
        }
        return { phone: order.User?.phone || "", email: order.User?.email || "" };
    };

    const recipientName = (order) => {
        if (order.isUrgent) return order.urgentBeneficiaryName || "";
        return order.User ? `${order.User.firstName} ${order.User.lastName.toUpperCase()}` : "";
    };

    const pickupIdOf = (order) => {
        if (order.pickupPoint) return order.pickupPoint;
        const item = parseContent(order.content).find(it => it && (it.pickupPointId || it.pickup_point));
        return item?.pickupPointId || item?.pickup_point || "";
    };

    // Export Excel du récap colis (onglet affiché) pour le fichier des livraisons DPD.
    // Téléphone, n° colis, n° relais et CP sont écrits en TEXTE : à l'ouverture d'un
    // CSV, le tableur les prenait pour des nombres (0 initial perdu, 1,02E+13…).
    const exportRecapXLSX = async (ordersToExport) => {
        if (ordersToExport.length === 0) {
            displayNotification("Rien à exporter", "Aucune commande dans cet onglet", "warning");
            return;
        }
        setIsExporting(true);
        try {
            const pickupCache = {};
            const rows = [];
            for (const order of ordersToExport) {
                const pickupId = pickupIdOf(order);
                let relay = {
                    name: order.pickupPointName,
                    address: order.pickupPointAddress,
                    zip: order.pickupPointZip,
                    city: order.pickupPointCity,
                };
                // Commandes antérieures à la mise en place : relais interrogé chez DPD
                if (!relay.name && pickupId) {
                    try {
                        pickupCache[pickupId] ??= await getPickupPoint(pickupId);
                        const pp = pickupCache[pickupId];
                        relay = {
                            name: pp?.name,
                            address: `${pp?.address1 || ""} ${pp?.address2 || ""}`.trim(),
                            zip: pp?.zipCode,
                            city: pp?.city,
                        };
                    } catch {
                        // relais introuvable : colonnes laissées vides
                    }
                }
                const contact = recipientContact(order);
                rows.push([
                    order.referenceNumber || `CMD-${order.id}`,
                    recipientName(order),
                    order.parcelNumber || "",
                    pickupId,
                    relay.name || "",
                    relay.address || "",
                    relay.zip || "",
                    relay.city || "",
                    contact.phone,
                    contact.email,
                    Math.round(orderWeightKg(order) * 1000) / 1000,
                ]);
            }

            const header = ["Référence", "Destinataire", "N° colis", "N° point relais",
                "Nom point relais", "Adresse point relais", "CP point relais", "Ville point relais",
                "Tél destinataire", "Mail destinataire", "Poids (kg)"];
            const POIDS = header.length - 1;
            const sheetData = [
                header.map(h => ({ value: h, fontWeight: 'bold' })),
                ...rows.map(r => r.map((v, i) => (
                    i === POIDS
                        ? { value: v, type: Number, format: '0.000' }
                        : { value: String(v ?? ""), type: String }
                ))),
            ];
            const columns = [14, 24, 17, 14, 28, 32, 10, 20, 15, 30, 10].map(width => ({ width }));

            // Bibliothèque chargée seulement au moment de l'export
            const { default: writeExcelFile } = await import('write-excel-file/browser');
            await writeExcelFile(sheetData, { columns, stickyRowsCount: 1 })
                .toFile(`recap_colis_${activeTab}_${new Date().toISOString().split("T")[0]}.xlsx`);

            const missing = rows.filter(r => !r[2]).length;
            if (missing > 0) {
                displayNotification("Export terminé",
                    `${missing} commande(s) sans n° de colis (étiquette générée avant la mise en place ou proxy DPD non à jour)`,
                    "warning");
            } else {
                displayNotification("Export terminé", `${rows.length} colis exporté(s)`, "success");
            }
        } catch (error) {
            displayNotification("Erreur d'export", error.message, "danger");
        } finally {
            setIsExporting(false);
        }
    };

    const generateDPDLabel = async (order) => {
        setIsGeneratingLabel(true);
        try {
            // ── Récupération du poids d'emballage depuis constants ────────────
            const totalProductsWeightKg = order.content.reduce((acc, product) => {
            return acc + (parseFloat(product.weight) * parseFloat(product.quantity)) / 1000;
            }, 0);

            const { data: packagingData } = await supabase
                .from('constants')
                .select('value')
                .eq('name', 'packagingWeight')
                .maybeSingle();
            const packagingWeightKg = parseFloat(packagingData?.value ?? 0) / 1000;
            const totalWeightKg = totalProductsWeightKg + packagingWeightKg;
            // ─────────────────────────────────────────────────────────────────

            const shippingDate = new Date().toISOString().split("T")[0];
            // Réexpédition après retour arrière : référence distincte (-R1, -R2…)
            // pour ne pas confondre les deux colis dans le suivi DPD.
            const resendCount = Array.isArray(order.shippingHistory) ? order.shippingHistory.length : 0;
            const referenceNumber = resendCount > 0 ? `CMD-${order.id}-R${resendCount}` : `CMD-${order.id}`;

            const userData = await (async () => {
                // Pour un colis urgent, le compte à l'origine de la commande est
                // le centre social (MDS) : le destinataire réel du colis est le
                // bénéficiaire dont la fiche est rattachée à la commande. C'est
                // donc ses coordonnées qui doivent figurer sur l'étiquette et
                // servir à la notification DPD.
                if (order.isUrgent && order.urgentBeneficiaryId) {
                    const { data: beneficiaryData, error: beneficiaryError } = await supabase
                        .from("UrgentBeneficiary")
                        .select("phone, email, firstName, lastName, postalCode, city, address, addAddress")
                        .eq("id", order.urgentBeneficiaryId)
                        .single();

                    if (beneficiaryError || !beneficiaryData) {
                        displayNotification(
                            "Bénéficiaire introuvable",
                            beneficiaryError?.message || "La fiche a peut-être été supprimée depuis la commande.",
                            "danger"
                        );
                        throw new Error(
                            `Impossible de récupérer la fiche bénéficiaire de la commande urgente ${order.id}`
                        );
                    }
                    return beneficiaryData;
                }

                const { data: userData, error: userError } = await supabase
                    .from("User")
                    .select("phone, email, firstName, lastName, postalCode, city, address, addAddress")
                    .eq("id", order.client_id)
                    .single();
                if (userError) {
                    displayNotification("Utilisateur introuvable", userError.message, "danger");
                    throw new Error(`Impossible de récupérer les données de l'utilisateur: ${userError.message}`);
                }
                return userData;
            })();

            // 2. Récupération du point relais
            let pickupId = order.pickupPoint;

            if (!pickupId) {
                let contentArr = [];
                try {
                    contentArr = Array.isArray(order.content) ? order.content : JSON.parse(order.content || "[]");
                } catch (e) {
                    contentArr = [];
                }
                const itemWithPickup = contentArr.find(it => it && (it.pickupPointId || it.pickup_point));
                pickupId = itemWithPickup?.pickupPointId || itemWithPickup?.pickup_point;
            }

            if (!pickupId) {
                displayNotification("Erreur", "Aucun pickup point associé à cette commande", "danger");
                throw new Error("pickupId not found for order " + order.id);
            }

            const pickupPoint = await getPickupPoint(pickupId);

            // 3. Vérification que pickupPoint existe
            if (!pickupPoint) {
                throw new Error(`Point relais introuvable pour l'ID: ${pickupId}`);
            }

            // 4. Valeurs par défaut
            const defaultPhone = "0651047772";
            const defaultEmail = "ba220.epicerie@banquealimentaire.org";

            // 5. Normalisation du téléphone (suppression du +33)
            const normalizePhone = (phone) => phone?.replace(/^\+33/, '0');

            // 6. Construction des objets destinataire et expéditeur
            const destinataire = {
                nom: `${userData?.firstName || ''} ${userData?.lastName || ''}`.trim() || pickupPoint.name || "Client",
                pays: "FR",
                cp: userData?.postalCode || pickupPoint.zipCode, // Code postal du destinataire ou du point relais
                ville: userData?.city || pickupPoint.city, // Ville du destinataire ou du point relais
                rue: userData?.address || `${pickupPoint.address1 || ""} ${pickupPoint.address2 || ""}`.trim(),
                contact: {
                    phone: normalizePhone(userData?.phone) || defaultPhone,
                    email: userData?.email || defaultEmail,
                },
            };

            const expediteur = {
                nom: content.adresse.nom,
                pays: content.adresse.pays,
                cp: content.adresse.cp,
                ville: content.adresse.ville,
                rue: content.adresse.rue,
                contact: {
                phone: normalizePhone(content.adresse.phone) || defaultPhone,
                },
            };

            // 7. Construction du payload pour le mode "relais"
            const payload = {
                mode: "relais",
                poids: totalWeightKg,
                shippingdate: shippingDate,
                referencenumber: referenceNumber,
                relais: {
                    shopid: pickupId, // ID DPD du point relais
                    sms: normalizePhone(userData?.phone) || defaultPhone, // Téléphone du destinataire
                    email: userData?.email || defaultEmail, // email du destinataire
                },
                destinataire,
                expediteur,
            };

            // 8. Validation du payload
            if (!payload.relais?.shopid) {
                throw new Error("ID du point relais manquant dans le payload.");
            }
            if (!payload.destinataire?.contact?.phone) {
                throw new Error("Téléphone du destinataire manquant.");
            }

            console.log("Payload DPD (mode relais) :", payload);

            // 9. Appel à l'Edge Function
            const { data: labelData, error: functionError } = await supabase.functions.invoke(
                "dpd-create-label-relay",
                {
                    body: payload,
                }
            );

            if (functionError) {
                // Sur un statut non-2xx, supabase-js ne renvoie qu'un message générique ;
                // le message lisible de l'Edge Function ({ error: "..." }) est dans
                // la réponse jointe : functionError.context.
                let message = functionError.message;
                if (functionError.context && typeof functionError.context.json === "function") {
                    try {
                        const body = await functionError.context.json();
                        if (body?.error) message = body.error;
                    } catch {
                        // corps non JSON : on garde le message générique
                    }
                }
                throw new Error(message);
            }

            let pdfBlob;
            // N° de colis DPD, renvoyé par l'Edge Function avec le PDF
            const parcelNumber = (labelData && typeof labelData === 'object' && !(labelData instanceof Blob))
                ? (labelData.parcelNumber || null)
                : null;

            if (labelData instanceof Blob) {
                pdfBlob = labelData;
            } else if (labelData instanceof ArrayBuffer) {
                pdfBlob = new Blob([labelData], { type: "application/pdf" });
            } else if (labelData instanceof Uint8Array) {
                pdfBlob = new Blob([labelData], { type: "application/pdf" });
            } else if (typeof labelData === 'string' && labelData.startsWith('%PDF')) {
                const encoder = new TextEncoder();
                const uint8Array = encoder.encode(labelData);
                pdfBlob = new Blob([uint8Array], { type: "application/pdf" });
            } else if (typeof labelData === 'string') {
                try {
                    const binaryString = atob(labelData);
                    const bytes = new Uint8Array(binaryString.length);
                    for (let i = 0; i < binaryString.length; i++) {
                        bytes[i] = binaryString.charCodeAt(i);
                    }
                    pdfBlob = new Blob([bytes], { type: "application/pdf" });
                } catch (e) {
                    throw new Error("Impossible de décoder le PDF: " + e.message);
                }
            } else if (typeof labelData === 'object' && labelData !== null) {
                if (labelData.pdf && typeof labelData.pdf === 'string') {
                    const binaryString = atob(labelData.pdf);
                    const bytes = new Uint8Array(binaryString.length);
                    for (let i = 0; i < binaryString.length; i++) {
                        bytes[i] = binaryString.charCodeAt(i);
                    }
                    pdfBlob = new Blob([bytes], { type: "application/pdf" });
                } else {
                    throw new Error(`Format d'objet inattendu`);
                }
            } else {
                throw new Error(`Type inattendu: ${typeof labelData}`);
            }

            if (!pdfBlob || pdfBlob.size === 0) {
                throw new Error("Le PDF généré est vide ou invalide");
            }

            // Renvoi : nouveau fichier (label-{id}-R1.pdf…) plutôt que d'écraser
            // l'ancienne étiquette — le bucket "labels" n'autorise pas l'UPDATE
            // (RLS) et l'étiquette annulée reste ainsi archivée.
            const fileName = resendCount > 0 ? `label-${order.id}-R${resendCount}.pdf` : `label-${order.id}.pdf`;

            const url = URL.createObjectURL(pdfBlob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `label_${order.id}.pdf`;
            a.click();
            URL.revokeObjectURL(url);

            const { error: uploadError } = await supabase
                .storage
                .from("labels")
                .upload(fileName, pdfBlob, {
                    contentType: "application/pdf",
                    upsert: true,
                });

            if (uploadError) {
                throw new Error(`Erreur upload: ${uploadError.message}`);
            }

            const { error: updateError } = await supabase
                .from("cart")
                .update({
                    referenceNumber: referenceNumber,
                    shippingLabelFileName: fileName,
                    status: "validated",
                    // Récap colis : informations figées au moment de l'expédition
                    parcelNumber: parcelNumber,
                    pickupPointName: pickupPoint.name || null,
                    pickupPointAddress: `${pickupPoint.address1 || ""} ${pickupPoint.address2 || ""}`.trim() || null,
                    pickupPointZip: pickupPoint.zipCode || null,
                    pickupPointCity: pickupPoint.city || null,
                    shippingWeightKg: Math.round(totalWeightKg * 1000) / 1000,
                })
                .eq("id", order.id);

            if (updateError) {
                throw new Error(`Erreur mise à jour: ${updateError.message}`);
            }

            displayNotification("Label généré", `Label DPD généré pour la commande ${order.id}`, "success");
            fetchOrders();
        } catch (error) {
            displayNotification("Erreur", error.message, "danger");
        } finally {
            setIsGeneratingLabel(false);
        }
    };

    const updateOrderStatus = async (id, newStatus, successMessage) => {
        // if (!confirm(`Êtes-vous sûr de vouloir passer cette commande au statut "${newStatus}" ?`)) return;

        const { error } = await supabase
            .from("cart")
            .update({ status: newStatus })
            .eq("id", id);

        if (error) {
            displayNotification("Erreur de mise à jour", error.message, "danger");
        } else {
            displayNotification("Statut mis à jour", successMessage, "success");
            fetchOrders();
        }
    };

    // En tournée, pas d'étiquette : la commande passe simplement en préparation.
    const prepareTournee = (id) => updateOrderStatus(id, 'validated', `Commande ${id} marquée comme "En préparation" ✅`);
    const prepareDPD = (id) => generateDPDLabel(orders.find(o => o.id === id), updateOrderStatus(id, 'validated', `Commande ${id} marquée comme "En préparation DPD" ✅`));
    const markAsShipped = (id) => updateOrderStatus(id, 'shipped', `Commande ${id} marquée comme "Expédiée" ✅`);
    const confirmDelivery = (id) => updateOrderStatus(id, 'delivered', `Commande ${id} marquée comme "Livrée" ✅`);

    /**
     * Retour arrière d'une expédition : la commande repasse en "Payée" pour
     * pouvoir générer une nouvelle étiquette DPD (colis endommagé, perdu,
     * étiquette erronée…). Les données de l'expédition annulée sont archivées
     * dans shippingHistory avant d'être vidées. Le stock n'est pas modifié.
     */
    const revertToPaid = async (order) => {
        // Réservé aux commandes expédiées (colis remis à DPD puis endommagé,
        // perdu ou retourné). Pas de retour arrière pour les autres statuts.
        if (order.status !== 'shipped') return;

        const ok = window.confirm(
            `⚠️ ATTENTION — Commande ${order.id} (Expédiée)\n\n` +
            `Cette action est réservée au cas où le colis doit être RENVOYÉ ` +
            `(colis endommagé, perdu ou retourné par DPD).\n\n` +
            `• La commande repassera en "Payée" et une NOUVELLE étiquette DPD devra être générée.\n` +
            `• L'étiquette actuelle${order.parcelNumber ? ` (colis ${order.parcelNumber})` : ""} ne devra plus être utilisée : ` +
            `conservez-la pour la réclamation DPD.\n` +
            `• Le stock n'est PAS modifié : si le colis est refait avec de nouveaux produits, corrigez le stock à la main.\n\n` +
            `Continuer ?`
        );
        if (!ok) return;

        const reason = window.prompt(
            `Motif du renvoi de la commande ${order.id} (obligatoire) :`,
            "Colis endommagé par DPD"
        );
        if (reason === null) return;           // Annuler
        if (!reason.trim()) {
            displayNotification("Retour arrière annulé", "Le motif est obligatoire.", "warning");
            return;
        }

        const history = Array.isArray(order.shippingHistory) ? order.shippingHistory : [];
        const entry = {
            date: new Date().toISOString(),
            fromStatus: order.status,
            reason: reason.trim(),
            parcelNumber: order.parcelNumber || null,
            referenceNumber: order.referenceNumber || null,
            labelFileName: order.shippingLabelFileName || null,
            shippingWeightKg: order.shippingWeightKg ?? null,
            pickupPointName: order.pickupPointName || null,
        };

        const { data, error } = await supabase
            .from("cart")
            .update({
                status: "paid",
                delivered: false,
                referenceNumber: null,
                shippingLabelFileName: null,
                parcelNumber: null,
                pickupPointName: null,
                pickupPointAddress: null,
                pickupPointZip: null,
                pickupPointCity: null,
                shippingWeightKg: null,
                shippingHistory: [...history, entry],
            })
            .eq("id", order.id)
            .eq("status", order.status)        // garde-fou : statut inchangé entre-temps
            .select("id");

        if (error) {
            displayNotification("Erreur de retour arrière", error.message, "danger");
            return;
        }
        if (!data || data.length === 0) {
            displayNotification("Retour arrière impossible", "Le statut de la commande a changé entre-temps : rechargez la page.", "warning");
            fetchOrders();
            return;
        }
        displayNotification(
            "Commande repassée en Payée",
            `Commande ${order.id} : utilisez « Préparer DPD » pour générer la nouvelle étiquette.`,
            "success"
        );
        setActiveTab('paid');
        fetchOrders();
    };


    if (loading || loadingOrders) {
        return <Loading />;
    }

    const paidOrders = orders.filter((o) => o.status === 'paid');
    const validatedOrders = orders.filter((o) => o.status === 'validated');
    const shippedOrders = orders.filter((o) => o.status === 'shipped');
    const deliveredOrders = orders.filter((o) => o.status === 'delivered');

    const displayOrders = {
        paid: paidOrders,
        validated: validatedOrders,
        shipped: shippedOrders,
        delivered: deliveredOrders,
    }[activeTab] || [];

    // helper to display order content
    const renderContent = (content) => {
        try {
            const items = Array.isArray(content) ? content : JSON.parse(content);
            return (
                <div className="space-y-2">
                    {items.map((item) => (
                        <div key={item.id} className="flex justify-between items-center bg-white p-2 rounded border border-gray-200">
                            <div className="flex items-center gap-2">
                                <span className="bg-rayonblue text-white px-2 py-1 rounded text-xs font-semibold">
                                    {item.quantity}x
                                </span>
                                <span className="text-gray-800">{item.name}</span>
                            </div>
                            <div className="ml-4 text-right whitespace-nowrap">
                                {item.quantity > 1 && (
                                    <span className="text-xs text-gray-500 mr-3">{item.salePrice.toFixed(2)} € l'unité</span>
                                )}
                                <span className="text-rayonorange font-semibold">{(item.salePrice * item.quantity).toFixed(2)} €</span>
                            </div>
                        </div>
                    ))}
                </div>
            );
        } catch (e) {
            return <pre className="text-xs bg-red-50 p-2 rounded">{JSON.stringify(content, null, 2)}</pre>;
        }
    };

    const dpdStatus = {
        paid: { label: "Payée", color: "text-blue-600", bgColor: "bg-blue-100" },
        validated: { label: "En préparation DPD", color: "text-yellow-600", bgColor: "bg-yellow-100" },
        shipped: { label: "Expédiée", color: "text-purple-600", bgColor: "bg-purple-100" },
        delivered: { label: "Livrée", color: "text-green-600", bgColor: "bg-green-100" },
    };
    const statusConfig = IS_TOURNEE ? withTourneeStatus(dpdStatus) : dpdStatus;

    async function downloadLabel(order) {
        const { data: labelData, error: labelError } = await supabase
            .storage
            .from("labels")
            .download(order.shippingLabelFileName);

        if (labelError) {
            displayNotification("Erreur lors du téléchargement de l'étiquette " + order.shippingLabelFileName, labelError.message, "danger")
        } else {
            const url = URL.createObjectURL(labelData);
            const a = document.createElement('a');
            a.href = url;
            a.download = `label_${order.id}.pdf`;
            a.click();
            URL.revokeObjectURL(url);
        }
    }

async function downloadInvoice(order) {
    const { data: invoiceData, error: invoiceError } = await supabase
        .storage
        .from("invoices")
        .download(order.invoiceFileName);

    if (invoiceError) {
        displayNotification("Erreur lors du téléchargement de la facture " + order.invoiceFileName, invoiceError.message, "danger")
    } else {
        const url = URL.createObjectURL(invoiceData);
        const a = document.createElement('a');
        a.href = url;
        a.download = `facture_${order.id}.pdf`;
        a.click();
        URL.revokeObjectURL(url);
    }
}

async function generateInvoice(order) {
    try {
        const { data: userData, error: userError } = await supabase
            .from("User")
            .select("firstName, lastName, address, city, postalCode")
            .eq("id", order.client_id)
            .single();

        if (userError) {
            throw new Error(`Impossible de récupérer les données de l'utilisateur: ${userError.message}`);
        }

        const { data: shippingData } = await supabase
            .from('constants')
            .select('value')
            .eq('name', 'shippingCost')
            .maybeSingle();
        const shippingCost = parseFloat(shippingData?.value) || 1.35;

        const contentArray = Array.isArray(order.content)
            ? order.content
            : JSON.parse(order.content || "[]");

        const { error: functionError } = await supabase.functions.invoke("create-invoice", {
            body: {
                cartId: order.id,
                client: {
                    id: order.client_id,
                    firstName: userData.firstName,
                    lastName: userData.lastName,
                    address: userData.address,
                    city: userData.city,
                    postalCode: userData.postalCode,
                },
                items: contentArray,
                shippingCost,
                totalPrice: order.price,
            },
        });

        if (functionError) {
            throw new Error(functionError.message);
        }

        displayNotification("Facture générée", `Facture créée pour la commande ${order.id}`, "success");
        fetchOrders();
    } catch (error) {
        displayNotification("Erreur", "Impossible de générer la facture : " + error.message, "danger");
    }
}

    return (
        <div className="p-6 bg-gray-50 min-h-screen">
            <div className="max-w-7xl mx-auto">
                <h1 className="text-3xl font-bold mb-6 text-rayonblue">Gestion des Commandes</h1>

                {/* Onglets pour chaque statut */}
                <div className="flex gap-2 mb-6 flex-wrap">
                    <button
                        onClick={() => setActiveTab('paid')}
                        className={`px-6 py-3 rounded-lg font-semibold transition ${activeTab === 'paid'
                            ? 'bg-rayonblue text-white'
                            : 'bg-white text-rayonblue border-2 border-rayonblue hover:bg-blue-50'
                            }`}
                    >
                        {IS_TOURNEE ? "📝 Enregistrées" : "💳 Payées"} ({paidOrders.length})
                    </button>
                    <button
                        onClick={() => setActiveTab('validated')}
                        className={`px-6 py-3 rounded-lg font-semibold transition ${activeTab === 'validated'
                            ? 'bg-yellow-500 text-white'
                            : 'bg-white text-yellow-600 border-2 border-yellow-500 hover:bg-yellow-50'
                            }`}
                    >
                        {IS_TOURNEE ? "📦 En préparation" : "📦 En préparation DPD"} ({validatedOrders.length})
                    </button>
                    <button
                        onClick={() => setActiveTab('shipped')}
                        className={`px-6 py-3 rounded-lg font-semibold transition ${activeTab === 'shipped'
                            ? 'bg-purple-500 text-white'
                            : 'bg-white text-purple-600 border-2 border-purple-500 hover:bg-purple-50'
                            }`}
                    >
                        {IS_TOURNEE ? "🚚 Dans le camion" : "🚚 Expédiées"} ({shippedOrders.length})
                    </button>
                    <button
                        onClick={() => setActiveTab('delivered')}
                        className={`px-6 py-3 rounded-lg font-semibold transition ${activeTab === 'delivered'
                            ? 'bg-green-500 text-white'
                            : 'bg-white text-green-600 border-2 border-green-500 hover:bg-green-50'
                            }`}
                    >
                        ✅ Livrées ({deliveredOrders.length})
                    </button>
                    {!IS_TOURNEE && <button
                        onClick={() => exportRecapXLSX(displayOrders)}
                        disabled={isExporting || displayOrders.length === 0}
                        className="ml-auto px-6 py-3 rounded-lg font-semibold transition bg-rayonorange text-white hover:opacity-90 disabled:opacity-50"
                        title="Exporter le récapitulatif des colis de cet onglet (fichier des livraisons DPD)"
                    >
                        {isExporting ? "⏳ Export..." : "📄 Exporter le récap colis (Excel)"}
                    </button>}
                </div>

                {/* Liste des commandes */}
                <div className="space-y-4 mb-6">
                    {displayOrders.length === 0 ? (
                        <div className="text-center py-12 text-gray-500 bg-white rounded-lg">
                            <p className="text-lg">
                                Aucune commande avec le statut "{statusConfig[activeTab]?.label}"
                            </p>
                        </div>
                    ) : (
                        displayOrders.map((order) => (
                            <div key={order.id} className="bg-white rounded-lg shadow-md overflow-hidden hover:shadow-lg transition">
                                {/* En-tête de la commande */}
                                <div className="p-4 bg-gradient-to-r from-blue-50 to-white border-b border-rayonblue">
                                    <div className="flex items-center justify-between">
                                        <div className="flex-1">
                                            <div className="flex items-center gap-3 mb-2">
                                                <div className="w-10 h-10 bg-rayonorange rounded-full flex items-center justify-center text-white font-semibold">
                                                    {order.User ? `${order.User.firstName.charAt(0)}${order.User.lastName.charAt(0)}` : '?'}
                                                </div>
                                                <div>
                                                    <h3 className="text-lg font-semibold text-gray-800">
                                                        {order.User
                                                            ? `${order.User.firstName} ${order.User.lastName.toUpperCase()}`
                                                            : 'Client inconnu'}
                                                    </h3>
                                                    {order.User && (
                                                        <p className="text-xs text-gray-500">
                                                            {order.User.email}
                                                            {order.User.phone && <> · 📞 {order.User.phone}</>}
                                                        </p>
                                                    )}
                                                    {order.Tournee && (
                                                        <p className="text-sm font-semibold text-gray-700">
                                                            🚚 {formatTourneeDate(order.Tournee.date)} — {order.Commune?.name}
                                                            {order.Tournee.status === "annulee" && <span className="ml-2 text-red-700">⚠️ tournée annulée</span>}
                                                        </p>
                                                    )}
                                                    {order.isUrgent && (
                                                        <p className="mt-1 inline-block bg-rayonorange text-white text-xs font-bold px-2 py-0.5 rounded-full">
                                                            🆘 Colis urgent — livré à {order.urgentBeneficiaryName || 'bénéficiaire inconnu'}
                                                        </p>
                                                    )}
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-4 text-xs text-gray-500">
                                                <span>{new Date(order.created_at).toLocaleDateString('fr-FR')} à {new Date(order.created_at).toLocaleTimeString('fr-FR')}</span>
                                                <span className="font-semibold text-rayonorange text-lg">
                                                    {(order.price || 0).toFixed(2)} €
                                                </span>
                                                <span className="font-semibold text-gray-700">
                                                    ⚖️ {formatKg(orderWeightKg(order))}
                                                </span>
                                            </div>
                                        </div>

                                        {/* Statut de la commande */}
                                        <div className={`px-3 py-1 rounded-full text-xs font-semibold ${statusConfig[order.status]?.bgColor} ${statusConfig[order.status]?.color} ml-4`}>
                                            {statusConfig[order.status]?.label || order.status}
                                        </div>

                                        {/* Boutons d'action */}
                                        <div className="flex items-center gap-2 ml-4">
                                            <button
                                                onClick={() => setExpandedOrder(expandedOrder === order.id ? null : order.id)}
                                                className="px-3 py-2 bg-gray-100 hover:bg-gray-200 rounded-lg transition text-sm font-medium text-rayonblue"
                                                title="Voir détails"
                                            >
                                                {expandedOrder === order.id ? "▲ Masquer" : "▼ Détails"}
                                            </button>

                                            {/* Boutons de transition de statut */}
                                            {order.status === 'paid' && (
                                                <button
                                                    onClick={() => (IS_TOURNEE ? prepareTournee : prepareDPD)(order.id)}
                                                    disabled={isGeneratingLabel}
                                                    className="px-3 py-2 bg-yellow-500 hover:bg-yellow-600 text-white rounded-lg transition text-sm font-medium disabled:opacity-50"
                                                    title={statusConfig.validated.label}
                                                >
                                                    {isGeneratingLabel ? "⏳ Génération..." : IS_TOURNEE ? "Préparer" : "Préparer DPD"}
                                                </button>
                                            )}
                                            {order.status === 'validated' && (
                                                <button
                                                    onClick={() => markAsShipped(order.id)}
                                                    className="px-3 py-2 bg-purple-500 hover:bg-purple-600 text-white rounded-lg transition text-sm font-medium"
                                                    title={`Marquer comme « ${statusConfig.shipped.label} »`}
                                                >
                                                    {IS_TOURNEE ? "Charger" : "Expédier"}
                                                </button>
                                            )}
                                            {order.status === 'shipped' && (
                                                <button
                                                    onClick={() => confirmDelivery(order.id)}
                                                    className="px-3 py-2 bg-green-500 hover:bg-green-600 text-white rounded-lg transition text-sm font-medium"
                                                    title="Confirmer la livraison"
                                                >
                                                    Livrer
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                {/* Détails de la commande */}
                                {expandedOrder === order.id && (
                                    <div className="p-4 bg-gray-50 border-t">
                                        <div className="bg-white p-4 rounded-lg border border-gray-200">
                                            <label className="text-xs font-medium text-rayonblue block mb-3">
                                                Contenu de la commande
                                            </label>
                                            {renderContent(order.content)}

                                            {/* Poids total */}
                                            <div className="mt-4 pt-4 border-t border-gray-200 flex justify-between items-center">
                                                <span className="text-lg font-semibold text-gray-800">Poids total (emballage compris)</span>
                                                <span className="text-xl font-bold text-gray-800">
                                                    {formatKg(orderWeightKg(order))}
                                                </span>
                                            </div>

                                            {/* Participation solidaire : absente si le prix n'en comprend pas */}
                                            {participationOf(order) > 0 && (
                                                <div className="mt-4 pt-4 border-t border-gray-200 flex justify-between items-center">
                                                    <span className="text-gray-800">Participation solidaire</span>
                                                    <span className="text-rayonorange font-semibold">
                                                        {participationOf(order).toFixed(2)} €
                                                    </span>
                                                </div>
                                            )}

                                            {/* Total */}
                                            <div className="mt-4 pt-4 border-t border-gray-200 flex justify-between items-center">
                                                <span className="text-lg font-semibold text-gray-800">Total</span>
                                                <span className="text-2xl font-bold text-rayonorange">
                                                    {(order.price || 0).toFixed(2)} €
                                                </span>
                                            </div>
                                        </div>

                                        {/* Informations complémentaires */}
                                        <div className="mt-4 bg-white p-4 rounded-lg border border-gray-200">
                                            <label className="text-xs font-medium text-rayonblue block mb-2">
                                                Informations de la commande
                                            </label>
                                            <div className="grid grid-cols-2 gap-3 text-sm">
                                                <div>
                                                    <p className="text-gray-500 text-xs">ID de la commande</p>
                                                    <p className="text-gray-800 font-medium">{order.id}</p>
                                                </div>
                                                <div>
                                                    <p className="text-gray-500 text-xs">Statut</p>
                                                    <p className={`font-medium ${statusConfig[order.status]?.color}`}>
                                                        {statusConfig[order.status]?.label || order.status}
                                                    </p>
                                                </div>
                                                <div>
                                                    <p className="text-gray-500 text-xs">Date de création</p>
                                                    <p className="text-gray-800 font-medium">
                                                        {new Date(order.created_at).toLocaleString('fr-FR')}
                                                    </p>
                                                </div>
                                                {order.User && (
                                                    <div>
                                                        <p className="text-gray-500 text-xs">ID client</p>
                                                        <p className="text-gray-800 font-medium">{order.client_id}</p>
                                                    </div>
                                                )}
                                                <div>
                                                    <p className="text-gray-500 text-xs">Contact destinataire{order.isUrgent ? " (bénéficiaire)" : ""}</p>
                                                    <p className="text-gray-800 font-medium select-all">{recipientContact(order).phone || "—"}</p>
                                                    <p className="text-gray-800 font-medium select-all">{recipientContact(order).email || "—"}</p>
                                                </div>
                                                {order.parcelNumber && (
                                                    <div>
                                                        <p className="text-gray-500 text-xs">N° colis DPD</p>
                                                        <p className="text-gray-800 font-medium font-mono select-all">{order.parcelNumber}</p>
                                                    </div>
                                                )}
                                                {(order.pickupPointName || pickupIdOf(order)) && (
                                                    <div>
                                                        <p className="text-gray-500 text-xs">Point relais {pickupIdOf(order)}</p>
                                                        {order.pickupPointName && (
                                                            <p className="text-gray-800 font-medium">
                                                                {order.pickupPointName}<br />
                                                                {order.pickupPointAddress}, {order.pickupPointZip} {order.pickupPointCity}
                                                            </p>
                                                        )}
                                                    </div>
                                                )}
                                                {order.referenceNumber && (
                                                    <div>
                                                        <p className="text-gray-500 text-xs">Référence</p>
                                                        <p className="text-gray-800 font-medium">{order.referenceNumber}</p>
                                                    </div>
                                                )}
                                                {order.invoiceFileName ? (
                                                    <div>
                                                        <button
                                                            onClick={() => downloadInvoice(order)}
                                                            className="text-rayonblue hover:underline font-medium"
                                                        >
                                                            Télécharger la facture
                                                        </button>
                                                    </div>
                                                ) : !IS_TOURNEE && (
                                                    <div>
                                                        <button
                                                            onClick={() => generateInvoice(order)}
                                                            className="text-rayonblue hover:underline font-medium"
                                                        >
                                                            Générer la facture
                                                        </button>
                                                    </div>
                                                )}
                                                {order.shippingLabelFileName && (
                                                    <div>
                                                        <button
                                                            onClick={() => downloadLabel(order)}
                                                            className="text-rayonblue hover:underline font-medium"
                                                        >
                                                            Télécharger l'étiquette
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        </div>

                                        {/* Boutons de transition en bas */}
                                        <div className="mt-4 flex gap-2">
                                            {order.status === 'paid' && (
                                                <button
                                                    onClick={() => (IS_TOURNEE ? prepareTournee : prepareDPD)(order.id)}
                                                    disabled={isGeneratingLabel}
                                                    className="flex-1 px-6 py-3 bg-yellow-500 hover:bg-yellow-600 text-white rounded-lg font-semibold transition disabled:opacity-50"
                                                >
                                                    {isGeneratingLabel ? "⏳ Génération en cours..." : `✅ ${statusConfig.validated.label}`}
                                                </button>
                                            )}
                                            {order.status === 'validated' && (
                                                <button
                                                    onClick={() => markAsShipped(order.id)}
                                                    className="flex-1 px-6 py-3 bg-purple-500 hover:bg-purple-600 text-white rounded-lg font-semibold transition"
                                                >
                                                    {IS_TOURNEE ? "🚚 Marquer comme chargée dans le camion" : "🚚 Marquer comme expédiée"}
                                                </button>
                                            )}
                                            {order.status === 'shipped' && (
                                                <button
                                                    onClick={() => confirmDelivery(order.id)}
                                                    className="flex-1 px-6 py-3 bg-green-500 hover:bg-green-600 text-white rounded-lg font-semibold transition"
                                                >
                                                    ✅ Confirmer la livraison
                                                </button>
                                            )}
                                            {!IS_TOURNEE && order.status === 'shipped' && (
                                                <button
                                                    onClick={() => revertToPaid(order)}
                                                    className="px-6 py-3 bg-white border border-red-300 text-red-600 hover:bg-red-50 rounded-lg font-semibold transition"
                                                    title="Colis endommagé, perdu ou étiquette erronée : repasser en Payée pour régénérer l'étiquette DPD"
                                                >
                                                    ↩ Nouvelle étiquette
                                                </button>
                                            )}
                                        </div>

                                        {/* Expéditions annulées (retours arrière) */}
                                        {Array.isArray(order.shippingHistory) && order.shippingHistory.length > 0 && (
                                            <div className="mt-4 bg-red-50 p-4 rounded-lg border border-red-200">
                                                <label className="text-xs font-medium text-red-700 block mb-2">
                                                    Expéditions annulées ({order.shippingHistory.length})
                                                </label>
                                                <ul className="space-y-1 text-sm text-gray-800">
                                                    {order.shippingHistory.map((h, i) => (
                                                        <li key={i}>
                                                            {new Date(h.date).toLocaleString('fr-FR')} — {h.reason}
                                                            {h.parcelNumber && <> — colis <span className="font-mono select-all">{h.parcelNumber}</span></>}
                                                            {h.referenceNumber && <> ({h.referenceNumber})</>}
                                                            {h.fromStatus && <> — était « {statusConfig[h.fromStatus]?.label || h.fromStatus} »</>}
                                                        </li>
                                                    ))}
                                                </ul>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        ))
                    )}
                </div>
            </div>
        </div>
    );
}

export default OrderTable;
