// Sélecteur commun du site : un groupe de boutons .seg dont un seul est enfoncé (aria-pressed).
// Chaque bouton porte sa valeur dans data-v. Utilisé à la place des menus déroulants natifs.
export function segment(el, onChange) {
  const btns = () => [...el.querySelectorAll('button[data-v]')];
  const api = {
    get value() { return btns().find(b => b.getAttribute('aria-pressed') === 'true')?.dataset.v; },
    set value(v) { btns().forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === v))); },
    // Affiche ou masque une option (et la dé-sélectionne si besoin).
    montrer(v, ok) { const b = btns().find(x => x.dataset.v === v); if (b) b.hidden = !ok; },
    options: () => btns().filter(b => !b.hidden).map(b => b.dataset.v),
  };
  el.addEventListener('click', e => {
    const b = e.target.closest('button[data-v]');
    if (!b || b.disabled || b.hidden || b.getAttribute('aria-pressed') === 'true') return;
    api.value = b.dataset.v;
    onChange?.(b.dataset.v);
  });
  return api;
}
