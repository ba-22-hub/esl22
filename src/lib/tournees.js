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

/** Premier lundi libre dont le jeudi limite (4 jours avant) n'est pas encore arrivé. */
export function nextFreeMonday(takenDates = [], today = todayParis()) {
    let d = addDays(today, 5);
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
