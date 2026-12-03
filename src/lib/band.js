// The city photo at the top of a page is half the screen tall; its lower half fades into the page (app.css .deco).
// The titles above the first card (page title, Back link, cleaning step title) sit on its dark part: they get the class
// "on-band" (white text). Labels further down that can sit on the photo use a light card (.glass-head, .toolbar.glass, .group-chip).
const HEAD = '.page-head, .back, .step-head';
const BLOCK = '.card, .hero, .sk-card, .ok, .err';
const shown = el => el.getClientRects().length > 0;

export function fitBand() {
  const shell = document.querySelector('.shell');
  const page = shell?.querySelector('.page'), deco = shell?.querySelector('.deco');
  if (!page) return;
  const photoEnd = deco ? deco.getBoundingClientRect().bottom - 40 : 0;
  let first = Infinity;
  for (const b of page.querySelectorAll(BLOCK)) if (shown(b)) { first = Math.min(first, b.getBoundingClientRect().top); }
  for (const h of page.querySelectorAll(HEAD)) {
    const r = h.getBoundingClientRect();
    const on = shown(h) && r.top < first && !h.parentElement.closest(BLOCK);
    h.classList.toggle('on-band', on);
    // a heading further down that still sits on the fading photo (e.g. a cleaning step under the last cleaning): a light card behind it
    h.classList.toggle('glassy', !on && shown(h) && h.classList.contains('step-head') && r.top < photoEnd);
  }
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
