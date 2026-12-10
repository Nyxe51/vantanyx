import { CUSTOM_COLOR_LEVEL, isHue } from './color.js';
import { todayKey } from './dates.js';
import { dayPercent, rulesDone, activeRules } from './rules.js';
import { levelProgress, xpAt } from './xp.js';
import { rankIndexForLevel } from './ranks.js';
import { totalXp, monthPercent } from './stats.js';
import { countRecords } from './counts.js';

// Tout ce qu'on affiche, calculé à partir de l'état (une seule source de vérité).
export function derive(state, ranks) {
  const today = todayKey();
  const day = state.days[today] || { v: {}, ex: false };
  const pct = dayPercent(state.rules, day.v);
  const ex = !!day.ex; // journée mise de côté : hors du % du mois, ne rapporte ni ne coûte d'XP
  const xpToday = ex ? 0 : pct;
  const xp = totalXp(state.days, today) + xpToday;
  let lp = levelProgress(xp);
  // Mode test (temporaire) : force un niveau pour voir les rangs et les couleurs sans attendre des mois.
  const forced = state.dev && state.dev.level;
  if (forced) {
    const needed = xpAt(forced + 1) - xpAt(forced);
    lp = { level: forced, into: Math.round(needed / 2), needed, ratio: 0.5 };
  }
  const rankIdx = rankIndexForLevel(lp.level, ranks);
  const colorIdx = Math.min(state.ui.colorIndex || 0, rankIdx);
  // Couleur libre : active seulement si choisie ET débloquée (niveau suffisant).
  const customUnlocked = lp.level >= CUSTOM_COLOR_LEVEL;
  const customActive = customUnlocked && state.ui.colorCustom === true && isHue(state.ui.customHue);
  return {
    today,
    values: day.v,
    records: countRecords(state.days, state.rules),
    pct,
    ex,
    xpToday,
    done: rulesDone(state.rules, day.v),
    total: activeRules(state.rules).length,
    xp,
    level: lp.level,
    levelRatio: lp.ratio,
    levelInto: lp.into,
    levelNeeded: lp.needed,
    forced: !!forced,
    rankIdx,
    rank: ranks[rankIdx],
    hue: customActive ? state.ui.customHue : ranks[colorIdx].hue,
    customUnlocked,
    customActive,
    month: monthPercent(state.days, today, pct),
  };
}
