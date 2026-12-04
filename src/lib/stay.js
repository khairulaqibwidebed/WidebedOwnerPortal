// The tenant's stay (api/tenant.js action 'stay'), shared by My stay, My account and the round letter in the header.
// Kept for 30 seconds so moving between pages does not load it again; cleared on sign-out.
import { reactive } from 'vue';
import { tcall } from '@/lib/tenant.js';

export const stay = reactive({ s: null, at: 0 });
let pending = null;
export async function getStay(force = false) {
  if (!force && stay.s && Date.now() - stay.at < 30000) return stay.s;
  if (!pending) pending = tcall('stay').then(r => { stay.s = r.stay; stay.at = Date.now(); return stay.s; }).finally(() => { pending = null; });
  return pending;
}
export function clearStay() { stay.s = null; stay.at = 0; }
