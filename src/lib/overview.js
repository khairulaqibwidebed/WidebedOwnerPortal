// The owner's profile and units ('overview'), shared by the shell and the pages so one screen asks the server only once.
// Kept until live data (lib/live.js) brings a newer answer, at most 30 seconds. Cleared on sign-out.
import { reactive } from 'vue';
import { call } from '@/lib/api.js';
import { live } from '@/lib/live.js';
import { ownerDemo } from '@/lib/tour.js';

export const me = reactive({ profile: null });
let hit = null;
export function getOverview(force = false) {
  // A newer answer arrived (live data): ask lib/api.js again, which now has it
  if (!force && hit && hit.v === live.v && Date.now() - hit.at < 30000) return hit.p;
  const p = call('overview').then(r => { if (!ownerDemo()) me.profile = r.profile; return r; });
  hit = { at: Date.now(), p, v: live.v };
  p.catch(() => { if (hit?.p === p) hit = null; });
  return p;
}
export function clearOverview() { hit = null; me.profile = null; }
// "Tan Mei Ling" -> "TM"
export const initials = name => String(name || '').trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase() || 'W';
