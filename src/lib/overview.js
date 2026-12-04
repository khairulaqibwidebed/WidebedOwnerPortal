// The owner's profile and units ('overview'), shared by the shell and the pages so one screen asks the server only once.
// Kept for 30 seconds (the server keeps the same data 30 seconds too). Cleared on sign-out.
import { reactive } from 'vue';
import { call } from '@/lib/api.js';

export const me = reactive({ profile: null });
let hit = null;
export function getOverview(force = false) {
  if (!force && hit && Date.now() - hit.at < 30000) return hit.p;
  const p = call('overview').then(r => { me.profile = r.profile; return r; });
  hit = { at: Date.now(), p };
  p.catch(() => { if (hit?.p === p) hit = null; });
  return p;
}
export function clearOverview() { hit = null; me.profile = null; }
// "Tan Mei Ling" -> "TM"
export const initials = name => String(name || '').trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase() || 'W';
