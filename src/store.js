// Seul fichier qui détient les données de l'appli.
//  - Mode local (sans compte) : tout est rangé dans le navigateur de l'appareil.
//  - Mode compte (Firebase)   : les données viennent de Firestore ; chaque changement y est renvoyé (voir sync.js).
import defaultRules from './data/default-rules.json';
import { dayPercent, activeRules } from './logic/rules.js';
import { addStep, editStep, moveStep, removeStep, getRoutine, checkedIds, stepFraction, normalizeRoutine } from './logic/routine.js';
import { addRule as addRuleTo, updateRule, setActive, removeRule } from './logic/ruleedit.js';
import { todayKey, setDayStart } from './logic/dates.js';
import * as PJ from './logic/projects.js';
import { isTest } from './env.js';
import { SCHEMA_VERSION } from './schema.js';
import { isHue } from './logic/color.js';

const LOCAL_KEY = 'vantanyx:state:v1';

export const fresh = () => ({
  version: 1,
  profile: { pseudo: 'Nyxe' },
  rules: JSON.parse(JSON.stringify(defaultRules)),
  days: {}, // { 'AAAA-MM-JJ': { v: { <idRègle>: valeur }, pct: 0-100, ex: false } }
  projects: {}, // { <id>: projet } (voir logic/projects.js)
  ui: { bg: null, bgFit: null, colorIndex: 0, customHue: null, colorCustom: false, dayStart: 0 }, // dayStart : 0 (minuit) ou 4 (4 h du matin) ; bgFit : cadrage du fond { x, y, z } (voir logic/bgfit.js)
});

// Données enregistrées avant l'arrivée des comptes (sert aussi à les importer dans un compte).
export function readLegacy() {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (s && s.version === 1) return s;
    }
  } catch (e) {
    console.warn('Lecture locale impossible', e);
  }
  return null;
}

let state = readLegacy() || fresh();
if (!state.projects) state.projects = {};
let backend = null; // null = mode local ; sinon { pushMain, pushDay, pushBg }
const listeners = new Set();

// État temporaire (jamais sauvegardé) : animation « pop » de la dernière règle validée.
export const transient = { pop: '' };

export const getState = () => state;

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const notify = () => {
  setDayStart(state.ui && state.ui.dayStart); // le jour change à minuit ou à 4 h selon le réglage
  listeners.forEach((fn) => fn(state));
};
setDayStart(state.ui && state.ui.dayStart);

function saveLocal() {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(state));
  } catch (e) {
    console.warn('Sauvegarde locale impossible', e);
  }
}

// `what` dit ce qui a changé : { main: true } | { day: 'AAAA-MM-JJ' } | { days: [...] } | { bg: true }
function commit(what = {}) {
  if (!backend) {
    saveLocal();
  } else {
    if (what.main) backend.pushMain(mainPayload());
    if (what.day) backend.pushDay(what.day, state.days[what.day]);
    if (what.bg) backend.pushBg(state.ui.bg);
    if (what.days) what.days.forEach((k) => backend.pushDay(k, state.days[k]));
    if (what.project) backend.pushProject(what.project, state.projects[what.project]);
    if (what.projectGone) backend.deleteProject(what.projectGone);
    if (what.projects) what.projects.forEach((k) => backend.pushProject(k, state.projects[k]));
  }
  notify();
}

// Ce qui est rangé dans le document principal de l'utilisateur (le fond, lourd, est à part).
function mainPayload() {
  return {
    version: 1,
    schemaVersion: SCHEMA_VERSION,
    profile: state.profile,
    rules: state.rules,
    ui: { bgFit: state.ui.bgFit ?? null, colorIndex: state.ui.colorIndex || 0, customHue: isHue(state.ui.customHue) ? state.ui.customHue : null, colorCustom: state.ui.colorCustom === true, dayStart: state.ui.dayStart === 4 ? 4 : 0 },
  };
}

