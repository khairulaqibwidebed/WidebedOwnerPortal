// Live data (Dec 2026): pages stay in step with the PMS while they are open, without the browser ever talking to the PMS.
// The portal's server reads the PMS on each request, so "live" here means: ask again quietly and redraw only what changed.
//   - every 10 seconds while the portal is on screen (nothing while the phone is locked or the tab is hidden);
//   - straight away when you come back to the portal (after 10 seconds away) or the connection comes back.
// lib/api.js (owners) and lib/stay.js (tenants) bump `live.v` when an answer differs from what is on screen; pages watch it
// and reload quietly (no loading shapes). Near-live (Dec 2026): a change in the PMS shows within about 15 seconds (the server keeps
// bookings, repairs, stays and cleanings 5 s; units and statements, which rarely change, 60 s). Pages that need more than the
// shared lists (a repair, tenant Cleaning) watch `live.at`, which moves after every check.
import { reactive } from 'vue';

// v: bumped when an answer changed; at: when the last check finished; busy: a check is running now (LiveMark.vue shows it)
export const live = reactive({ v: 0, at: 0, busy: false });
export const bump = () => { live.v++; };

const EVERY = 10 * 1000, BACK = 10 * 1000;
let job = null, timer = 0, last = 0, running = false;

async function tick(force = false) {
  if (!job || running || document.visibilityState !== 'visible' || !navigator.onLine) return;
  if (!force && Date.now() - last < EVERY - 1000) return;
  running = true; last = Date.now(); live.busy = true;
  try { await job(); live.at = Date.now(); } catch { /* offline or server busy: try again next time */ } finally { running = false; live.busy = false; }
}
// fn: refreshes what this person's pages show (owner or tenant). One at a time; a second call replaces the first.
export function startLive(fn) { job = fn; last = Date.now(); clearInterval(timer); timer = setInterval(() => tick(), EVERY); }
export function stopLive(fn) { if (!fn || job === fn) { job = null; clearInterval(timer); } }

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') tick(Date.now() - last > BACK); });
  window.addEventListener('online', () => tick(true));
}
