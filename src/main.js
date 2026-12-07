import { createApp } from 'vue';
import App from './App.vue';
import router from './router.js';
import './app.css';
import { imgLoad } from './lib/imgload.js';
import { restoreScroll, isSending, isUnsavable } from './lib/drafts.js';

createApp(App).use(router).directive('img-load', imgLoad).mount('#app');

router.isReady().then(restoreScroll);   // after a reload: back to the same place

// PWA: the service worker keeps the app's own files so it opens offline. A new version waits for "Reload" on the bar, or goes in
// by itself when the person comes back after a minute or more away. Never while something is being sent; what they were filling
// in is kept as a draft (lib/drafts.js), and a screen a draft cannot bring back is left alone.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').then(reg => {
      let waiting = null, hiddenAt = 0;
      const show = w => { waiting = w; window.dispatchEvent(new CustomEvent('wb-update', { detail: w })); };
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
        if (waiting && hiddenAt && Date.now() - hiddenAt >= 60000 && !isSending() && !isUnsavable()) waiting.postMessage('skipWaiting');
      });
      if (reg.waiting && navigator.serviceWorker.controller) show(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) show(w); });
      });
    }).catch(() => {});
    let reloaded = false;
    // The new version has taken over (here or in another tab): reload as soon as nothing would be lost
    let asked = false;
    window.addEventListener('wb-reload', () => { asked = true; });
    const reloadWhenSafe = () => { if (isSending() || (!asked && isUnsavable())) return setTimeout(reloadWhenSafe, 3000); location.reload(); };
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded) { reloaded = true; reloadWhenSafe(); } });
  });
}
