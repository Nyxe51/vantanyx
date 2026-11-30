// Règles à chiffre exact (pompes, gainage) : jauge avec entry:'exact'. Le vrai chiffre du jour est dans day.v[id] ;
// la règle compte au prorata (chiffre / objectif) et plafonne à 100 %.
export const MAX_COUNT = 100000;

// Valeur d'un jour pour une jauge chiffrée (pompes). Avant la conversion (gaugeFrom), la règle était « à cocher » :
// on lit alors le chiffre noté (n) s'il existe, sinon « objectif atteint » si elle était cochée.
export function gaugeValue(rule, key, day) {
  const v = day.v && day.v[rule.id];
  if (!rule.gaugeFrom || key >= rule.gaugeFrom) return typeof v === 'number' ? v : 0;
  const n = day.n && day.n[rule.id];
  if (typeof n === 'number') return n;
  return v === 1 ? rule.goal : 0;
}

// Record de chaque règle à chiffre exact (pompes, gainage) : meilleur chiffre sur une journée.
export function countRecords(days, rules) {
  const out = {};
  for (const r of rules) {
    if (r.type !== 'gauge' || r.entry !== 'exact') continue;
    let best = 0;
    for (const [key, d] of Object.entries(days)) best = Math.max(best, gaugeValue(r, key, d));
    if (best > 0) out[r.id] = best;
  }
  return out;
}

// 65 s → « 1 min 05 » ; 32 rép. → « 32 rép. ».
export function fmtCount(n, unit) {
  if (unit === 's') return n >= 60 ? `${Math.floor(n / 60)} min ${String(n % 60).padStart(2, '0')}` : `${n} s`;
  return `${n} ${unit}`;
}

// « 12 / 20 rép. » ou « 45 s / 1 min 00 ».
export const fmtProgress = (n, goal, unit) => (unit === 's' ? `${fmtCount(n, 's')} / ${fmtCount(goal, 's')}` : `${n} / ${goal} ${unit}`);
