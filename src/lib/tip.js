// Pastille de couleur à placer devant une ligne d'infobulle : reprend la couleur de la légende.
// Usage : `${sw(couleur)}Libellé : valeur`. Avec ring = true : rond vide (contour seul), comme dans certaines légendes.
// Le style .sw est défini dans Base.astro.
export const sw = (c, ring = false) => ring
  ? `<i class="sw" style="background:transparent;box-shadow:inset 0 0 0 2px ${c}"></i>`
  : `<i class="sw" style="background:${c}"></i>`;

// Version DOM, pour les infobulles construites en JavaScript (cartes) : renvoie la pastille, ou null si la couleur n'est pas une vraie couleur.
export const swEl = c => {
  if (!c || /^(none|url|transparent)/.test(c)) return null;
  const i = document.createElement('i');
  i.className = 'sw'; i.style.background = c;
  return i;
};
// Couleur de remplissage actuelle d'un élément SVG (celle que l'on voit sur la carte).
export const remplissage = el => getComputedStyle(el).fill;
