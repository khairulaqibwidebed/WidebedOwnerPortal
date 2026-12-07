// Tenant sign-in (2 Dec 2026, Tenant portal Stage 1). Tenants have no Firebase account: api/tenant.js checks the booking no.
// and password and gives a signed session, kept in this browser until the booking's access ends (or they sign out).
// Owners keep using Firebase (lib/session.js, lib/api.js); the two never mix.
import { reactive } from 'vue';

const KEY = 'wb-tenant';
function read() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    // until = the last day they may use the portal (Malaysia); after that the saved session is dropped
    if (s?.token && (!s.until || new Date().toISOString().slice(0, 10) <= addOne(s.until))) return s;
  } catch { /* below */ }
  localStorage.removeItem(KEY);
  return null;
}
const addOne = d => new Date(Date.parse(d + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10);

export const tenant = reactive({ s: read() });
export const tenantSignedIn = () => !!tenant.s?.token;
export function tenantSignOut() { localStorage.removeItem(KEY); try { sessionStorage.removeItem('wb-draft'); } catch { /* no drafts */ } tenant.s = null; }

async function post(body, token) {
  let r;
  try {
    r = await fetch('/api/tenant', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Tenant ${token}` } : {}) }, body: JSON.stringify(body) });
  } catch { throw new Error(navigator.onLine ? 'Could not reach the server. Please try again.' : "You're offline. Connect to the internet and try again."); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error || 'Something went wrong. Please try again.'); Object.assign(e, { status: r.status, code: j.code, left: j.left }); throw e; }
  return j;
}

export async function tenantLogin(bookingNo, password) {
  const j = await post({ action: 'login', bookingNo, password });
  tenant.s = { token: j.token, bookingNo: j.bookingNo, until: j.until };
  localStorage.setItem(KEY, JSON.stringify(tenant.s));
  return j;
}

// A tenant request. When the session no longer works (password reset, ended, signed out elsewhere) it is dropped and the
// error carries signedOut: true so the page can send them to the sign-in page.
export async function tcall(action, body = {}) {
  if (!tenant.s?.token) { const e = new Error('Please sign in again.'); e.signedOut = true; throw e; }
  try { return await post({ action, ...body }, tenant.s.token); }
  catch (e) {
    if (e.status === 401 || ['inactive', 'ended', 'early'].includes(e.code)) { tenantSignOut(); e.signedOut = true; }
    throw e;
  }
}
