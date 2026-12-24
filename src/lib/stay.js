// The tenant's stay (api/tenant.js action 'stay'), shared by My stay, My account and the letter in the header.
// Kept in this browser tab so pages open straight away: younger than 10 seconds it is used as it is (near-live); up to 30 minutes old it is
// shown straight away and fetched again quietly. Cleared on sign-in and sign-out (clearStay). The door passcode is never kept.
import { reactive } from 'vue';
import { tcall, syncPick } from '@/lib/tenant.js';
import { bump } from '@/lib/live.js';

const KEY = 'wb-stay', FRESH = 10 * 1000, STALE = 30 * 60 * 1000;
export const stay = reactive({ s: null, at: 0 });
// a copy kept after a reload has no door passcode (_restored): My stay fetches the stay again before showing the door card
try { const k = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (k && Date.now() - k.at < STALE) { stay.s = { ...k.s, _restored: true }; stay.at = k.at; } } catch { /* ignore */ }

let pending = null;
function fetchStay() {
  if (!pending) pending = tcall('stay').then(r => {
    // Live data: redraw only when something changed (the tenant pages read stay.s directly)
    if (JSON.stringify(r.stay) !== JSON.stringify(stay.s)) { stay.s = r.stay; if (stay.at) bump(); }
    stay.at = Date.now();
    const l = stay.s?.linked;
    syncPick(l?.current || '', l?.bookings.find(x => x.id === l.current)?.bookingNo || '');
    try { const { door, ...rest } = stay.s || {}; sessionStorage.setItem(KEY, JSON.stringify({ s: rest, at: stay.at })); } catch { /* ignore */ }   // never keep the passcode
    return stay.s;
  }).finally(() => { pending = null; });
  return pending;
}
export async function getStay(force = false) {
  const age = Date.now() - stay.at;
  if (!force && stay.s && age < FRESH) return stay.s;
  if (!force && stay.s && age < STALE) { fetchStay().catch(() => {}); return stay.s; }
  return fetchStay();
}
export function clearStay() { stay.s = null; stay.at = 0; try { sessionStorage.removeItem(KEY); } catch { /* ignore */ } }
// Live data: the stay again, quietly (lib/live.js calls this every 45 seconds while a tenant page is on screen)
export const refreshStay = () => (stay.s ? fetchStay() : Promise.resolve());
