// The bar on upload buttons: a steady (made-up) count up to 95% over 5 seconds, then 100% once everything is sent. The real upload is
// often too quick or reports nothing, so every upload button shows this same one.
export function fakeProgress(set) {
  const t0 = Date.now();
  set(0);
  const timer = setInterval(() => set(Math.min(95, Math.floor((Date.now() - t0) * 95 / 5000))), 100);
  return {
    stop: () => clearInterval(timer),
    done: () => { clearInterval(timer); set(100); return new Promise(r => setTimeout(r, 300)); }
  };
}
