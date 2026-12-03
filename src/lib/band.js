// The dark city photo at the top of a page ends right below the page title, so nothing else ever sits on it.
// - The titles above the first card (page title, Back link, cleaning step title) get the class "on-band" (white text).
// - If the first card comes straight after the title, the photo runs a little under that card; otherwise it stops just below the title.
const HEAD = '.page-head, .back, .step-head';
const BLOCK = '.card, .hero, .sk-card, .ok, .err';
const shown = el => el.getClientRects().length > 0;

export function fitBand() {
  const shell = document.querySelector('.shell');
  const deco = shell?.querySelector('.deco'), page = shell?.querySelector('.page');
  if (!deco || !page) return;
  let first = Infinity;
  for (const b of page.querySelectorAll(BLOCK)) if (shown(b)) { first = Math.min(first, b.getBoundingClientRect().top); }
  let end = 0;
  for (const h of page.querySelectorAll(HEAD)) {
    const r = h.getBoundingClientRect();
    const on = shown(h) && r.top < first && !h.parentElement.closest(BLOCK);
    h.classList.toggle('on-band', on);
    if (on) end = Math.max(end, r.bottom);
  }
  const top = deco.getBoundingClientRect().top;
  let bottom;
  if (first !== Infinity && (!end || first - end <= 32)) bottom = first + 44;   // a card right below the title: run under it
  else bottom = (end || page.getBoundingClientRect().top) + 22;                 // something else follows: stop below the title
  deco.style.height = Math.max(96, Math.round(bottom - top)) + 'px';
}

// Re-fit when the page content changes (route change, data loaded, window resized)
export function watchBand(root) {
  let raf = 0, t = 0;
  const run = () => {
    cancelAnimationFrame(raf); clearTimeout(t);
    raf = requestAnimationFrame(fitBand);
    t = setTimeout(fitBand, 480);   // again once cards have finished rising in
  };
  const mo = new MutationObserver(run);
  mo.observe(root, { childList: true, subtree: true, characterData: true });
  window.addEventListener('resize', run);
  run();
  return () => { mo.disconnect(); window.removeEventListener('resize', run); cancelAnimationFrame(raf); clearTimeout(t); };
}
