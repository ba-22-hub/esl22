// Dates des tournées (lerayon56). Une tournée est une date seule « AAAA-MM-JJ » ;
// on la manipule en UTC pour ne jamais glisser d'un jour selon le fuseau.

const PARIS = 'Europe/Paris';

/** Date du jour à Paris, « AAAA-MM-JJ ». */
export const todayParis = (now = new Date()) =>
    new Intl.DateTimeFormat('en-CA', { timeZone: PARIS }).format(now);

const addDays = (isoDate, days) => {
    const d = new Date(`${isoDate}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
};

export const isMonday = (isoDate) => new Date(`${isoDate}T00:00:00Z`).getUTCDay() === 1;

export const WEEKDAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];

/**
 * Premier lundi libre dont le jour limite n'est pas encore arrivé.
 * deadlineDay : 1 = lundi … 7 = dimanche (4 = jeudi, soit 4 jours avant le lundi).
 */
export function nextFreeMonday(takenDates = [], today = todayParis(), deadlineDay = 4) {
    let d = addDays(today, 9 - deadlineDay);
    while (!isMonday(d) || takenDates.includes(d)) d = addDays(d, 1);
    return d;
}

/** « lundi 11 janvier 2027 » */
export const formatTourneeDate = (isoDate) =>
    new Intl.DateTimeFormat('fr-FR', { dateStyle: 'full', timeZone: 'UTC' })
        .format(new Date(`${isoDate}T00:00:00Z`));

/** « jeudi 7 janvier à 12:00 » (heure de Paris) */
export const formatDeadline = (timestamp) =>
    new Intl.DateTimeFormat('fr-FR', {
        weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: PARIS,
    }).format(new Date(timestamp));

/** Peut-on encore commander pour cette tournée ? */
export const isOrderable = (tournee, now = new Date()) =>
    tournee.status === 'ouverte' && new Date(tournee.orderDeadline) > now;

/**
 * Le bénéficiaire peut-il encore modifier ou annuler cette commande ? Même
 * règle que release_tournee_order en base, qui a le dernier mot.
 */
export const isOrderEditable = (order) =>
    order.status === 'paid' && !!order.Tournee &&
    (order.Tournee.status === 'annulee' || isOrderable(order.Tournee));

// Statuts d'une commande de tournée. Les codes en base sont ceux d'esl22
// (« paid », « validated »…) ; seuls les libellés changent, le paiement
// se faisant à la livraison.
export const TOURNEE_STATUS = {
    paid: { label: 'Enregistrée', text: 'Votre commande est enregistrée' },
    validated: { label: 'En préparation', text: 'Votre commande est en préparation' },
    shipped: { label: 'Dans le camion', text: 'Votre commande est dans le camion' },
    delivered: { label: 'Livrée', text: 'Votre commande a été livrée' },
};

/** Remplace les libellés d'une table de statuts, en gardant ses couleurs. */
export const withTourneeStatus = (config) =>
    Object.fromEntries(Object.entries(config).map(([code, value]) =>
        [code, { ...value, ...TOURNEE_STATUS[code], subText: 'Paiement à la livraison' }]));
