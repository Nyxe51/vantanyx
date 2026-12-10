import './styles/base.css';
import './styles/glass.css';
import './styles/components.css';
import './styles/shell.css';
import './styles/home.css';
import './styles/ranks.css';
import './styles/gate.css';
import './styles/rules.css';
import './styles/projects.css';

import { getState, subscribe, actions, transient, startRemote, stopRemote } from './store.js';
import { firebaseEnabled, db, projectId } from './firebase.js';
import { watchAuth, signIn, signUp, resetPassword, signOutUser, authErrorMessage, takePendingPseudo } from './auth.js';
import { createSync } from './sync.js';
import { doc, collection, onSnapshot, setDoc, deleteDoc, writeBatch } from 'firebase/firestore';
import { gate, renderGate } from './screens/gate.js';
import { parse, onChange, goTab, openSub, closeSub } from './router.js';
import { derive } from './logic/derive.js';
import { applyTheme } from './logic/theme.js';
import { initHold } from './logic/hold.js';
import { watchViewport } from './logic/viewport.js';
import { mountShell, renderNav, setDrawer, setSub, setUpdateBar, showToast } from './ui/shell.js';
import { registerSW } from 'virtual:pwa-register';
import { getSyncStatus, subscribeSync, clearSyncError, resetSyncStatus } from './syncstatus.js';
import { buildExport, exportFileName, parseExport } from './logic/backup.js';
import { saveJsonFile } from './logic/download.js';
import { renderHome } from './screens/home.js';
import { renderSoon, renderSubScreen } from './screens/soon.js';
import { renderSettings } from './screens/settings.js';
import { renderCount, setCounting, getCounting } from './screens/count.js';
import { MAX_COUNT } from './logic/counts.js';
import { renderProjects, renderProjectForm, renderProjectList, view as pview, setEditingProject, getEditingProject, setProjectFocus, takeProjectFocus, refreshFormIcon } from './screens/projects.js';
import { STATUSES as PJ_STATUSES } from './logic/projects.js';
import { renderRoutine, renderTodo, setRoutine, getRoutineId, toggleAdding, setTodo, getTodo, setPendingFocus, takePendingFocus } from './screens/routine.js';
import { renderRulesEditor, renderRuleForm, setEditing, getEditing } from './screens/rules.js';
import { isActive } from './logic/rules.js';
import { renderRanks } from './screens/ranks.js';
import { renderPerso, orbBg } from './screens/perso.js';
import { hexToHue, hueToHex } from './logic/color.js';
import { renderBackground, initDraft, resetDraft, chooseFile, saveDraft, resetFit, removeBackground, bindBackgroundEditor } from './screens/background.js';
import { DEFAULT_FIT } from './logic/bgfit.js';
import ranksData from './data/ranks.json';

watchViewport();

const app = document.getElementById('app');
mountShell(app);
const main = document.getElementById('m');

// État d'affichage (non sauvegardé).
const view = { quoteOffset: 0, pop: '' };
let shownBg = null;
let shownFit = '';
let shownDay = null;
let ready = !firebaseEnabled; // en mode compte : vrai quand les données du compte sont chargées

// Contenu du sous-écran ouvert (menu latéral, réglages…).
function subHtml(name, state, d) {
  if (name === 'reglages') return renderSettings(state, getSyncStatus());
  if (name === 'rangs') return renderRanks(state, d);
  if (name === 'perso') return renderPerso(state, d);
  if (name === 'fond') return renderBackground();
  if (name === 'regles') return renderRulesEditor(state);
  if (name === 'regle') return renderRuleForm(state);
  if (name === 'saisie') return renderCount(state, d);
  if (name === 'routine') return renderRoutine(state);
  if (name === 'todo') return renderTodo(state);
  if (name === 'projet') return renderProjectForm(state, Date.now());
  return renderSubScreen(name);
}

let quietRender = false; // vrai pendant l'enregistrement d'une étape tapée : l'écran n'est pas redessiné (sinon le champ suivant perdrait le curseur)

