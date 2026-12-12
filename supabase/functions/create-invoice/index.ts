// supabase/functions/create-invoice/index.ts
// =============================================================================
// HISTORIQUE DES MODIFICATIONS
// =============================================================================
// 2026-12-04    Louvel       #114 : poids par ligne et poids total du colis
// 2026-12-12    Louvel       #120 : lignes regroupées par catégorie (rayon),
//                            intertitre avec nombre d'articles et poids
// =============================================================================
import { serve } from "https://deno.land/std/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { jsPDF } from "https://esm.sh/jspdf@2.5.1";
import autoTable from "https://esm.sh/jspdf-autotable@3.8.1";

const BREVO_API_KEY = Deno.env.get("BREVO_API_KEY");
const ADMIN_EMAIL = Deno.env.get("ADMIN_ALERT_EMAIL");
const ADMIN_ALERT_TEMPLATE_ID = Number(Deno.env.get("ADMIN_ALERT_TEMPLATE_ID"));

async function notifyAdminFailure(cartId, reason) {
  try {
    const timestamp = new Date().toLocaleString("fr-FR", {
      timeZone: "Europe/Paris",
      dateStyle: "short",
      timeStyle: "medium"
    });
    await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": BREVO_API_KEY,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        to: [{ email: ADMIN_EMAIL }],
        templateId: ADMIN_ALERT_TEMPLATE_ID,
        params: {
          CART_ID: cartId.slice(0, 8),
          FULL_CART_ID: cartId,
          REASON: reason,
          TIMESTAMP: timestamp
        }
      })
    });
  } catch (e) {
    console.error("Échec de l'envoi de l'alerte admin :", e.message);
  }
}

