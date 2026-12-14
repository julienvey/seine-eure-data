// Surbrillance uniforme : l'élément survolé est remonté au-dessus de ses voisins
// (sinon leurs contours blancs recouvrent une partie de sa bordure) et reçoit la classe .survol.
export function survol(svg, sel) {
  let actif = null;
  const set = p => {
    if (p === actif) return;
    actif?.classList.remove('survol');
    actif = p;
    if (!p) return;
    p.classList.add('survol');
    const a = p.parentNode.tagName === 'a' ? p.parentNode : p;
    a.parentNode.append(a);
  };
  svg.addEventListener('mouseover', e => set(e.target.closest(sel)));
  svg.addEventListener('mouseleave', () => set(null));
}
