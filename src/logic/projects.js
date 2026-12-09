// Gestionnaire de projets : calculs purs, sans écran. Isolé du reste de l'appli : aucun XP, aucun lien avec les règles ni les stats.
// Un projet = { id, name, status, next, pct, notes, cat, icon?, pin?, arch?, ts }.
//   next = la seule prochaine action ; pct = avancement 0-100 ; ts = dernière modification de CONTENU (ms) ;
//   icon = pictogramme choisi (un id de PROJECT_ICONS ; absent = automatique, voir iconOf) ;
//   pin = épinglé (3 maximum) ; arch = archivé à la main (Terminé et Abandonné sont toujours rangés dans les archives).
export const STATUSES = ['Actif', 'En pause', 'Idée', 'À trier', 'Terminé', 'Abandonné'];
export const DONE_STATUSES = ['Terminé', 'Abandonné'];
export const BASE_CATS = ['Création', 'Business', 'Sport', 'Musique'];
export const STALE_DAYS = 7;
export const PIN_MAX = 3;
export const MAX_PROJECTS = 300;
export const LIMITS = { name: 60, next: 90, notes: 2000, cat: 30 };
const DAY = 86400000;

// Pictogrammes proposés pour un projet (les dessins sont dans ui/picto.js, même identifiants).
export const PROJECT_ICONS = [
  'folder', 'spark', 'palette', 'pen', 'briefcase', 'growth',
  'dumbbell', 'bolt', 'flag', 'music', 'mic', 'camera',
  'video', 'code', 'globe', 'book', 'target', 'rocket',
  'bulb', 'heart', 'money', 'shirt', 'plane', 'gamepad',
  'leaf', 'crown', 'shield', 'box', 'calendar',
];
// Pictogramme automatique : celui de la catégorie de base, sinon un pictogramme stable tiré de l'identifiant.
const CAT_ICONS = { Création: 'palette', Business: 'briefcase', Sport: 'dumbbell', Musique: 'music' };
const AUTO_ICONS = ['spark', 'bulb', 'rocket', 'target', 'flag', 'box', 'globe', 'book', 'crown', 'leaf', 'bolt', 'shield'];
export function autoIcon(p) {
  if (CAT_ICONS[p.cat]) return CAT_ICONS[p.cat];
  let h = 0;
  for (const ch of String(p.id || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AUTO_ICONS[h % AUTO_ICONS.length];
}
export const iconOf = (p) => (PROJECT_ICONS.includes(p.icon) ? p.icon : autoIcon(p));

export const isArchived = (p) => p.arch === true || DONE_STATUSES.includes(p.status);
export const daysSince = (p, now) => Math.max(0, Math.floor((now - (p.ts || 0)) / DAY));
// À relancer : un projet en cours (Actif ou En pause), non archivé, sans modification depuis 7 jours ou plus.
export const isStale = (p, now) => !isArchived(p) && (p.status === 'Actif' || p.status === 'En pause') && daysSince(p, now) >= STALE_DAYS;

export function newProjectId(projects, now = Date.now(), rnd = Math.random) {
  const base = 'p' + now.toString(36) + Math.floor(rnd() * 1296).toString(36).padStart(2, '0');
  let id = base;
  let k = 1;
  while (projects[id]) id = base + k++;
  return id;
}

const line = (t, max) => String(t ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
const CONTENT_KEYS = ['name', 'status', 'next', 'pct', 'notes', 'cat'];

// Vérifie et nettoie des champs saisis. `partial` : on ne contrôle que les champs présents (modification).
function cleanFields(f, partial) {
  const out = {};
  if (!partial || 'name' in f) {
    const name = line(f.name, LIMITS.name);
    if (!name) return { error: 'Donne un nom au projet.' };
    out.name = name;
  }
  if (!partial || 'status' in f) {
    if (!STATUSES.includes(f.status)) return { error: 'Statut inconnu.' };
    out.status = f.status;
  }
  if (!partial || 'next' in f) out.next = line(f.next, LIMITS.next);
  if (!partial || 'pct' in f) {
    const n = Number(f.pct ?? 0);
    if (!Number.isFinite(n)) return { error: 'Avancement invalide.' };
    out.pct = Math.min(100, Math.max(0, Math.round(n)));
  }
  if (!partial || 'notes' in f) out.notes = String(f.notes ?? '').replace(/\r/g, '').trimEnd().slice(0, LIMITS.notes);
  if (!partial || 'cat' in f) out.cat = line(f.cat, LIMITS.cat);
  // Pictogramme : un id connu, sinon '' (= automatique). Cosmétique : ne compte pas comme « avoir touché » au projet.
  if ('icon' in f) out.icon = PROJECT_ICONS.includes(f.icon) ? f.icon : '';
  return out;
}

export function createProject(projects, fields, now = Date.now(), id = newProjectId(projects, now)) {
  if (Object.keys(projects).length >= MAX_PROJECTS) return { error: `${MAX_PROJECTS} projets maximum.` };
  const c = cleanFields({ status: 'À trier', pct: 0, next: '', notes: '', cat: '', ...fields }, false);
  if (c.error) return c;
  if (!c.icon) delete c.icon;
  return { project: { id, ...c, ts: now } };
}

// Modifie un projet. `ts` (dernière modification) ne bouge que si le CONTENU change : épingler ou archiver n'est pas « y toucher ».
export function patchProject(p, patch, now = Date.now()) {
  const c = cleanFields(patch, true);
  if (c.error) return c;
  // Passer un projet en « Terminé » le met à 100 % (sauf si l'avancement est précisé dans la même modification).
  if (c.status === 'Terminé' && p.status !== 'Terminé' && !('pct' in patch)) c.pct = 100;
  const next = { ...p, ...c };
  if ('icon' in c && !c.icon) delete next.icon;
  const changed = CONTENT_KEYS.some((k) => k in c && c[k] !== p[k]);
  if (changed) next.ts = now;
  return { project: next };
}

export const pinnedList = (projects) =>
  Object.values(projects)
    .filter((p) => p.pin && !isArchived(p))
    .sort((a, b) => (b.ts || 0) - (a.ts || 0));

export function setPin(projects, id, value, now = Date.now()) {
  const p = projects[id];
  if (!p) return { error: 'Projet introuvable.' };
  if (value) {
    if (isArchived(p)) return { error: 'Un projet archivé ne s’épingle pas.' };
    if (!p.pin && Object.values(projects).filter((x) => x.pin && !isArchived(x)).length >= PIN_MAX) return { error: `${PIN_MAX} épingles maximum : retires-en une d’abord.` };
  }
  const next = { ...p };
  if (value) next.pin = true;
  else delete next.pin;
  return { project: next };
}

// Archiver : le projet quitte les listes (et ses épingles). Restaurer : un projet Terminé ou Abandonné repasse en Actif.
export function setArchived(p, value) {
  const next = { ...p };
  if (value) {
    next.arch = true;
    delete next.pin;
  } else {
    delete next.arch;
    if (DONE_STATUSES.includes(next.status)) next.status = 'Actif';
  }
  return next;
}

// « Prochaine action faite » : on vide la case (à toi d'en écrire une nouvelle) et le projet compte comme touché.
export const completeNext = (p, now = Date.now()) => ({ ...p, next: '', ts: now });

// Nombre de projets par statut, archives comprises (Terminé et Abandonné y sont toujours).
export function statusCounts(projects) {
  const c = {};
  for (const s of STATUSES) c[s] = 0;
  for (const p of Object.values(projects)) c[p.status]++;
  return c;
}

// Avancement moyen des projets Actifs non archivés (null s'il n'y en a pas).
export function avgActivePct(projects) {
  const l = Object.values(projects).filter((p) => p.status === 'Actif' && !isArchived(p));
  return l.length ? Math.round(l.reduce((a, p) => a + p.pct, 0) / l.length) : null;
}

export function categories(projects) {
  const out = [...BASE_CATS];
  for (const p of Object.values(projects)) if (p.cat && !out.includes(p.cat)) out.push(p.cat);
  return out;
}

export function counts(projects, now = Date.now()) {
  const list = Object.values(projects);
  const c = { all: 0, stale: 0, archives: 0, pinned: 0 };
  for (const s of STATUSES) c[s] = 0;
  for (const p of list) {
    if (isArchived(p)) {
      c.archives++;
      continue;
    }
    c.all++;
    c[p.status]++;
    if (p.pin) c.pinned++;
    if (isStale(p, now)) c.stale++;
  }
  return c;
}

// filter : 'all' (en cours, hors archives) | un statut en cours | 'stale' | 'archives'
export function filterProjects(projects, { filter = 'all', cat = '', q = '' } = {}, now = Date.now()) {
  const needle = q.trim().toLowerCase();
  const list = Object.values(projects).filter((p) => {
    if (filter === 'archives' ? !isArchived(p) : isArchived(p)) return false;
    if (filter === 'stale' && !isStale(p, now)) return false;
    if (STATUSES.includes(filter) && p.status !== filter) return false;
    if (cat && p.cat !== cat) return false;
    if (needle && !`${p.name} ${p.next} ${p.notes} ${p.cat}`.toLowerCase().includes(needle)) return false;
    return true;
  });
  return list.sort((a, b) => (b.pin ? 1 : 0) - (a.pin ? 1 : 0) || (b.ts || 0) - (a.ts || 0));
}

// Nettoyage d'un projet venant d'un fichier ou de Firestore : on ne fait pas confiance. Renvoie null si inutilisable.
export function sanitizeStored(p) {
  if (!p || typeof p !== 'object' || typeof p.id !== 'string' || !p.id || p.id.length > 40) return null;
  const c = cleanFields(p, false);
  if (c.error) return null;
  const out = { id: p.id, ...c, ts: Number.isFinite(p.ts) && p.ts >= 0 ? Math.floor(p.ts) : 0 };
  if (!out.icon) delete out.icon;
  if (p.pin === true) out.pin = true;
  if (p.arch === true) out.arch = true;
  return out;
}