function render() {
  if (quietRender) return;
  const ae = document.activeElement;
  const ae0 = ae;
  if (firebaseEnabled && !ready) return; // tant que le compte n'est pas chargé, l'écran de chargement reste affiché
  const state = getState();
  const route = parse();
  const d = derive(state, ranksData.ranks);

  applyTheme(document.documentElement, d.pct, d.hue);

  // Fond d'accueil : des variables CSS, posées seulement quand l'image ou son cadrage change.
  if (state.ui.bg !== shownBg) {
    shownBg = state.ui.bg;
    app.style.setProperty('--hero-bg', shownBg ? `url("${shownBg}")` : 'none');
  }
  const fit = state.ui.bgFit || DEFAULT_FIT;
  const fitKey = `${fit.x}|${fit.y}|${fit.z}`;
  if (fitKey !== shownFit) {
    shownFit = fitKey;
    app.style.setProperty('--bgx', `${fit.x * 100}%`);
    app.style.setProperty('--bgy', `${fit.y * 100}%`);
    app.style.setProperty('--bgz', String(fit.z));
  }

  // Le brouillon du réglage du fond n'existe que tant que cet écran est ouvert.
  if (route.sub === 'fond') initDraft(state);
  else resetDraft();

  view.pop = transient.pop;
  transient.pop = '';
  // La saisie rapide d'un projet n'est pas redessinée pendant qu'on y tape (une synchro ne doit pas effacer le texte).
  const keepMain = route.tab === 'projets' && !route.sub && ae0 && ae0.id && (ae0.id === 'p-capture' || ae0.id === 'p-q');
  if (!keepMain) {
    main.innerHTML =
      route.tab === 'accueil' ? renderHome(state, d, view, getSyncStatus()) : route.tab === 'projets' ? renderProjects(state, Date.now()) : renderSoon(route.tab);
  }

  renderNav(route.tab);
  // Le formulaire d'une règle n'est pas réaffiché pendant la saisie (une synchro ne doit pas effacer ce qu'on tape).
  // (seulement si le sous-écran est déjà ouvert : sinon un formulaire resté en mémoire empêcherait de le rouvrir)
  const subOpen = document.getElementById('sub').classList.contains('open');
  const typing =
    subOpen &&
    ((route.sub === 'regle' && document.getElementById('rf-name')) ||
      (route.sub === 'saisie' && document.getElementById('cn-val')) ||
      (route.sub === 'routine' && ae && ae.matches && ae.matches('#sub input')) ||
      (route.sub === 'projet' && ae && ae.matches && ae.matches('#sub input, #sub textarea')));
  if (!typing) {
    setSub(route.sub ? subHtml(route.sub, state, d) : null);
    if (route.sub === 'projet') {
      const f = takeProjectFocus();
      if (f) setTimeout(() => { const i = document.getElementById(`pf-${f}`); if (i) i.focus(); }, 60);
    }
    if (route.sub === 'routine') {
      const j = takePendingFocus();
      if (j !== null) setTimeout(() => { const i = document.getElementById(`rt-add-${j}`); if (i) i.focus(); }, 30);
    }
    if (route.sub === 'saisie') setTimeout(() => { const i = document.getElementById('cn-val'); if (i) { i.focus(); i.select(); } }, 50);
  }
  shownDay = d.today;
}

