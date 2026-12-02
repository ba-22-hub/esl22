// =============================================================================
// HISTORIQUE DES MODIFICATIONS
// =============================================================================
//
// Date          Auteur        Description
// ----------    ----------    -------------------------------------------------
// 2026-06-09    Louvel       Création create-dpd-label-relay from creat-dpd-label
// 2026-06-09    Louvel       Adaptation pour prendre en compte le nouveau payload
// 2026-11-02    Louvel       Erreurs métier DPD (SOAP Fault) traduites en 422 lisible
// 2026-12-01    Louvel       Réponse JSON { pdf (base64), parcelNumber } : le n° de
//                            colis, transmis par le proxy dans l'en-tête
//                            X-Parcel-Number, est relayé pour le récap DPD
//
// =============================================================================
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { encode as base64Encode } from "https://deno.land/std@0.168.0/encoding/base64.ts";
const cleanObject = (obj)=>{
  if (!obj || typeof obj !== "object") return {};
  const cleaned = {};
  for (const [key, value] of Object.entries(obj)){
    if (value !== undefined && value !== null) {
      cleaned[key] = value;
    }
  }
  return cleaned;
};
// Messages lisibles pour les erreurs métier renvoyées par DPD (balise <ErrorId>).
// Les erreurs non listées sont renvoyées avec le texte brut de DPD.
const DPD_ERROR_MESSAGES = {
  UnknownZipCodeCity: "Code postal ou commune invalide pour ce destinataire. Corrigez sa fiche puis réessayez."
};
// Extrait l'erreur métier d'une réponse SOAP Fault de DPD, ou null si ce n'en est pas une.
const parseDpdFault = (text)=>{
  const errorId = text.match(/<ErrorId>([^<]+)<\/ErrorId>/)?.[1]?.trim();
  const fault = text.match(/<faultstring>([^<]+)<\/faultstring>/)?.[1]?.trim();
  if (!errorId && !fault) return null;
  return {
    errorId: errorId ?? null,
    message: (errorId && DPD_ERROR_MESSAGES[errorId]) || `Refus DPD : ${fault ?? errorId}`
  };
};
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, apikey, x-client-info"
};
serve(async (req)=>{
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: corsHeaders
    });
  }
  if (req.method !== "POST") {
    return new Response(JSON.stringify({
      error: "Method not allowed"
    }), {
      status: 405,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json"
      }
    });
  }
  try {
    // 1. Récupération du body
    let body;
    try {
      body = await req.json();
    } catch (jsonError) {
      return new Response(JSON.stringify({
        error: "Invalid JSON input"
      }), {
        status: 400,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json"
        }
      });
    }
    // 2. Nettoyage des objets
    const destinataire = cleanObject(body.destinataire);
    const expediteur = cleanObject(body.expediteur);
    const relais = cleanObject(body.relais);
    // 3. Validation des champs obligatoires
    if (!body.poids || !body.shippingdate || !body.referencenumber || !destinataire || Object.keys(destinataire).length === 0 || !expediteur || Object.keys(expediteur).length === 0) {
      return new Response(JSON.stringify({
        error: "Missing required fields: poids, shippingdate, referencenumber, destinataire, or expediteur"
      }), {
        status: 400,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json"
        }
      });
    }
    // Vérification spécifique pour le mode "relais"
    if (body.mode === "relais" && !relais?.shopid) {
      return new Response(JSON.stringify({
        error: "Missing required field: relais.shopid for mode 'relais'"
      }), {
        status: 400,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json"
        }
      });
    }
    // 4. Construction du payload vers le proxy
    const payload = {
      mode: body.mode ?? "classic",
      poids: body.poids,
      shippingdate: body.shippingdate,
      referencenumber: body.referencenumber,
      destinataire,
      expediteur
    };
    // Ajout conditionnel de relais si mode === "relais"
    if (body.mode === "relais") {
      payload.relais = {
        shopid: relais.shopid,
        ...relais.sms && {
          sms: relais.sms
        },
        ...relais.email && {
          email: relais.email
        }
      };
    }
    // 5. URL du proxy via ngrok
    const proxyUrl = Deno.env.get("PROXY_URL") || "http://82.65.27.184:3000/generate-label";
    //const proxyUrl = "https://otter-divided-enviably.ngrok-free.dev/generate-label";
    // 6. Envoi de la requête au proxy
    console.log("📤 Envoi au proxy :", proxyUrl);
    console.log("📦 Payload :", JSON.stringify(payload));
    const response = await fetch(proxyUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "ngrok-skip-browser-warning": "true"
      },
      body: JSON.stringify(payload)
    });
    // 7. Gestion de la réponse
    if (!response.ok) {
      const errorText = await response.text();
      console.error("Erreur du proxy:", errorText);
      // Refus métier de DPD (adresse, poids…) : la requête est en cause, pas le service.
      // 422 + message lisible, pour que l'interface puisse l'afficher tel quel.
      const dpdFault = parseDpdFault(errorText);
      if (dpdFault) {
        return new Response(JSON.stringify({
          error: dpdFault.message,
          dpdErrorId: dpdFault.errorId
        }), {
          status: 422,
          headers: {
            ...corsHeaders,
            "Content-Type": "application/json"
          }
        });
      }
      return new Response(JSON.stringify({
        error: `Erreur du proxy: ${response.status} - ${errorText.substring(0, 200)}`
      }), {
        status: 500,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json"
        }
      });
    }
    // 8. Récupération du PDF et du n° de colis
    // Le PDF est renvoyé en base64 dans un JSON, accompagné du n° de colis DPD
    // (en-tête X-Parcel-Number du proxy ; null tant que le proxy ne le fournit
    // pas). OrderTable.jsx accepte déjà ce format { pdf: "<base64>" }.
    const contentType = response.headers.get("content-type");
    if (contentType?.includes("application/pdf")) {
      const pdfBuffer = await response.arrayBuffer();
      const parcelNumber = response.headers.get("x-parcel-number")?.trim() || null;
      if (!parcelNumber) {
        console.warn("⚠️ Le proxy n'a pas transmis de n° de colis (X-Parcel-Number)");
      }
      return new Response(JSON.stringify({
        pdf: base64Encode(new Uint8Array(pdfBuffer)),
        parcelNumber
      }), {
        status: 200,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json"
        }
      });
    } else {
      const text = await response.text();
      return new Response(JSON.stringify({
        success: false,
        error: `Réponse inattendue du proxy (type: ${contentType}): ${text.substring(0, 200)}`
      }), {
        status: 500,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json"
        }
      });
    }
  } catch (error) {
    console.error("Erreur dans dpd-create-label-relay:", error);
    return new Response(JSON.stringify({
      error: error.message || "Internal server error"
    }), {
      status: 500,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json"
      }
    });
  }
});