// --- Passage mode local <-> mode compte ---
export function startRemote(be, account) {
  backend = be;
  state = { ...fresh(), account };
  setDayStart(0);
}

export function stopRemote() {
  backend = null;
  state = fresh();
  notify();
}

// --- Données reçues de Firestore (pas renvoyées : on ne les réécrit pas) ---
export function applyMain(data) {
  if (data.profile) state.profile = data.profile;
  if (Array.isArray(data.rules) && data.rules.length) state.rules = data.rules;
  state.ui = { ...state.ui, bgFit: (data.ui && data.ui.bgFit) || null, colorIndex: (data.ui && data.ui.colorIndex) || 0, customHue: data.ui && isHue(data.ui.customHue) ? data.ui.customHue : null, colorCustom: !!(data.ui && data.ui.colorCustom === true), dayStart: data.ui && data.ui.dayStart === 4 ? 4 : 0 };
  notify();
}

// changes : [{ id: 'AAAA-MM-JJ', data: {...} | null }]
export function applyDays(changes) {
  for (const { id, data } of changes) {
    if (data) state.days[id] = data;
    else delete state.days[id];
  }
  notify();
}

// changes : [{ id, data: {...} | null }] (projets reçus de Firestore)
export function applyProjects(changes) {
  for (const { id, data } of changes) {
    if (data) {
      const clean = PJ.sanitizeStored({ id, ...data });
      if (clean) state.projects[id] = clean;
    } else delete state.projects[id];
  }
  notify();
}

export function applyBg(src) {
  state.ui = { ...state.ui, bg: src || null };
  notify();
}

// --- Actions de l'utilisateur ---
function todayDay() {
  const key = todayKey();
  if (!state.days[key]) state.days[key] = { v: {}, pct: 0, ex: false };
  return [key, state.days[key]];
}

// Le % du jour est enregistré à chaque changement : l'historique ne bouge plus si les règles changent plus tard.
// On enregistre aussi la liste des règles actives ce jour-là (act) : les stats par règle en ont besoin.
const refreshPct = (day) => {
  day.pct = dayPercent(state.rules, day.v);
  day.act = activeRules(state.rules).map((r) => r.id);
};

// Après un changement de la liste de règles : le % d'aujourd'hui est recalculé (les jours passés ne bougent jamais).
function rulesChanged() {
  const key = todayKey();
  if (state.days[key]) {
    refreshPct(state.days[key]);
    return { main: true, day: key };
  }
  return { main: true };
}

// Recalcule, pour AUJOURD'HUI, l'avancement de chaque passage d'une règle « matin et soir » d'après les étapes cochées.
// Un passage sans étape garde son fonctionnement d'avant (0 ou 1, appui long).
function recomputeRoutine(day, rule) {
  const lists = getRoutine(rule);
  const prev = Array.isArray(day.v[rule.id]) ? day.v[rule.id] : [0, 0];
  const v = [prev[0], prev[1]];
  day.r = day.r || {};
  const mine = (day.r[rule.id] = day.r[rule.id] || {});
  for (const j of [0, 1]) {
    if (lists[j].length) {
      const ids = checkedIds(day, rule.id, j).filter((id) => lists[j].some((s) => s.id === id));
      mine[j] = ids;
      v[j] = stepFraction(lists[j], ids);
    } else {
      delete mine[j];
      v[j] = v[j] >= 1 ? 1 : 0;
    }
  }
  if (!Object.keys(mine).length) delete day.r[rule.id];
  if (!Object.keys(day.r).length) delete day.r;
  day.v[rule.id] = v;
}

function routineOp(id, fn) {
  const rule = state.rules.find((r) => r.id === id);
  if (!rule) return { error: 'Règle introuvable.' };
  const res = fn(rule);
  if (res.error) return res;
  state.rules = state.rules.map((r) => (r.id === id ? res.rule : r));
  const what = { main: true };
  const key = todayKey();
  if (state.days[key]) {
    recomputeRoutine(state.days[key], res.rule);
    refreshPct(state.days[key]);
    what.day = key;
  }
  commit(what);
  return { ok: true };
}