serve(async (req) => {
  // --- CORS dynamique (fonctionne sur test.esl22.fr et esl22.fr) ---
  const origin = req.headers.get("origin") || "*";
  const corsHeaders = {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };

  // 1. Répondre au preflight AVANT toute autre logique
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  let cartId = "unknown";
  try {
    const body = await req.json();
    cartId = body.cartId;
    const { client, items, shippingCost, totalPrice } = body;

    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL"),
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")
    );

    // Date d'émission : celle de la commande, et non celle de la génération du
    // document. Une facture regénérée ultérieurement (bouton admin) doit porter
    // la même date que l'originale.
    const { data: cartRow, error: cartReadError } = await supabaseAdmin
      .from("cart")
      .select("created_at, content, shippingWeightKg")
      .eq("id", cartId)
      .single();

    if (cartReadError || !cartRow) {
      const reason = `Commande introuvable : ${cartReadError?.message ?? "aucune ligne"}`;
      await notifyAdminFailure(cartId, reason);
      return new Response(JSON.stringify({ error: reason }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      });
    }

    const issueDate = new Date(cartRow.created_at).toLocaleDateString("fr-FR", {
      timeZone: "Europe/Paris",
      day: "2-digit",
      month: "2-digit",
      year: "numeric"
    });

    // ── Poids (demande des préparateurs) ─────────────────────────────────
    // Même règle que OrderTable.jsx : poids figé à l'expédition DPD s'il
    // existe, sinon produits (weight en g × quantité) + emballage
    // (constants.packagingWeight, en g).
    const parseContent = (c) => {
      try { return Array.isArray(c) ? c : JSON.parse(c || "[]"); } catch { return []; }
    };
    const dbContent = parseContent(cartRow.content);
    // Poids unitaire en g : celui transmis par l'appelant, sinon celui du panier en base
    const unitWeightG = (item) => {
      const fromItem = parseFloat(item.weight);
      if (!isNaN(fromItem)) return fromItem;
      const match = dbContent.find((p) => p.id === item.id || p.name === item.name);
      return parseFloat(match?.weight) || 0;
    };
    const productsG = items.reduce(
      (acc, item) => acc + unitWeightG(item) * (parseFloat(item.quantity) || 0), 0);

    let totalWeightKg;
    if (cartRow.shippingWeightKg != null) {
      totalWeightKg = parseFloat(cartRow.shippingWeightKg);
    } else {
      const { data: packagingData } = await supabaseAdmin
        .from("constants")
        .select("value")
        .eq("name", "packagingWeight")
        .maybeSingle();
      const packagingG = parseFloat(packagingData?.value ?? 0) || 0;
      totalWeightKg = (productsG + packagingG) / 1000;
    }
    const formatKg = (kg) =>
      `${kg.toLocaleString("fr-FR", { minimumFractionDigits: 3, maximumFractionDigits: 3, useGrouping: false })} kg`;
    // ─────────────────────────────────────────────────────────────────────

    const doc = new jsPDF();
    doc.setFontSize(16);
    doc.text("Facture BA22 - ESL22", 14, 20);
    doc.setFontSize(11);
    doc.text(`Commande n° ${cartId.slice(0, 8)}`, 14, 30);
    doc.text(`Date : ${issueDate}`, 14, 36);
    doc.text(`${client.firstName} ${client.lastName}`, 14, 46);
    doc.text(`${client.address}, ${client.postalCode} ${client.city}`, 14, 52);
    // ── Regroupement par catégorie (ticket #120) ─────────────────────────
    // Les préparateurs remplissent le colis rayon par rayon : les lignes sont
    // regroupées par catégorie, dans l'ordre de l'enum "categories" (légumes,
    // fruits, féculents, conserves, hygiène, autre), avec pour chaque rayon
    // un intertitre donnant le nombre d'articles et le poids. La catégorie
    // n'est pas figée dans cart.content : elle est lue dans products. Un
    // produit supprimé depuis la commande tombe dans « autre ».
    const DEFAULT_CATEGORY_ORDER = ["légumes", "fruits", "féculents", "conserves", "hygiène", "autre"];
    let categoryOrder = DEFAULT_CATEGORY_ORDER;
    const { data: enumData, error: enumError } = await supabaseAdmin.rpc("get_categories_enum");
    if (!enumError && Array.isArray(enumData) && enumData.length > 0) {
      categoryOrder = enumData;
    }

    const itemIds = items.map((item) => item.id).filter(Boolean);
    const categoryById = {};
    const categoryByName = {};
    if (itemIds.length > 0) {
      const { data: productRows } = await supabaseAdmin
        .from("products")
        .select("id, name, category")
        .in("id", itemIds);
      (productRows || []).forEach((p) => {
        categoryById[p.id] = p.category;
        categoryByName[p.name] = p.category;
      });
    }
    const categoryOf = (item) =>
      categoryById[item.id] || categoryByName[item.name] || "autre";

    const groups = new Map();
    items.forEach((item) => {
      const category = categoryOf(item);
      if (!groups.has(category)) groups.set(category, []);
      groups.get(category).push(item);
    });
    const rank = (category) => {
      const i = categoryOrder.indexOf(category);
      return i === -1 ? categoryOrder.length : i;
    };
    const sortedCategories = [...groups.keys()].sort(
      (a, b) => rank(a) - rank(b) || a.localeCompare(b, "fr"));

    const tableBody = [];
    sortedCategories.forEach((category) => {
      const groupItems = groups.get(category)
        .slice()
        .sort((a, b) => String(a.name).localeCompare(String(b.name), "fr"));
      const groupCount = groupItems.reduce(
        (acc, item) => acc + (parseFloat(item.quantity) || 0), 0);
      const groupKg = groupItems.reduce(
        (acc, item) => acc + unitWeightG(item) * (parseFloat(item.quantity) || 0), 0) / 1000;
      const label = category.charAt(0).toUpperCase() + category.slice(1);
      tableBody.push([{
        content: `${label} — ${groupCount} article${groupCount > 1 ? "s" : ""} — ${formatKg(groupKg)}`,
        colSpan: 5,
        styles: { fontStyle: "bold", fillColor: [230, 236, 248], textColor: [27, 98, 212] }
      }]);
      groupItems.forEach((item) => {
        tableBody.push([
          item.name,
          item.quantity,
          formatKg((unitWeightG(item) * (parseFloat(item.quantity) || 0)) / 1000),
          `${item.salePrice.toFixed(2)} €`,
          `${(item.salePrice * item.quantity).toFixed(2)} €`
        ]);
      });
    });
    // ─────────────────────────────────────────────────────────────────────

    autoTable(doc, {
      startY: 61,
      head: [["Produit", "Qté", "Poids", "Prix unitaire", "Total"]],
      body: tableBody
    });

    const finalY = doc.lastAutoTable.finalY || 66;
    doc.text(`Frais de livraison : ${shippingCost.toFixed(2)} €`, 14, finalY + 10);
    doc.text(`Total : ${totalPrice.toFixed(2)} €`, 14, finalY + 18);
    doc.text(`Poids total du colis (emballage compris) : ${formatKg(totalWeightKg)}`, 14, finalY + 28);

    const pdfBytes = doc.output("arraybuffer");
    const fileName = `${client.id}/facture-${cartId}.pdf`;

    const { error: uploadError } = await supabaseAdmin.storage
      .from("invoices")
      .upload(fileName, pdfBytes, {
        contentType: "application/pdf",
        upsert: true
      });

    if (uploadError) {
      await notifyAdminFailure(cartId, `Upload échoué : ${uploadError.message}`);
      return new Response(JSON.stringify({ error: uploadError.message }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      });
    }

    const { error: updateError } = await supabaseAdmin
      .from("cart")
      .update({ invoiceFileName: fileName })
      .eq("id", cartId);

    if (updateError) {
      await notifyAdminFailure(cartId, `Mise à jour cart échouée : ${updateError.message}`);
      return new Response(JSON.stringify({ error: updateError.message }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      });
    }

    return new Response(JSON.stringify({ fileName }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" }
    });
  } catch (e) {
    console.error(`[create-invoice] Exception pour cartId=${cartId} :`, e.message, e.stack);
    await notifyAdminFailure(cartId, `Exception : ${e.message}`);
    return new Response(JSON.stringify({ error: e.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" }
    });
  }
});