// --- Clics : tout passe par data-act="..." ---
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const { act, arg, rule } = el.dataset;
  switch (act) {
    case 'tab':
      goTab(arg);
      main.scrollTop = 0;
      break;
    case 'drawer':
      setDrawer(arg === '1');
      break;
    case 'sub':
      setDrawer(false);
      openSub(arg);
      break;
    case 'back':
      flushProjectSave();
      closeSub();
      break;
    case 'gauge':
      actions.adjustGauge(rule, Number(arg));
      break;
    case 'quote':
      view.quoteOffset++;
      render();
      break;
    case 'color':
      actions.setColor(Number(arg));
      break;
    case 'dev-level': {
      const cur = derive(getState(), ranksData.ranks).level;
      actions.setDevLevel(arg === 'reset' ? null : Math.max(1, cur + Number(arg)));
      break;
    }
    case 'auth-mode':
      gate.mode = arg;
      gate.msg = '';
      gate.info = '';
      renderGate();
      break;
    case 'logout':
      signOutUser();
      break;
    case 'export': {
      const text = JSON.stringify(buildExport(getState()), null, 2);
      saveJsonFile(exportFileName(), text).then((r) => {
        if (r === 'downloaded') showToast('Sauvegarde téléchargée.');
        else if (r === 'shared') showToast('Sauvegarde prête.');
      });
      break;
    }
    case 'resync':
      showToast('Envoi en cours…');
      actions.resyncAll().then((ok) => {
        if (ok) clearSyncError();
        showToast(ok ? 'Tout est renvoyé et enregistré.' : 'Le renvoi a échoué : l’erreur persiste.');
      });
      break;
    case 'update':
      updateSW(true);
      setTimeout(() => location.reload(), 3000); // filet de sécurité si le rechargement automatique n'a pas lieu
      break;
    case 'reload':
      location.reload();
      break;
    case 'rule-toggle': {
      const r = getState().rules.find((x) => x.id === rule);
      if (!r) break;
      const res = actions.toggleRule(rule, !isActive(r));
      if (res.error) showToast(res.error);
      break;
    }
    case 'rule-edit':
      setEditing(rule);
      openSub('regle');
      break;
    case 'rule-new':
      setEditing(null);
      openSub('regle');
      break;
    case 'rule-save': {
      const name = document.getElementById('rf-name').value;
      const typeEl = document.querySelector('input[name="rf-type"]:checked');
      const gEl = document.querySelector('input[name="rf-group"]:checked');
      const group = document.getElementById('rf-newgroup').value.trim() || (gEl ? gEl.value : '');
      const id = getEditing();
      const res = id ? actions.editRule(id, { name, group }) : actions.addRule({ name, type: typeEl ? typeEl.value : 'check', group });
      if (res.error) showToast(res.error);
      else {
        closeSub();
        showToast('Règle enregistrée.');
      }
      break;
    }
    case 'rule-delete': {
      const id = getEditing();
      const r = getState().rules.find((x) => x.id === id);
      if (!r) break;
      if (!window.confirm(`Supprimer « ${r.name} » ?\n\nElle disparaît de la liste et de ses jours passés. Tes % passés ne changent pas. Impossible à annuler.`)) break;
      const res = actions.deleteRule(id);
      if (res.error) showToast(res.error);
      else {
        setEditing(null);
        closeSub();
        showToast('Règle supprimée.');
      }
      break;
    }
    case 'count':
      setCounting(rule);
      openSub('saisie');
      break;
    case 'cnt-save':
      saveCount();
      break;
    case 'cnt-clear':
      actions.setCount(getCounting(), null);
      closeSub();
      showToast('Chiffre effacé, règle non validée.');
      break;
    case 'routine':
      setRoutine(rule);
      openSub('routine');
      break;
    case 'todo':
      setTodo(rule, Number(el.dataset.j));
      openSub('todo');
      break;
    case 'rt-plus': {
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      const j = Number(el.dataset.j);
      if (toggleAdding(j)) setPendingFocus(j);
      render();
      break;
    }
    case 'rt-up':
    case 'rt-down':
    case 'rt-del': {
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      const j = Number(el.dataset.j);
      const i = Number(el.dataset.i);
      const id = getRoutineId();
      const res = act === 'rt-del' ? actions.removeRoutineStep(id, j, i) : actions.moveRoutineStep(id, j, i, act === 'rt-up' ? -1 : 1);
      if (res.error) showToast(res.error);
      break;
    }
    case 'rt-add':
      addRoutineStepFrom(Number(el.dataset.j));
      break;
    case 'daystart':
      actions.setDayStart(Number(arg));
      showToast(Number(arg) === 4 ? 'La journée change à 4 h.' : 'La journée change à minuit.');
      break;
    // ----- Projets -----
    case 'p-filter':
      pview.filter = arg;
      render();
      break;
    case 'p-cat':
      pview.cat = arg;
      render();
      break;
    case 'p-open':
      setEditingProject(el.dataset.id);
      openSub('projet');
      break;
    case 'p-pin':
    case 'pf-pin': {
      if (act === 'pf-pin') {
        flushProjectSave();
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      }
      const id = act === 'pf-pin' ? getEditingProject() : el.dataset.id;
      const res = actions.togglePin(id);
      if (res.error) showToast(res.error);
      break;
    }
    case 'p-next-done': {
      const id = el.dataset.id;
      actions.completeNext(id);
      showToast('Prochaine action faite ✓ Quelle est la suivante ?');
      setEditingProject(id);
      setProjectFocus('next');
      openSub('projet');
      break;
    }
    case 'p-capture':
      captureProject();
      break;
    case 'pf-step': {
      const r = document.getElementById('pf-pct');
      if (!r) break;
      r.value = Math.min(100, Math.max(0, Number(r.value) + Number(arg)));
      r.dispatchEvent(new Event('input', { bubbles: true }));
      break;
    }
    case 'pf-next-done': {
      const inp = document.getElementById('pf-next');
      if (!inp) break;
      inp.value = '';
      el.hidden = true;
      queueProjectSave(getEditingProject(), 'next', '');
      flushProjectSave();
      inp.focus();
      showToast('Prochaine action faite ✓');
      break;
    }
    case 'pf-archive':
    case 'pf-restore': {
      flushProjectSave();
      const res = actions.archiveProject(getEditingProject(), act === 'pf-archive');
      if (res.error) showToast(res.error);
      else {
        closeSub();
        showToast(act === 'pf-archive' ? 'Projet archivé.' : 'Projet restauré.');
      }
      break;
    }
    case 'pf-delete': {
      const p = getState().projects[getEditingProject()];
      if (!p) break;
      if (!window.confirm(`Supprimer « ${p.name} » définitivement ?\n\nImpossible à annuler. Pour le mettre de côté sans le perdre, utilise « Archiver ».`)) break;
      clearTimeout(pfTimer);
      pfPending = null;
      const res = actions.deleteProject(p.id);
      if (res.error) showToast(res.error);
      else {
        setEditingProject(null);
        closeSub();
        showToast('Projet supprimé.');
      }
      break;
    }
    case 'ex-on':
      if (window.confirm('Mettre cette journée de côté ?\n\nElle sera hors du % du mois et ne rapportera aucun XP. Tu pourras la remettre quand tu veux.')) actions.setExceptional(true);
      break;
    case 'ex-off':
      actions.setExceptional(false);
      break;
    case 'bg-save':
      if (saveDraft()) closeSub();
      break;
    case 'bg-reset':
      resetFit();
      render();
      break;
    case 'bg-remove':
      removeBackground();
      closeSub();
      break;
  }
});

