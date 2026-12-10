// Gestionnaire de projets : onglet Projets, fiche d'un projet, bloc « Projets épinglés » de l'accueil.
import { esc } from '../ui/html.js';
import * as PJ from '../logic/projects.js';
import { picto, pushpin, glyph, statusGlyph, catGlyph } from '../ui/picto.js';

// État d'affichage (non sauvegardé)
export const view = { filter: 'all', cat: '', q: '', justAdded: null };
let editing = null; // id du projet ouvert ; null = nouveau projet
export const setEditingProject = (id) => {
  editing = id;
};
export const getEditingProject = () => editing;
let pendingFocus = null;
export const setProjectFocus = (f) => {
  pendingFocus = f;
};
export const takeProjectFocus = () => {
  const f = pendingFocus;
  pendingFocus = null;
  return f;
};

const FILTERS = [
  ['all', 'Tous'],
  ['Actif', 'Actifs'],
  ['En pause', 'En pause'],
  ['Idée', 'Idées'],
  ['À trier', 'À trier'],
  ['stale', 'À relancer'],
  ['archives', 'Archives'],
];
const STATUS_CLASS = { Actif: 'sa', 'En pause': 'sp', Idée: 'si', 'À trier': 'st', Terminé: 'sd', Abandonné: 'sx' };
const dot = (status) => `<i class="pdot ${STATUS_CLASS[status] || ''}"></i>`;
const STATUS_PILL = { Actif: 'sa', 'En pause': 'sp', Idée: 'si', 'À trier': 'st', Terminé: 'sd', Abandonné: 'sx' };
const spill = (status) => `<span class="spill ${STATUS_PILL[status] || ''}">${statusGlyph(status)}${esc(status)}</span>`;
const pcat = (cat) => (cat ? `<span class="pcat">${catGlyph(cat)}${esc(cat)}</span>` : '');
const emptyBox = (g, msg) => `<div class="pj-empty">${glyph(g)}<div>${msg}</div></div>`;
// Pastille de pictogramme (size : '' | 'sm' | 'lg'). Un projet épinglé porte une petite étoile.
const ico = (p, size = '') => `<span class="pico${size ? ` ${size}` : ''}${p.pin ? ' pinned' : ''}${PJ.isArchived(p) ? ' dim' : ''}">${picto(PJ.iconOf(p))}${p.pin ? `<i class="pico-pin" aria-hidden="true">${pushpin(true)}</i>` : ''}</span>`;
const ago = (n) => (n <= 0 ? 'aujourd’hui' : n === 1 ? 'hier' : `il y a ${n} jours`);

function row(p, now) {
  const stale = PJ.isStale(p, now);
  const open = !PJ.isArchived(p);
  const live = open && (p.status === 'Actif' || p.status === 'En pause');
  return `<div class="glass pj${stale ? ' pj-stale' : ''}${p.pin ? ' pj-pinned' : ''}${view.justAdded === p.id ? ' pj-new' : ''}" data-act="p-open" data-id="${esc(p.id)}">
    <div class="pj-top">${ico(p)}
      <div class="pj-id"><b class="pj-name">${esc(p.name)}</b>
        <div class="pj-meta">${spill(p.status)}${pcat(p.cat)}${p.arch ? '<span class="mu">archivé</span>' : ''}</div></div>
      ${open ? `<button class="pj-pin${p.pin ? ' on' : ''}" data-act="p-pin" data-id="${esc(p.id)}" aria-label="${p.pin ? 'Retirer des épinglés' : 'Épingler'}" aria-pressed="${!!p.pin}">${pushpin(!!p.pin)}</button>` : ''}</div>
    ${p.next ? `<div class="pj-next">→ ${esc(p.next)}</div>` : live ? '<div class="pj-next mu">Pas de prochaine action définie</div>' : ''}
    ${p.pct > 0 ? `<div class="pj-bar"><div class="bar"><i style="width:${p.pct}%"></i></div><span class="mu num">${p.pct} %</span></div>` : ''}
    ${stale ? `<div class="pj-warn">${glyph('clock')}Sans activité depuis ${PJ.daysSince(p, now)} jours</div>` : ''}
  </div>`;
}

const GROUPS = [['Actif', 'Actifs'], ['En pause', 'En pause'], ['Idée', 'Idées'], ['À trier', 'À trier']];

