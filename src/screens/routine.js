// Fiche routine (skincare).
//  - renderRoutine : la GESTION de la fiche (Réglages) : ajouter, modifier, réordonner, retirer les étapes.
//  - renderTodo    : la to-do du jour (accueil, en touchant Matin ou Soir) : non modifiable, on coche en maintenant 2 s.
import { esc } from '../ui/html.js';
import { icons } from '../ui/icons.js';
import { todayKey } from '../logic/dates.js';
import { getRoutine, checkedIds, stepFraction, MAX_STEPS, STEP_MAX } from '../logic/routine.js';

// ---------- gestion de la fiche (Réglages) ----------
let current = null;
let adding = null; // passage dont le champ « ajouter » est ouvert
export const setRoutine = (id) => {
  current = id;
  adding = null;
};
export const getRoutineId = () => current;
export function toggleAdding(j) {
  adding = adding === j ? null : j;
  return adding === j;
}

// Après un ajout, on remet le curseur dans le champ pour enchaîner les étapes.
let pendingFocus = null;
export const setPendingFocus = (j) => {
  pendingFocus = j;
};
export const takePendingFocus = () => {
  const j = pendingFocus;
  pendingFocus = null;
  return j;
};

const firstPair = (state) => state.rules.find((r) => r.type === 'pair');

export function renderRoutine(state) {
  // Si l'écran est rouvert sans contexte (rechargement de la page), on retombe sur la première règle « matin et soir ».
  const rule = state.rules.find((r) => r.id === current && r.type === 'pair') || firstPair(state);
  if (rule) current = rule.id;
  if (!rule) return `<div class="top"><button class="back" data-act="back">‹ Retour</button></div><div class="pad"><div class="glass card soon"><b>Fiche introuvable</b></div></div>`;
  const lists = getRoutine(rule);
  const sections = rule.labels
    .map((label, j) => {
      const n = lists[j].length;
      const rows = lists[j]
        .map(
          (s, i) => `<div class="rt-row">
          <input class="rt-in" data-rt="edit" data-j="${j}" data-i="${i}" value="${esc(s.t)}" maxlength="${STEP_MAX}" aria-label="Étape ${i + 1}" autocomplete="off">
          <button class="rt-b" data-act="rt-up" data-j="${j}" data-i="${i}" aria-label="Monter"${i === 0 ? ' disabled' : ''}>↑</button>
          <button class="rt-b" data-act="rt-down" data-j="${j}" data-i="${i}" aria-label="Descendre"${i === n - 1 ? ' disabled' : ''}>↓</button>
          <button class="rt-b del" data-act="rt-del" data-j="${j}" data-i="${i}" aria-label="Retirer l’étape ${i + 1}">✕</button>
        </div>`,
        )
        .join('');
      const addRow =
        adding === j
          ? `<div class="rt-add"><input class="rt-in" id="rt-add-${j}" data-rt="add" data-j="${j}" placeholder="Nouvelle étape, puis Entrée" maxlength="${STEP_MAX}" enterkeyhint="done" autocomplete="off"></div>`
          : '';
      return `<div class="glass card rt">
        <div class="row"><b class="rt-h">${icons[j ? 'moon' : 'sun']}${esc(label)}</b>
          <button class="rt-plus${adding === j ? ' on' : ''}" data-act="rt-plus" data-j="${j}" aria-label="Ajouter une étape ${esc(label)}"${n >= MAX_STEPS ? ' disabled' : ''}>+</button></div>
        ${rows}${addRow}
        ${!rows && adding !== j ? '<div class="mu rt-empty">Aucune étape. Touche + pour en ajouter.</div>' : ''}
      </div>`;
    })
    .join('');
  return `<div class="top"><button class="back" data-act="back">‹ Retour</button></div>
    <div class="pad">
      <h2 style="margin-bottom:6px">Fiche ${esc(rule.name)}</h2>
      <p class="mu" style="margin-bottom:14px">Les étapes de ta routine. Sur l’accueil, toucher Matin ou Soir ouvre cette liste en to-do. Touche une étape pour la modifier ; ↑ ↓ pour changer l’ordre.</p>
      ${sections}
    </div>`;
}

// ---------- to-do du jour (accueil) ----------
let todo = { ruleId: null, j: 0 };
export const setTodo = (ruleId, j) => {
  todo = { ruleId, j };
};
export const getTodo = () => todo;

export function renderTodo(state) {
  const rule = state.rules.find((r) => r.id === todo.ruleId && r.type === 'pair') || firstPair(state);
  if (!rule) return `<div class="top"><button class="back" data-act="back">‹ Retour</button></div><div class="pad"><div class="glass card soon"><b>Introuvable</b></div></div>`;
  todo.ruleId = rule.id;
  const j = todo.j === 1 ? 1 : 0;
  const steps = getRoutine(rule)[j];
  const day = state.days[todayKey()] || {};
  const ids = new Set(checkedIds(day, rule.id, j));
  const frac = stepFraction(steps, ids) || 0;
  const label = rule.labels[j];
  const rows = steps
    .map((s) => {
      const done = ids.has(s.id);
      return `<div class="rule glass${done ? ' done' : ''}" data-hold="${esc(s.id)}" data-j="${j}" data-done="${done ? 1 : 0}" style="--f:${done ? 1 : 0}">
        <div class="t"><b>${esc(s.t)}</b></div><div class="ck">${icons.ok}</div></div>`;
    })
    .join('');
  return `<div class="top"><button class="back" data-act="back">‹ Retour</button></div>
    <div class="pad">
      <h2 style="margin-bottom:10px">${esc(rule.name)} · ${esc(label)}</h2>
      <div class="bar" style="margin-bottom:14px"><i style="width:${Math.round(frac * 100)}%"></i></div>
      ${
        steps.length
          ? `<div class="hint" style="margin:0 4px 10px">Maintiens une étape 2 secondes pour la valider.</div>${rows}`
          : '<div class="glass card soon"><b>Aucune étape</b><div class="mu" style="margin-top:4px">Ajoute-les dans Réglages → Fiche ' + esc(rule.name) + '.</div></div>'
      }
    </div>`;
}
