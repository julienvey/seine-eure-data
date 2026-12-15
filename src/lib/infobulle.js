// Infobulles des cartes et graphiques : un conteneur .box-rel contient un <div class="tip"> et des éléments à data-tip.
// tipDe(el, e, box) peut renvoyer un autre HTML (par exemple selon l'endroit exact du pointeur) ; null garde le data-tip de l'élément.
export function infobulles(tipDe) {
  for (const box of document.querySelectorAll('.box-rel')) {
    const tip = box.querySelector(':scope > .tip');
    if (!tip) continue;
    const montre = (el, e) => {
      const html = tipDe?.(el, e, box) ?? el.dataset.tip;
      if (!html) { tip.style.opacity = '0'; return; }
      tip.innerHTML = html; tip.style.opacity = '1';
      // La bulle se resserre quand elle est collée au bord droit : on la remet à gauche avant de mesurer sa vraie largeur.
      tip.style.left = '0px';
      const r = box.getBoundingClientRect();
      const x = (e.clientX ?? el.getBoundingClientRect().left) - r.left, y = (e.clientY ?? el.getBoundingClientRect().top) - r.top;
      const w = tip.offsetWidth;
      tip.style.left = Math.max(0, Math.min(r.width - w, x + 14)) + 'px';
      tip.style.top = Math.max(0, y - tip.offsetHeight - 12) + 'px';
    };
    box.addEventListener('pointermove', e => { const el = e.target.closest('[data-tip]'); if (el && box.contains(el) && !el.closest('[hidden]')) montre(el, e); else tip.style.opacity = '0'; });
    box.addEventListener('pointerleave', () => { tip.style.opacity = '0'; });
  }
}