export function renderProjectList(state, now) {
  const showPinned = view.filter === 'all' && !view.q && !view.cat;
  let list = PJ.filterProjects(state.projects, view, now);
  if (showPinned) list = list.filter((p) => !p.pin);
  if (list.length) {
    // Vue « Tous » : rangés par statut, avec un titre par groupe.
    if (view.filter === 'all') {
      return GROUPS.map(([st, label]) => {
        const g = list.filter((p) => p.status === st);
        return g.length ? `<div class="gh gh-pj">${statusGlyph(st)}${label} · ${g.length}</div>${g.map((p) => row(p, now)).join('')}` : '';
      }).join('');
    }
    return list.map((p) => row(p, now)).join('');
  }
  const total = Object.keys(state.projects).length;
  const msg = !total
    ? 'Aucun projet pour l’instant. Note ta première idée dans le champ ci-dessus : elle arrive dans « À trier ».'
    : view.q
      ? 'Aucun projet ne correspond à ta recherche.'
      : view.filter === 'stale'
        ? 'Rien à relancer : tout est à jour.'
        : view.filter === 'archives'
          ? 'Aucune archive.'
          : showPinned && PJ.pinnedList(state.projects).length
            ? ''
            : 'Aucun projet ici.';
  return msg ? emptyBox(!total ? 'inbox' : view.filter === 'stale' ? 'check' : 'tag', msg) : '';
}

function pinnedBlock(state, now) {
  const pins = PJ.pinnedList(state.projects);
  if (!pins.length || view.filter !== 'all' || view.q || view.cat) return '';
  return `<div class="glass card pinblock">
    <div class="row"><h3 class="gh-pj gh-in">${glyph('bolt')}À faire maintenant</h3><span class="mu num">${pins.length}/${PJ.PIN_MAX} · ${Math.round(pins.reduce((a, p) => a + p.pct, 0) / pins.length)} % en moyenne</span></div>
    ${pins
      .map(
        (p) => `<div class="pn-row" data-act="p-open" data-id="${esc(p.id)}">
        ${ico(p, 'lg')}
        <div class="pn-t"><b class="pn-name">${esc(p.name)}</b><div class="pn-next${p.next ? '' : ' mu'}">${p.next ? `→ ${esc(p.next)}` : 'Pas de prochaine action : touche pour en écrire une'}</div>
          <div class="pj-bar"><div class="bar"><i style="width:${p.pct}%"></i></div><span class="mu num">${p.pct} %</span></div></div>
        ${p.next ? `<button class="pn-ok" data-act="p-next-done" data-id="${esc(p.id)}" aria-label="Prochaine action faite">✓</button>` : ''}
      </div>`,
      )
      .join('')}
  </div>`;
}

// Petit bilan en bas de l'onglet : projets par statut (archives comprises) et avancement moyen des actifs.
function overview(state) {
  const sc = PJ.statusCounts(state.projects);
  const total = Object.values(sc).reduce((a, n) => a + n, 0);
  if (total < 3) return '';
  const max = Math.max(...Object.values(sc), 1);
  const avg = PJ.avgActivePct(state.projects);
  return `<div class="glass card pj-sum">
    <div class="row"><h3 style="margin:0">Aperçu</h3><span class="mu">${avg === null ? `${total} projets` : `Actifs : ${avg} % en moyenne`}</span></div>
    ${PJ.STATUSES.map((st) => `<div class="sum-row"><span>${dot(st)}${esc(st)}</span><div class="bar"><i style="width:${Math.round((sc[st] / max) * 100)}%"></i></div><b class="num">${sc[st]}</b></div>`).join('')}
  </div>`;
}

