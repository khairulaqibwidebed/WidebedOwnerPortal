// Calls to the portal's own server functions (api/*.js). Every call carries the owner's sign-in token.
import { auth } from '@/firebase.js';

// Round 4 (Dec 2026): lists the owner reads often are kept for 60 seconds in this tab (memory + sessionStorage, per signed-in
// owner), and the same request is never sent twice at once, so moving between pages or reloading shows them straight away.
// Asking for or cancelling a booking clears the kept lists. Signing out clears them too (clearCalls).
const KEEP = new Set(['overview', 'stays', 'payments', 'tickets', 'bookingRequests']);
const CHANGES = new Set(['requestBooking', 'cancelBookingRequest', 'acceptTerms']);
const TTL = 60000, PREFIX = 'wb-call:';
const mem = new Map(), flying = new Map();
function kept(k) {
  let hit = mem.get(k);
  if (!hit) { try { hit = JSON.parse(sessionStorage.getItem(PREFIX + k) || 'null'); } catch { hit = null; } }
  return hit && Date.now() - hit.at < TTL ? hit : null;
}
function keep(k, v) {
  const hit = { at: Date.now(), v: JSON.stringify(v) };
  mem.set(k, hit);
  try { sessionStorage.setItem(PREFIX + k, JSON.stringify(hit)); } catch { /* storage full or blocked: memory only */ }
}
export function clearCalls() {
  mem.clear(); flying.clear();
  try { Object.keys(sessionStorage).filter(k => k.startsWith(PREFIX)).forEach(k => sessionStorage.removeItem(k)); } catch { /* ignore */ }
}

export async function call(action, body = {}) {
  if (CHANGES.has(action)) clearCalls();
  if (!KEEP.has(action)) return send(action, body);
  const k = `${auth.currentUser?.uid || ''}|${action}|${JSON.stringify(body)}`;
  const hit = kept(k);
  if (hit) return JSON.parse(hit.v);   // a fresh copy each time, so a page can sort or change it safely
  if (!flying.has(k)) flying.set(k, send(action, body).then(v => { keep(k, v); return v; }).finally(() => flying.delete(k)));
  return JSON.parse(JSON.stringify(await flying.get(k)));
}

async function send(action, body) {
  const u = auth.currentUser;
  if (!u) throw new Error('Please sign in again.');
  const token = await u.getIdToken();
  let r;
  try {
    r = await fetch('/api/portal', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action, ...body }) });
  } catch { throw new Error(navigator.onLine ? 'Could not reach the server. Please try again.' : "You're offline. Connect to the internet and try again."); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Something went wrong. Please try again.');
  return j;
}
// Address of one photo, video or pay slip (kind 'ticket' | 'slip'). The token is short-lived and used only on this site.
export async function fileUrl(kind, id, fileId) {
  const t = await auth.currentUser.getIdToken();
  return `/api/file?k=${kind}&id=${encodeURIComponent(id)}&f=${encodeURIComponent(fileId)}&t=${encodeURIComponent(t)}`;
}
