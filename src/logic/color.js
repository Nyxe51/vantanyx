// Couleur libre : l'appli est teintée par une TEINTE (0 à 359°) ; la saturation suit le % du jour (voir theme.js).
// Un code « #rrggbb » est donc converti en teinte : on garde la couleur de base, pas son intensité.
export const CUSTOM_COLOR_LEVEL = 100; // niveau à partir duquel la couleur libre est débloquée (rang Diamant)
export const DEFAULT_CUSTOM_HUE = 200;

const HEX = /^#?([0-9a-f]{6})$/i;
export const isHue = (h) => Number.isInteger(h) && h >= 0 && h <= 359;

// « #4da3ff » → { hue, sat } ; null si le code est invalide ou si la couleur est un gris (pas de teinte).
export function hexToHue(hex) {
  const m = HEX.exec(String(hex).trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  const l = (max + min) / 2;
  const sat = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (sat < 0.08) return null;
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = Math.round(h * 60);
  return { hue: ((h % 360) + 360) % 360, sat };
}

// Teinte → code « #rrggbb » de la couleur affichée (saturation 70 %, luminosité 58 %, comme les pastilles de rang).
export function hueToHex(h, s = 0.7, l = 0.58) {
  const a = s * Math.min(l, 1 - l);
  const f = (n) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return '#' + [f(0), f(8), f(4)].map((v) => v.toString(16).padStart(2, '0')).join('');
}