export function renderProjects(state, now) {
  const cs = PJ.counts(state.projects, now);
  const countOf = (k) => (k === 'all' ? cs.all : k === 'stale' ? cs.stale : k === 'archives' ? cs.archives : cs[k]);
  const chips = FILTERS.map(([k, l]) => `<button class="pchip${view.filter === k ? ' on' : ''}${countOf(k) ? '' : ' zero'}" data-act="p-filter" data-arg="${k}">${l}${countOf(k) ? ` <span class="num">${countOf(k)}</span>` : ''}</button>`).join('');
  const usedOnly = PJ.categories(state.projects).filter((c) => Object.values(state.projects).some((p) => p.cat === c));
  const cats =
    usedOnly.length > 1
      ? `<div class="pchips pchips-cat"><button class="pchip${view.cat ? '' : ' on'}" data-act="p-cat" data-arg="">Toutes catégories</button>${usedOnly.map((c) => `<button class="pchip${view.cat === c ? ' on' : ''}" data-act="p-cat" data-arg="${esc(c)}">${esc(c)}</button>`).join('')}</div>`
      : '';
  const search = Object.keys(state.projects).length >= 8 ? `<input class="in" id="p-q" type="search" placeholder="Rechercher un projet" value="${esc(view.q)}" autocomplete="off">` : '';
  const nPin = PJ.pinnedList(state.projects).length;
  const tiles = cs.all
    ? `<div class="ptiles">
        <div class="ptile">${glyph('pin')}<b class="num">${nPin}</b><span>Épinglés</span></div>
        <button class="ptile" data-act="p-filter" data-arg="stale">${glyph('clock')}<b class="num">${cs.stale}</b><span>À relancer</span></button>
        <button class="ptile" data-act="p-filter" data-arg="Idée">${glyph('bulb')}<b class="num">${cs['Idée'] || 0}</b><span>Idées</span></button>
      </div>`
    : '';
  return `<div class="top"><h1>Projets</h1><span class="mu num">${cs.all} en cours</span></div>
    <div class="pad">
      <div class="pcap"><input class="in" id="p-capture" placeholder="Une idée, un projet… (Entrée)" maxlength="${PJ.LIMITS.name}" enterkeyhint="done" autocomplete="off"><button class="btn" data-act="p-capture" aria-label="Ajouter">+</button></div>
      ${tiles}
    </div>
    <div class="pchips">${chips}</div>
    ${cats}
    <div class="pad">
      ${search}
      ${pinnedBlock(state, now)}
      <div id="p-list">${renderProjectList(state, now)}</div>
      ${view.filter === 'all' && !view.q && !view.cat ? overview(state) : ''}
    </div>`;
}

// Bloc de l'accueil : les projets épinglés, en compact.
export function renderPinnedHome(state) {
  const pins = PJ.pinnedList(state.projects);
  if (!pins.length) return '';
  return `<div class="glass card pinhome">
    <div class="row"><h3 style="margin:0">Projets épinglés</h3><button class="btn ghost" data-act="tab" data-arg="projets">Tout voir</button></div>
    ${pins
      .map(
        (p) => `<div class="ph-row" data-act="p-open" data-id="${esc(p.id)}">
        ${ico(p)}
        <div class="ph-t"><b>${esc(p.name)}</b><div class="mu">${p.next ? `→ ${esc(p.next)}` : 'Pas de prochaine action'}</div></div>
        <span class="ph-pct num">${p.pct} %</span></div>`,
      )
      .join('')}
  </div>`;
}

// ---------- fiche d'un projet (nouveau ou existant) ----------
// Grille de pictogrammes : « Auto » (celui de la catégorie) en premier, puis tous les autres.
function iconPicker(p) {
  const cur = PJ.PROJECT_ICONS.includes(p.icon) ? p.icon : '';
  const tile = (value, label, svg, id = '') => `<label class="ipick"><input type="radio" name="pf-icon" data-pf="icon" value="${value}"${value === cur ? ' checked' : ''} aria-label="${esc(label)}"><span${id ? ` id="${id}"` : ''}>${svg}</span></label>`;
  return [tile('', 'Automatique', picto(PJ.autoIcon(p)), 'pf-auto-icon').replace('</span></label>', '<em>Auto</em></span></label>'), ...PJ.PROJECT_ICONS.map((k) => tile(k, k, picto(k)))].join('');
}