// Enregistre le chiffre saisi (pompes, gainage…).
function saveCount() {
  const raw = document.getElementById('cn-val').value.trim();
  const v = Number(raw);
  if (raw === '' || !Number.isFinite(v) || v < 0 || v > MAX_COUNT) {
    showToast('Entre un nombre entre 0 et ' + MAX_COUNT + '.');
    return;
  }
  const res = actions.setCount(getCounting(), Math.round(v));
  if (res.error) showToast(res.error);
  else {
    closeSub();
    showToast(res.validated ? 'Règle validée !' : 'Chiffre noté.');
  }
}

// ----- Projets : enregistrement automatique des champs de la fiche d'un projet existant -----
let pfTimer = null;
let pfPending = null; // { id, patch }
function queueProjectSave(id, field, value) {
  if (!id) return;
  if (!pfPending || pfPending.id !== id) pfPending = { id, patch: {} };
  pfPending.patch[field] = value;
  clearTimeout(pfTimer);
  pfTimer = setTimeout(flushProjectSave, 500);
}
function flushProjectSave() {
  clearTimeout(pfTimer);
  if (!pfPending) return;
  const { id, patch } = pfPending;
  pfPending = null;
  quietRender = true; // pas de redessin pendant la saisie
  const res = actions.updateProject(id, patch);
  quietRender = false;
  if (res.error) {
    showToast(res.error);
    render(); // remet la valeur d'avant
  } else if ('icon' in patch || 'cat' in patch) refreshFormIcon(getState()); // pictogramme visible tout de suite, sans redessiner la fiche
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) flushProjectSave();
});
addEventListener('pagehide', flushProjectSave);

