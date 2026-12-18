// Calls to the portal's own server functions (api/*.js). Every call carries the owner's sign-in token.
import { auth } from '@/firebase.js';
import { bump } from '@/lib/live.js';
import { watch } from 'vue';
import { ownerDemo } from '@/lib/tour.js';
import { sampleOwner, SAMPLE_PHOTO } from '@/data/sample-owner.js';

// A tutorial starting or ending: the open pages ask again, and get the sample or the real data
watch(ownerDemo, () => bump());
// Never answered or sent during a tutorial (the rest, such as the terms, goes to the server as usual)
const NOT_IN_DEMO = new Set(['requestBooking', 'cancelBookingRequest', 'statement', 'slips']);

// Lists the owner reads often are kept in this browser (per signed-in owner) so pages open straight away:
// - younger than 10 seconds: used as they are (near-live, lib/live.js);
// - up to 30 minutes old: shown straight away, and fetched again quietly in the background for next time;
// - older: fetched before showing (the page shows its loading shapes).
// The same request is never sent twice at once. Asking for or cancelling a booking and accepting the terms clear the kept lists;
// signing out clears them too (clearCalls).
const KEEP = new Set(['overview', 'stays', 'payments', 'tickets', 'bookingRequests']);
const CHANGES = new Set(['requestBooking', 'cancelBookingRequest', 'acceptTerms']);
const FRESH = 10 * 1000, STALE = 30 * 60 * 1000, PREFIX = 'wb-call:';
const mem = new Map(), flying = new Map(), used = new Map();   // used: key -> { at, action, body } of lists a page asked for
function kept(k) {
  let hit = mem.get(k);
  if (!hit) { try { hit = JSON.parse(localStorage.getItem(PREFIX + k) || 'null'); if (hit) mem.set(k, hit); } catch { hit = null; } }
  return hit && Date.now() - hit.at < STALE ? hit : null;
}
function keep(k, v) {
  const hit = { at: Date.now(), v: JSON.stringify(v) };
  mem.set(k, hit);
  try { localStorage.setItem(PREFIX + k, JSON.stringify(hit)); } catch { /* storage full or blocked: memory only */ }
}
export function clearCalls() {
  mem.clear(); flying.clear(); used.clear();
  try { Object.keys(localStorage).filter(k => k.startsWith(PREFIX)).forEach(k => localStorage.removeItem(k)); } catch { /* ignore */ }
}
// A fresh answer that differs from the kept one tells the open pages to redraw (lib/live.js)
function fetchKeep(k, action, body) {
  if (!flying.has(k)) flying.set(k, send(action, body).then(v => {
    const before = mem.get(k)?.v;
    keep(k, v);
    if (before !== undefined && before !== mem.get(k).v) bump();
    return v;
  }).finally(() => flying.delete(k)));
  return flying.get(k);
}
// Live data: asks again for every list a page used in the last 5 minutes (one request each, never twice at once)
export async function refreshCalls() {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const now = Date.now();
  await Promise.all([...used].filter(([k, u]) => k.startsWith(uid + '|') && now - u.at < 5 * 60 * 1000)
    .map(([k, u]) => fetchKeep(k, u.action, u.body).catch(() => {})));
}

export async function call(action, body = {}) {
  if (ownerDemo()) {
    if (NOT_IN_DEMO.has(action)) throw new Error('This is a tutorial, so nothing is sent.');
    const sample = sampleOwner(action);   // never kept in the browser
    if (sample) return sample;
  }
  if (CHANGES.has(action)) clearCalls();
  if (!KEEP.has(action)) return send(action, body);
  const k = `${auth.currentUser?.uid || ''}|${action}|${JSON.stringify(body)}`;
  used.set(k, { at: Date.now(), action, body });
  const hit = kept(k);
  if (hit) {
    if (Date.now() - hit.at > FRESH) fetchKeep(k, action, body).catch(() => {});   // refresh quietly for next time
    return JSON.parse(hit.v);   // a fresh copy each time, so a page can sort or change it safely
  }
  return JSON.parse(JSON.stringify(await fetchKeep(k, action, body)));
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
  if (ownerDemo()) return SAMPLE_PHOTO;
  const t = await auth.currentUser.getIdToken();
  return `/api/file?k=${kind}&id=${encodeURIComponent(id)}&f=${encodeURIComponent(fileId)}&t=${encodeURIComponent(t)}`;
}
