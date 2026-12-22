// Mode de livraison du site, réglé par la variable VITE_DELIVERY_MODE :
//   dpd      colis en point relais, paiement en ligne (esl22) — valeur par défaut
//   tournee  camion en tournée, paiement à la livraison (lerayon56)
//
// La variable est facultative : un site qui ne la définit pas reste en « dpd ».

const MODES = ['dpd', 'tournee'];

const readMode = () => {
    // 1. Variables injectées au runtime par Docker, 2. variables Vite (local)
    const runtime = typeof window !== 'undefined' ? window.RUNTIME_CONFIG?.VITE_DELIVERY_MODE : undefined;
    const value = runtime || import.meta.env.VITE_DELIVERY_MODE || 'dpd';

    if (!MODES.includes(value)) {
        console.warn(`VITE_DELIVERY_MODE inconnu : « ${value} ». Mode dpd utilisé.`);
        return 'dpd';
    }
    return value;
};

export const DELIVERY_MODE = readMode();
export const IS_TOURNEE = DELIVERY_MODE === 'tournee';