// Valeur d'un champ de la fiche projet (les pastilles sont des boutons radio ; une nouvelle catégorie tapée l'emporte).
function pfValue(field) {
  if (field === 'cat') {
    const typed = document.getElementById('pf-newcat').value.trim();
    if (typed) return typed;
    const c = document.querySelector('input[name="pf-cat"]:checked');
    return c ? c.value : '';
  }
  if (field === 'status') return (document.querySelector('input[name="pf-status"]:checked') || {}).value;
  if (field === 'icon') return (document.querySelector('input[name="pf-icon"]:checked') || {}).value ?? '';
  return document.getElementById('pf-' + field).value;
}

document.addEventListener('input', (e) => {
  const f = e.target.closest && e.target.closest('[data-pf]');
  if (f) {
    const field = f.dataset.pf === 'newcat' ? 'cat' : f.dataset.pf;
    if (field === 'pct') document.getElementById('pf-pctlabel').textContent = `${f.value} %`;
    if (field === 'next') {
      const ok = document.querySelector('[data-act="pf-next-done"]');
      if (ok) ok.hidden = !f.value.trim();
    }
    if (field === 'name' || field === 'next' || field === 'notes' || field === 'pct') queueProjectSave(getEditingProject(), field, f.value);
    else if (field === 'cat') queueProjectSave(getEditingProject(), 'cat', pfValue('cat')); // catégorie tapée : enregistrée aussi sans quitter le champ
    return;
  }
  if (e.target.id === 'p-q') {
    pview.q = e.target.value;
    document.getElementById('p-list').innerHTML = renderProjectList(getState(), Date.now());
  }
});

document.addEventListener('change', (e) => {
  const f = e.target.closest && e.target.closest('[data-pf]');
  if (!f || !getEditingProject()) return;
  const field = f.dataset.pf === 'newcat' ? 'cat' : f.dataset.pf;
  queueProjectSave(getEditingProject(), field, pfValue(field) ?? f.value);
  flushProjectSave();
});

// Ajout rapide d'un projet depuis la liste : il arrive dans le statut du filtre affiché, sinon « À trier ».
function captureProject() {
  const input = document.getElementById('p-capture');
  if (!input) return;
  const name = input.value;
  if (!name.trim()) {
    input.focus();
    return;
  }
  // Le projet arrive dans le statut du filtre affiché ; depuis « À relancer » ou « Archives », on revient sur « Tous » pour le voir.
  const status = PJ_STATUSES.slice(0, 4).includes(pview.filter) ? pview.filter : 'À trier';
  if (pview.filter === 'stale' || pview.filter === 'archives') pview.filter = 'all';
  pview.q = '';
  input.blur();
  const res = actions.addProject({ name, status });
  if (res.error) {
    showToast(res.error);
    return;
  }
  input.value = '';
  pview.justAdded = res.id; // mis en avant un instant dans la liste
  setTimeout(() => {
    if (pview.justAdded === res.id) pview.justAdded = null;
  }, 2500);
  showToast(`Ajouté dans « ${status} ». Touche-le pour le détailler.`, 4000);
  render();
  setTimeout(() => {
    const i = document.getElementById('p-capture');
    if (i) i.focus();
  }, 50);
}

// Fiche routine : ajoute l'étape tapée dans le champ « Ajouter » du passage j.
function addRoutineStepFrom(j) {
  const input = document.getElementById(`rt-add-${j}`);
  if (!input) return;
  if (!input.value.trim()) {
    input.focus();
    return;
  }
  const text = input.value;
  input.blur();
  setPendingFocus(j);
  const res = actions.addRoutineStep(getRoutineId(), j, text);
  if (res.error) {
    setPendingFocus(null);
    showToast(res.error);
  }
}

// Une étape modifiée à la main s'enregistre quand on quitte le champ (sans redessiner l'écran).
document.addEventListener('change', (e) => {
  const inp = e.target.closest && e.target.closest('[data-rt="edit"]');
  if (!inp) return;
  quietRender = true;
  const res = actions.editRoutineStep(getRoutineId(), Number(inp.dataset.j), Number(inp.dataset.i), inp.value);
  quietRender = false;
  if (res.error) {
    showToast(res.error);
    render(); // remet l'ancien texte
  }
});