// Après un enregistrement : remet à jour les pictogrammes de la fiche (sans la redessiner, pour ne pas fermer le clavier).
export function refreshFormIcon(state) {
  const p = editing && state.projects[editing];
  if (!p) return;
  const hero = document.getElementById('pf-hero-icon');
  if (hero) hero.innerHTML = picto(PJ.iconOf(p));
  const auto = document.getElementById('pf-auto-icon');
  if (auto) auto.innerHTML = picto(PJ.autoIcon(p)) + '<em>Auto</em>';
}
export function renderProjectForm(state, now) {
  const p = editing ? state.projects[editing] : null;
  if (!p) return `<div class="top"><button class="back" data-act="back">‹ Retour</button></div><div class="pad"><div class="glass card soon"><b>Projet introuvable</b></div></div>`;
  const status = p.status;
  const cat = p.cat;
  const cats = PJ.categories(state.projects);
  const statusChips = PJ.STATUSES.map((s) => `<label class="cat pf-seg"><input type="radio" name="pf-status" data-pf="status" value="${esc(s)}"${s === status ? ' checked' : ''}><span>${statusGlyph(s)}${esc(s)}</span></label>`).join('');
  const catChips = [...cats.map((c) => [c, c]), ['', 'Aucune']].map(([v, l]) => `<label class="cat pf-seg"><input type="radio" name="pf-cat" data-pf="cat" value="${esc(v)}"${v === cat ? ' checked' : ''}><span>${v ? catGlyph(v) : ''}${esc(l)}</span></label>`).join('');
  const pct = p.pct;
  const archived = PJ.isArchived(p);
  return `<div class="top"><button class="back" data-act="back">‹ Retour</button></div>
    <div class="pad">
      <div class="pf-hero"><span class="pico xl" id="pf-hero-icon">${picto(PJ.iconOf(p))}</span><div><h2>Projet</h2><div class="mu">${spill(status)}${p.pin ? ' <span class="mu">· épinglé</span>' : ''}</div></div></div>
      <label class="lbl" for="pf-name">Nom</label>
      <input class="in" id="pf-name" data-pf="name" maxlength="${PJ.LIMITS.name}" placeholder="Ex. Nyxe Studio" value="${esc(p.name)}" autocomplete="off">
      <span class="lbl">Pictogramme</span>
      <div class="glass card pf-icons" role="radiogroup" aria-label="Pictogramme">${iconPicker(p)}</div>
      <span class="lbl">Statut</span>
      <div class="cats">${statusChips}</div>
      <label class="lbl" for="pf-next">Prochaine action (une seule)</label>
      <div class="pf-next">
        <input class="in" id="pf-next" data-pf="next" maxlength="${PJ.LIMITS.next}" placeholder="La prochaine petite étape concrète" value="${esc(p.next)}" autocomplete="off">
        <button class="pn-ok" data-act="pf-next-done" aria-label="Prochaine action faite"${p.next ? '' : ' hidden'}>✓</button>
      </div>
      <div class="row" style="margin-top:6px"><span class="lbl" style="margin:0 4px">Avancement</span><b class="num" id="pf-pctlabel">${pct} %</b></div>
      <div class="pf-pct">
        <button class="rt-b" data-act="pf-step" data-arg="-5" aria-label="Moins 5">−</button>
        <input type="range" class="range" id="pf-pct" data-pf="pct" min="0" max="100" step="5" value="${pct}" aria-label="Avancement">
        <button class="rt-b" data-act="pf-step" data-arg="5" aria-label="Plus 5">+</button>
      </div>
      <span class="lbl">Catégorie</span>
      <div class="cats">${catChips}</div>
      <input class="in" id="pf-newcat" data-pf="newcat" maxlength="${PJ.LIMITS.cat}" placeholder="Ou crée une nouvelle catégorie" autocomplete="off">
      <label class="lbl" for="pf-notes">Notes</label>
      <textarea class="in pf-notes" id="pf-notes" data-pf="notes" rows="5" maxlength="${PJ.LIMITS.notes}" placeholder="Objectif, où j’en suis, ce qui bloque…">${esc(p.notes)}</textarea>
      ${
        archived
          ? ''
          : `<div class="glass card row"><div><b>Épingler</b><div class="mu">Sur l’accueil et dans « À faire maintenant » (${PJ.PIN_MAX} maximum)</div></div>
             <button class="tgl${p.pin ? ' on' : ''}" role="switch" aria-checked="${!!p.pin}" aria-label="Épingler" data-act="pf-pin"></button></div>`
      }
      <div class="mu" style="margin:4px 4px 10px">Dernière modification : ${ago(PJ.daysSince(p, now))}. Les changements s’enregistrent tout seuls.</div>
      <div class="two">
        ${archived ? '<button class="pill" data-act="pf-restore">Restaurer</button>' : '<button class="pill" data-act="pf-archive">Archiver</button>'}
        <button class="pill pf-del" data-act="pf-delete">Supprimer</button>
      </div>
    </div>`;
}
