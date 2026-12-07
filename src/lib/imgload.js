// v-img-load (Dec 2026): a photo from the server shows a loading animation in its frame until it arrives, then fades in.
// The <img> gets .img-ld while it loads (hidden) and its frame gets .img-wait (app.css draws the pulse, or a turning ring in
// the full-screen viewer). A photo already in the browser's cache just appears. A broken photo stops the animation too.
function watch(img) {
  const box = img.parentElement;
  const done = () => { img.classList.remove('img-ld'); box?.classList.remove('img-wait'); };
  img.onload = img.onerror = done;
  if (img.complete && img.naturalWidth) return done();
  img.classList.add('img-ld'); box?.classList.add('img-wait');
}
export const imgLoad = {
  mounted(el) { el._src = el.getAttribute('src'); watch(el); },
  updated(el) { const s = el.getAttribute('src'); if (s !== el._src) { el._src = s; watch(el); } },
  beforeUnmount(el) { el.onload = el.onerror = null; el.parentElement?.classList.remove('img-wait'); }
};