// Touche Entrée : dans « Ajouter » elle ajoute l'étape ; dans une étape elle valide la modification.
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || !e.target) return;
  if (e.target.id === 'p-capture') {
    e.preventDefault();
    captureProject();
    return;
  }
  if (e.target.dataset && (e.target.dataset.pf === 'name' || e.target.dataset.pf === 'next') && getEditingProject()) {
    e.preventDefault();
    e.target.blur();
    return;
  }
  if (!e.target.dataset) return;
  if (e.target.dataset.rt === 'add') {
    e.preventDefault();
    addRoutineStepFrom(Number(e.target.dataset.j));
  } else if (e.target.dataset.rt === 'edit') {
    e.preventDefault();
    e.target.blur();
  }
});

// Touche Entrée dans le champ du chiffre : enregistre.
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target && e.target.id === 'cn-val') {
    e.preventDefault();
    saveCount();
  }
});

// Choix d'une photo pour le fond d'accueil (l'enregistrement se fait avec « Enregistrer »).
document.addEventListener('change', async (e) => {
  const input = e.target.closest('[data-bgfile]');
  if (!input || !input.files[0]) return;
  try {
    await chooseFile(input.files[0]);
  } catch (err) {
    console.warn(err);
  }
  input.value = '';
  render();
});

// Glisser / pincer / zoomer dans l'écran de réglage du fond.
bindBackgroundEditor(document.getElementById('sub'));

// Couleur libre : l'aperçu suit le curseur ou le code en direct ; l'enregistrement (donc l'envoi à Firestore) se fait au relâchement.
function previewHue(hue, fromHex) {
  document.documentElement.style.setProperty('--h', String(hue));
  const sw = document.querySelector('[data-hueswatch]');
  if (sw) sw.style.background = orbBg(hue);
  const sl = document.querySelector('[data-hue]');
  if (sl && Number(sl.value) !== hue) sl.value = hue;
  const hx = document.querySelector('[data-hex]');
  if (hx && !fromHex) hx.value = hueToHex(hue);
}
document.addEventListener('input', (e) => {
  const sl = e.target.closest('[data-hue]');
  if (sl) previewHue(Number(sl.value), false);
  const hx = e.target.closest('[data-hex]');
  if (hx) {
    const r = hexToHue(hx.value);
    if (r) previewHue(r.hue, true);
  }
});
document.addEventListener('change', (e) => {
  const sl = e.target.closest('[data-hue]');
  if (sl) {
    actions.setCustomHue(Number(sl.value));
    return;
  }
  const hx = e.target.closest('[data-hex]');
  if (!hx) return;
  const r = hexToHue(hx.value);
  if (!r) {
    showToast('Code invalide (exemple : #4da3ff). Un gris n’a pas de teinte.');
    render(); // remet la couleur d'avant
    return;
  }
  actions.setCustomHue(r.hue);
});

// Appui long sur une règle.
initHold(main, (id, j, wasDone) => actions.setCheck(id, j, !wasDone));
// To-do d'une fiche (skincare) : même appui long de 2 s, étape par étape.
initHold(document.getElementById('sub'), (stepId, j, wasDone) => {
  const t = getTodo();
  const res = actions.toggleRoutineStep(t.ruleId, j, stepId, !wasDone);
  if (res.error) showToast(res.error);
  else if (res.fraction === 1) {
    const rule = getState().rules.find((r) => r.id === t.ruleId);
    showToast(`${rule ? rule.labels[j] : 'Routine'} terminé !`);
  }
});

subscribe(render);
onChange(render);
subscribeSync(render); // l'affichage suit l'état de la synchronisation

// Import d'une sauvegarde : on vérifie le fichier, on demande confirmation, puis on importe.
document.addEventListener('change', async (e) => {
  const input = e.target.closest('[data-importfile]');
  if (!input || !input.files[0]) return;
  const file = input.files[0];
  input.value = '';
  const res = parseExport(await file.text());
  if (!res.ok) {
    window.alert(res.error);
    return;
  }
  const s = res.dayCount > 1 ? 's' : '';
  const ok = window.confirm(
    `Importer ${res.dayCount} jour${s}, ${res.ruleCount} règle${res.ruleCount > 1 ? 's' : ''} et ${res.projectCount} projet${res.projectCount > 1 ? 's' : ''} ?\n\nLes jours du fichier remplacent ceux de même date. Tes règles, ta couleur et ton fond seront remplacés par ceux du fichier.`,
  );
  if (!ok) return;
  actions.importData(res.data);
  showToast('Sauvegarde importée.');
});

