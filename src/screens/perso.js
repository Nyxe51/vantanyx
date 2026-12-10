// Personnalisation : fond de l'accueil et couleur de l'appli (couleurs de rang + couleur libre débloquée au niveau 100).
import { esc } from '../ui/html.js';
import { icons } from '../ui/icons.js';
import ranksData from '../data/ranks.json';
import { CUSTOM_COLOR_LEVEL, DEFAULT_CUSTOM_HUE, isHue, hueToHex } from '../logic/color.js';

const RANKS = ranksData.ranks;
export const orbBg = (hue) => `radial-gradient(circle at 35% 30%, #fff, hsl(${hue} 75% 58%) 42%, hsl(${hue} 70% 16%))`;

export function renderPerso(state, d) {
  const chosen = Math.min(state.ui.colorIndex || 0, d.rankIdx);
  const orbs = RANKS.map((r, i) => {
    const ok = i <= d.rankIdx;
    const on = ok && i === chosen && !d.customActive;
    return `<div class="glass card orbcard${on ? ' on-b' : ''}${ok ? '' : ' off'}" ${ok ? `data-act="color" data-arg="${i}"` : ''}>
      <div class="orb" style="background:${ok ? orbBg(r.hue) : '#15181d'}">${ok ? '' : icons.lock}</div>
      <b class="u" style="font-size:13px">${esc(r.name)}</b>
      <div class="mu">${ok ? (on ? 'Active' : 'Débloquée') : `Niveau ${r.minLevel}`}</div></div>`;
  }).join('');

  const hue = isHue(state.ui.customHue) ? state.ui.customHue : DEFAULT_CUSTOM_HUE;
  const free = d.customUnlocked
    ? `<div class="glass card free${d.customActive ? ' on-b' : ''}">
        <div class="row" style="margin-bottom:4px">
          <div><b>Couleur libre</b><div class="mu">${d.customActive ? 'Active' : 'Bouge le curseur ou entre un code pour l’activer'}</div></div>
          <div class="orb free-orb" data-hueswatch style="background:${orbBg(hue)}"></div>
        </div>
        <input class="hue-range" type="range" min="0" max="359" step="1" value="${hue}" data-hue aria-label="Teinte">
        <div class="row">
          <label class="mu" for="free-hex">Code couleur</label>
          <input class="in free-hex" id="free-hex" data-hex value="${hueToHex(hue)}" maxlength="7" autocomplete="off" autocapitalize="none" spellcheck="false" aria-label="Code couleur, par exemple #4da3ff">
        </div>
        <div class="mu">L’appli garde la teinte de ta couleur ; son intensité suit ton % du jour.</div>
      </div>`
    : `<div class="glass card free off">
        <div class="row"><div><b>Couleur libre</b><div class="mu">Se débloque au niveau ${CUSTOM_COLOR_LEVEL} (rang Diamant) · tu es niveau ${d.level}</div></div>
        <div class="orb free-orb locked">${icons.lock}</div></div>
      </div>`;

  return `<div class="top"><button class="back" data-act="back">‹ Retour</button></div>
    <div class="pad">
      <h2 style="margin-bottom:12px">Personnalisation</h2>
      <div class="glass card row link" data-act="sub" data-arg="fond">
        <div><b>Fond de l’accueil</b><div class="mu">${state.ui.bg ? 'Photo personnalisée' : 'Image par défaut'}</div></div>
        <span class="mu">›</span>
      </div>
      <h3 style="margin-top:16px">Couleur de l’appli</h3>
      <p class="mu" style="margin:0 4px 12px">Chaque rang atteint débloque sa couleur. Elle teinte toute l’appli ; son intensité suit ton % du jour.</p>
      <div class="g2">${orbs}</div>
      ${free}
    </div>`;
}