export const actions = {
  // Règle « à cocher » (j = null) ou case d'une paire (j = 0 matin, 1 soir).
  setCheck(id, j, value) {
    const [key, day] = todayDay();
    if (j === null || j === undefined) {
      day.v[id] = value ? 1 : 0;
    } else {
      const pair = day.v[id] || [0, 0];
      pair[j] = value ? 1 : 0;
      day.v[id] = pair;
    }
    transient.pop = j === null || j === undefined ? id : `${id}.${j}`;
    refreshPct(day);
    commit({ day: key });
  },

  // Jauge (eau) : ajoute ou retire des cl, entre 0 et 1,5 × l'objectif.
  adjustGauge(id, delta) {
    const rule = state.rules.find((r) => r.id === id);
    if (!rule) return;
    const [key, day] = todayDay();
    day.v[id] = Math.max(0, Math.min((day.v[id] || 0) + delta, rule.max ?? rule.goal * 1.5));
    refreshPct(day);
    commit({ day: key });
  },

  // ----- Projets (aucun XP, aucun lien avec les règles) -----
  addProject(fields) {
    const r = PJ.createProject(state.projects, fields, Date.now());
    if (r.error) return r;
    state.projects[r.project.id] = r.project;
    commit({ project: r.project.id });
    return { ok: true, id: r.project.id };
  },

  updateProject(id, patch) {
    const p = state.projects[id];
    if (!p) return { error: 'Projet introuvable.' };
    const r = PJ.patchProject(p, patch, Date.now());
    if (r.error) return r;
    state.projects[id] = r.project;
    commit({ project: id });
    return { ok: true };
  },

  togglePin(id) {
    const p = state.projects[id];
    if (!p) return { error: 'Projet introuvable.' };
    const r = PJ.setPin(state.projects, id, !p.pin);
    if (r.error) return r;
    state.projects[id] = r.project;
    commit({ project: id });
    return { ok: true, pinned: !!r.project.pin };
  },

  completeNext(id) {
    const p = state.projects[id];
    if (!p) return { error: 'Projet introuvable.' };
    state.projects[id] = PJ.completeNext(p, Date.now());
    commit({ project: id });
    return { ok: true };
  },

  archiveProject(id, value) {
    const p = state.projects[id];
    if (!p) return { error: 'Projet introuvable.' };
    state.projects[id] = PJ.setArchived(p, value);
    commit({ project: id });
    return { ok: true };
  },

  // Suppression définitive (la sauvegarde exportée avant reste le seul filet).
  deleteProject(id) {
    if (!state.projects[id]) return { error: 'Projet introuvable.' };
    delete state.projects[id];
    commit({ projectGone: id });
    return { ok: true };
  },

  // Heure de changement de jour : 0 (minuit) ou 4 (4 h du matin). S'applique tout de suite.
  setDayStart(h) {
    state.ui.dayStart = h === 4 ? 4 : 0;
    commit({ main: true });
  },

  setBackground(dataUrl, fit) {
    state.ui.bg = dataUrl;
    state.ui.bgFit = fit || null;
    commit({ main: true, bg: true });
  },

  // Couleur de l'appli : l'index d'un rang débloqué (voir derive : jamais au-delà du rang atteint).
  setColor(index) {
    state.ui.colorIndex = index;
    state.ui.colorCustom = false; // choisir une couleur de rang désactive la couleur libre (sa teinte reste mémorisée)
    commit({ main: true });
  },

  // Couleur libre (teinte 0 à 359). Le déblocage (niveau) est vérifié à l'affichage : voir derive.
  setCustomHue(hue) {
    if (!isHue(hue)) return;
    state.ui.customHue = hue;
    state.ui.colorCustom = true;
    commit({ main: true });
  },

  // Mode test (temporaire) : level = nombre, ou null pour revenir au vrai niveau. Reste sur l'appareil.
  setDevLevel(level) {
    if (!isTest) return; // jamais dans la vraie appli
    state.dev = { level: level || null };
    if (!backend) saveLocal();
    notify();
  },

  // Import d'une sauvegarde déjà vérifiée par parseExport : les jours du fichier remplacent ceux de même date,
  // les règles, la couleur, le cadrage et (s'il y en a un) le fond sont remplacés. Le pseudo ne change pas.
  importData(d) {
    state.rules = d.rules;
    state.ui = { ...state.ui, colorIndex: d.ui.colorIndex, bgFit: d.ui.bgFit, dayStart: d.ui.dayStart ?? state.ui.dayStart, customHue: d.ui.customHue === undefined ? state.ui.customHue : d.ui.customHue, colorCustom: d.ui.colorCustom === undefined ? state.ui.colorCustom : d.ui.colorCustom };
    if (d.bg) state.ui.bg = d.bg;
    Object.assign(state.days, d.days);
    const pids = Object.keys(d.projects || {});
    Object.assign(state.projects, d.projects || {});
    commit({ main: true, bg: !!d.bg, days: Object.keys(d.days), projects: pids });
    actions.migrateRules(); // une sauvegarde d'avant les chiffres exacts est remise à niveau
  },

  // Renvoie tout ce que l'appareil sait vers Firestore (à utiliser après une erreur d'envoi).
  // Résultat : true si tout est passé.
  resyncAll() {
    if (!backend) return Promise.resolve(true);
    const jobs = [backend.pushMain(mainPayload()), backend.pushBg(state.ui.bg), ...Object.keys(state.days).map((k) => backend.pushDay(k, state.days[k])), ...Object.keys(state.projects).map((k) => backend.pushProject(k, state.projects[k]))];
    notify();
    return Promise.all(jobs).then((r) => r.every(Boolean));
  },

  addRule(input) {
    const r = addRuleTo(state.rules, input, todayKey());
    if (r.error) return r;
    state.rules = r.rules;
    commit(rulesChanged());
    return { ok: true };
  },

  editRule(id, input) {
    const r = updateRule(state.rules, id, input);
    if (r.error) return r;
    state.rules = r.rules;
    commit(rulesChanged());
    return { ok: true };
  },

  toggleRule(id, active) {
    const r = setActive(state.rules, id, active);
    if (r.error) return r;
    state.rules = r.rules;
    commit(rulesChanged());
    return { ok: true };
  },

  // Chiffre exact du jour (pompes, gainage…) : il REMPLACE la valeur du jour. null = pas de chiffre (0).
  // La règle compte au prorata (12 sur 20 = 60 %) et jamais plus de 100 %.
  setCount(id, n) {
    const rule = state.rules.find((r) => r.id === id);
    if (!rule || rule.entry !== 'exact') return { error: 'Cette règle n’a pas de chiffre.' };
    const [key, day] = todayDay();
    day.v[id] = n === null ? 0 : n;
    refreshPct(day);
    commit({ day: key });
    return { ok: true, validated: n !== null && n >= rule.goal };
  },

  // Journée exceptionnelle (malade, voyage, jour off) : aujourd'hui est mis de côté, ou remis.
  setExceptional(value) {
    const [key, day] = todayDay();
    day.ex = !!value;
    refreshPct(day);
    commit({ day: key });
  },

  // Fiche routine d'une règle « matin et soir » (skincare).
  addRoutineStep: (id, j, text) => routineOp(id, (r) => addStep(r, j, text)),
  editRoutineStep: (id, j, i, text) => routineOp(id, (r) => editStep(r, j, i, text)),
  moveRoutineStep: (id, j, i, dir) => routineOp(id, (r) => moveStep(r, j, i, dir)),
  removeRoutineStep: (id, j, i) => routineOp(id, (r) => removeStep(r, j, i)),

  // Coche (ou décoche) une étape de la fiche d'un passage (j = 0 matin, 1 soir) pour aujourd'hui.
  toggleRoutineStep(id, j, stepId, value) {
    const rule = state.rules.find((r) => r.id === id);
    if (!rule || rule.type !== 'pair' || !getRoutine(rule)[j] || !getRoutine(rule)[j].some((s) => s.id === stepId)) return { error: 'Étape introuvable.' };
    const [key, day] = todayDay();
    day.r = day.r || {};
    day.r[id] = day.r[id] || {};
    const ids = new Set(checkedIds(day, id, j));
    if (value) ids.add(stepId);
    else ids.delete(stepId);
    day.r[id][j] = [...ids];
    recomputeRoutine(day, rule);
    refreshPct(day);
    commit({ day: key });
    return { ok: true, fraction: day.v[id][j] };
  },

  // Supprime une règle créée : elle disparaît de la liste et de ses jours passés (les % passés ne changent pas).
  deleteRule(id) {
    const r = removeRule(state.rules, id);
    if (r.error) return r;
    state.rules = r.rules;
    const touched = [];
    for (const [k, d] of Object.entries(state.days)) {
      const hasV = d.v && id in d.v;
      const hasAct = Array.isArray(d.act) && d.act.includes(id);
      if (!hasV && !hasAct) continue;
      if (hasV) delete d.v[id];
      if (hasAct) d.act = d.act.filter((x) => x !== id);
      touched.push(k);
    }
    const what = rulesChanged();
    what.days = touched.filter((k) => k !== what.day);
    commit(what);
    return { ok: true };
  },

  // Mises à niveau des règles déjà enregistrées (sans effet si déjà faites) :
  //  - « 1 minute de planche » devient « 1 minute de gainage » (la figure Planche du Sport ne bouge pas) ;
  //  - pompes (20 rép.) et gainage (60 s) deviennent des règles à chiffre exact : on note le vrai chiffre, la règle compte
  //    au prorata et plafonne à 100 %. Les jours passés ne sont pas réécrits (gaugeFrom dit à partir de quand la règle
  //    est à chiffre ; avant, on lit le chiffre noté, ou « objectif atteint » si elle était cochée). Seul aujourd'hui est converti.
  migrateRules() {
    const EXACT = { pompes: { goal: 20, unit: 'rép.' }, planche: { goal: 60, unit: 's' } };
    let changed = false;
    let dayChanged = false;
    state.rules = state.rules.map((x) => {
      let r = x;
      if (r.id === 'planche' && r.name === '1 minute de planche') r = { ...r, name: '1 minute de gainage' };
      const cfg = EXACT[r.id];
      if (cfg && r.type === 'check') {
        const { count, sub, ...rest } = r;
        r = { ...rest, type: 'gauge', goal: cfg.goal, unit: cfg.unit, entry: 'exact', gaugeFrom: todayKey() };
        const day = state.days[todayKey()];
        if (day) {
          const n = day.n && day.n[r.id];
          const v = day.v && day.v[r.id];
          day.v = day.v || {};
          day.v[r.id] = typeof n === 'number' ? n : v === 1 ? cfg.goal : 0;
          if (day.n) {
            delete day.n[r.id];
            if (!Object.keys(day.n).length) delete day.n;
          }
          dayChanged = true;
        }
      } else if (cfg && r.type === 'gauge' && r.unit && r.entry !== 'exact') {
        const { steps, max, ...rest } = r; // ancienne jauge à boutons rapides → chiffre exact
        r = { ...rest, entry: 'exact' };
      }
      if (Array.isArray(r.routine)) r = normalizeRoutine(r); // fiche enregistrée sous l'ancienne forme
      if (r !== x) changed = true;
      return r;
    });
    if (!changed) return;
    const what = { main: true };
    if (dayChanged) {
      refreshPct(state.days[todayKey()]);
      what.day = todayKey();
    }
    commit(what);
  },

  clearBackground() {
    state.ui.bg = null;
    state.ui.bgFit = null;
    commit({ main: true, bg: true });
  },
};
