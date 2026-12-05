// Les « clés de jour » sont des dates locales au format AAAA-MM-JJ.
const pad = (n) => String(n).padStart(2, '0');

// Heure à laquelle la journée change : 0 (minuit) ou 4 (4 h du matin, pour ceux qui se couchent tard).
// Réglage de l'utilisateur ; tout le reste de l'appli passe par todayKey(), donc rien d'autre à adapter.
let dayStart = 0;
export const setDayStart = (h) => {
  dayStart = h === 4 ? 4 : 0;
};
export const getDayStart = () => dayStart;

export const todayKey = (d = new Date()) => {
  const s = new Date(d.getTime());
  if (dayStart) s.setHours(s.getHours() - dayStart); // calcul en heure locale : pas de décalage les jours de changement d'heure
  return `${s.getFullYear()}-${pad(s.getMonth() + 1)}-${pad(s.getDate())}`;
};

// Parcourt chaque jour de `a` à `b` inclus (clés AAAA-MM-JJ).
export function* eachDay(a, b) {
  const end = Date.parse(`${b}T00:00:00Z`);
  for (let t = Date.parse(`${a}T00:00:00Z`); t <= end; t += 86400000) {
    yield new Date(t).toISOString().slice(0, 10);
  }
}