// Mise à jour de l'appli : on prévient quand une nouvelle version est prête, et on la cherche régulièrement.
const updateSW = registerSW({
  onNeedRefresh() {
    // Seulement si la page est déjà gérée par l'appli installée ; sinon la nouvelle version s'active toute seule.
    if (navigator.serviceWorker && navigator.serviceWorker.controller) setUpdateBar(true);
  },
  onRegisteredSW(_url, reg) {
    if (!reg) return;
    const check = () => reg.update().catch(() => {});
    setInterval(check, 60 * 60 * 1000);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) check();
    });
  },
});

// --- Compte (Firebase) ---
let sync = null;
let stopListening = null;
let currentUid = null;

function startSession(user) {
  if (currentUid === user.uid) return;
  currentUid = user.uid;
  ready = false;
  gate.view = 'loading';
  renderGate();
  sync = createSync({ db, fs: { doc, collection, onSnapshot, setDoc, deleteDoc, writeBatch }, importedFlag: `vantanyx:legacy-imported:${projectId}` });
  startRemote(sync.backend(user.uid), { email: user.email, uid: user.uid });
  stopListening = sync.listen(user.uid, {
    pseudo: () => takePendingPseudo() || user.displayName || (user.email || '').split('@')[0] || 'Nyxe',
    onReady() {
      ready = true;
      actions.migrateRules();
      gate.view = null;
      renderGate();
      render();
    },
    onError(err) {
      console.warn(err);
      gate.view = 'error';
      gate.msg =
        err && err.code === 'schema-too-new'
          ? 'Tes données ont été enregistrées par une version plus récente de l’appli. Ferme complètement l’appli puis rouvre-la pour la mettre à jour.'
          : err && err.code === 'permission-denied'
          ? 'Accès refusé à tes données (permission-denied). Les règles de sécurité Firestore ne sont sans doute pas publiées sur ce projet.'
          : `Impossible de charger tes données${err && err.code ? ` (${err.code})` : ''}. Vérifie ta connexion.`;
      renderGate();
    },
  });
}

function endSession() {
  if (stopListening) stopListening();
  stopListening = null;
  sync = null;
  currentUid = null;
  ready = false;
  stopRemote();
  resetSyncStatus();
  resetDraft();
  gate.view = 'auth';
  gate.mode = 'login';
  gate.msg = '';
  gate.info = '';
  renderGate();
}

// Envoi des formulaires de connexion / inscription / mot de passe oublié.
document.addEventListener('submit', async (e) => {
  const form = e.target.closest('[data-authform]');
  if (!form) return;
  e.preventDefault();
  if (gate.busy) return;
  const fd = new FormData(form);
  gate.email = String(fd.get('email') || '').trim();
  gate.pseudo = String(fd.get('pseudo') || '').trim();
  const password = String(fd.get('password') || '');
  gate.busy = true;
  gate.msg = '';
  gate.info = '';
  renderGate();
  try {
    if (gate.mode === 'login') await signIn(gate.email, password);
    else if (gate.mode === 'signup') await signUp(gate.pseudo || gate.email.split('@')[0], gate.email, password);
    else {
      await resetPassword(gate.email);
      gate.info = 'Si un compte existe avec cet e-mail, un lien vient d’être envoyé. Pense à regarder les spams.';
    }
  } catch (err) {
    gate.msg = authErrorMessage(err);
  }
  gate.busy = false;
  renderGate();
});

if (firebaseEnabled) {
  gate.view = 'loading';
  renderGate();
  watchAuth((user) => (user ? startSession(user) : endSession()));
}

// Si on passe minuit pendant que l'appli est ouverte, on repart sur un nouveau jour.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) render();
});
setInterval(() => {
  const d = derive(getState(), ranksData.ranks);
  if (d.today !== shownDay) render();
}, 60000);

if (!firebaseEnabled) actions.migrateRules();
render();
