// Fiche routine d'une règle « matin et soir » (skincare) : deux listes d'étapes, une par passage.
// Stockée dans la règle : rule.routine = { '0': [{ id, t }, …], '1': [{ id, t }, …] } (0 = matin, 1 = soir).
// (Un objet et non des listes de listes : Firestore refuse les tableaux dans les tableaux.)
// Chaque jour garde ce qui est coché : day.r = { <idRègle>: { '0': [idsCochés], '1': [idsCochés] } }. Fonctions pures.
export const MAX_STEPS = 20;
export const STEP_MAX = 80;

const KEYS = ['0', '1'];
const toMap = (lists) => ({ 0: lists[0], 1: lists[1] });

// Ancienne forme (listes de listes de textes) → forme actuelle, avec un identifiant par étape.
export function normalizeRoutine(rule) {
  if (!rule || !Array.isArray(rule.routine)) return rule;
  const lists = [0, 1].map((j) =>
    (Array.isArray(rule.routine[j]) ? rule.routine[j] : [])
      .map((x) => (typeof x === 'string' ? x : x && x.t))
      .filter((t) => typeof t === 'string' && t.trim())
      .map((t, i) => ({ id: `l${j}_${i}`, t: t.trim().slice(0, STEP_MAX) })),
  );
  return { ...rule, routine: toMap(lists) };
}

export function getRoutine(rule) {
  const r = rule && rule.routine;
  if (!r || Array.isArray(r)) return [[], []];
  return KEYS.map((k) => (Array.isArray(r[k]) ? r[k] : []));
}

export function newStepId(steps, now = Date.now(), rnd = Math.random) {
  const base = 's' + now.toString(36) + Math.floor(rnd() * 1296).toString(36).padStart(2, '0');
  let id = base;
  let k = 1;
  while (steps.some((s) => s.id === id)) id = base + k++;
  return id;
}

const clean = (t) => String(t || '').trim().replace(/\s+/g, ' ').slice(0, STEP_MAX);

function update(rule, j, fn) {
  if (!rule || rule.type !== 'pair') return { error: 'Cette règle n’a pas de fiche.' };
  if (j !== 0 && j !== 1) return { error: 'Étape introuvable.' };
  const lists = getRoutine(normalizeRoutine(rule)).map((l) => l.map((s) => ({ ...s })));
  const res = fn(lists[j]);
  if (res && res.error) return res;
  return { rule: { ...rule, routine: toMap(lists) } };
}

export const addStep = (rule, j, text, id) =>
  update(rule, j, (l) => {
    const t = clean(text);
    if (!t) return { error: 'Écris une étape.' };
    if (l.length >= MAX_STEPS) return { error: `${MAX_STEPS} étapes maximum.` };
    l.push({ id: id || newStepId(l), t });
  });

export const editStep = (rule, j, i, text) =>
  update(rule, j, (l) => {
    const t = clean(text);
    if (!t) return { error: 'Une étape ne peut pas être vide : retire-la avec ✕.' };
    if (!(i >= 0 && i < l.length)) return { error: 'Étape introuvable.' };
    l[i] = { ...l[i], t };
  });

// dir = -1 (monter) ou 1 (descendre). Au bout de la liste : rien ne bouge. Les identifiants suivent les étapes.
export const moveStep = (rule, j, i, dir) =>
  update(rule, j, (l) => {
    if (!(i >= 0 && i < l.length)) return { error: 'Étape introuvable.' };
    const k = i + dir;
    if (k < 0 || k >= l.length) return;
    [l[i], l[k]] = [l[k], l[i]];
  });

export const removeStep = (rule, j, i) =>
  update(rule, j, (l) => {
    if (!(i >= 0 && i < l.length)) return { error: 'Étape introuvable.' };
    l.splice(i, 1);
  });

// Ids cochés ce jour-là pour un passage.
export const checkedIds = (day, ruleId, j) => (day && day.r && day.r[ruleId] && Array.isArray(day.r[ruleId][j]) ? day.r[ruleId][j] : []);

// Avancement d'un passage : 0 à 1 (1 exactement quand tout est coché). null s'il n'y a aucune étape.
export function stepFraction(steps, ids) {
  if (!steps.length) return null;
  const set = new Set(ids || []);
  const n = steps.filter((s) => set.has(s.id)).length;
  return n === steps.length ? 1 : Math.round((n / steps.length) * 10000) / 10000;
}
