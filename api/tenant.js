// POST /api/tenant   Tenant portal, Stage 1 (2 Dec 2026, Khairul). Tenants have NO Firebase account: they sign in with the
// booking no. of a PMS booking (Portfolio > Bookings, offlineBookings) and a password Widebed gives them.
//
// Tenant (the site's Tenant tab and the /t/... pages):
//   login { bookingNo, password }        -> { token, bookingNo, until }   wrong tries are counted (5 per booking no., 20 per address,
//                                                                           15 minutes), same as the owner sign-in (api/login-guard.js)
//   stay   Authorization: Tenant <token> -> { stay }                      My stay: unit, dates, deposit, door passcode during the stay
//   issues / issueRaise { title, area, body, phone?, rid?, month?, sig? } -> { areas, issues, canNew }   Issues (api/_issues.js)
//   issuePhoto { name, mimeType, size, rid?, month?, sig? } -> { uploadUrl, rid, month, sig }
//   issueChat { requestId } / issueSend { requestId, text, image? } -> { canSend, messages }; issuePic { requestId, messageId } -> { data }
//   bills -> { bills, toPay, pay }   Utility bills (api/_bills.js, 7 Dec 2026): the PMS bills of this booking
//   billSlip { billIds, method, name, mimeType, size, payId?, month?, sig? } -> { uploadUrl, payId, month, sig }
//   billPaid { billIds, method, payId, month, sig } -> { bills, toPay, pay }   receipt -> PMS Offline Payments (Pending)
//     15 Dec 2026: bills, billSlip and billPaid also carry rent (rent months in "rent", rentKeys = the months ticked, oldest first)
//   rentMonth { key } -> { month, term, last }   rentInvoice { key } -> { inv, only, header, terms, bank, folio }   receipt { no } -> { values }
//   bill { billId } -> { bill }   one bill with its payments and files (signed /api/file?k=bill links, 2 hours)
// The automation (Widebed's own check-in email system):
//   issue { bookingNo }   header X-Automation-Key: <TENANT_AUTOMATION_KEY>
//                                         -> { bookingNo, password, link, loginFrom, loginUntil }
//                                            Only once per booking: a booking that already has a password answers 409 (code
//                                            'already_issued'), so a re-run never logs the tenant out. Staff use Reset after that.
// Staff (PMS booking drawer and Booking settings; Authorization: Bearer <PMS Firebase ID token>, called from the PMS site):
//   status { bookingId }   -> { issued, issuedAt, issuedBy, via, loginFrom, loginUntil, daysAfter, canReset, link,
//                                loginEmailSent, loginEmailSentAt }   the last two read tenantPortalLoginSent(At), which the
//                                automation writes on the PMS booking after it emails the login (true only for the booking's
//                                CURRENT arrival date, so a changed check-in date shows "not sent" again)
//   reset  { bookingId }   -> { bookingNo, password, link, loginFrom, loginUntil }   Directors, Branch Directors and Operations;
//                                                                                    non-Directors only on their own properties
//   sendLoginEmail { bookingId, password }   -> { sent, to }   same roles as reset. Re-sends the login the automation already
//                                                               knows how to email, for a password already made this session
//                                                               (the password is never stored, so the client sends back the
//                                                               one it was just shown). Not best-effort: reports the real
//                                                               error if the automation is unreachable, unconfigured, or the
//                                                               tenant has no email on file.
//   settings               -> { daysAfter, canEdit }
//   saveSettings { daysAfter } -> { daysAfter }   Directors, or the 'Tenant portal settings' tick (tenantPortal.edit) in the PMS
//
// Other bookings on one login (24 Dec 2026, api/_links.js): the tenant signs in with the main booking's no. and password and sees
//   the attached bookings too. Every tenant request then carries { booking: <booking id> } = the one on screen;
//   otherBills -> what the others owe. Staff: links { bookingId }, linkAdd { bookingId, bookingIds },
//   linkRemove { bookingId, otherId }. Same roles as reset, for every booking touched.
//
// Where things are kept (the PORTAL Firestore; its rules refuse every browser request, so only this server reads them):
//   tenantPasswords/{bookingId}  { hash, v, issuedAt, issuedBy, via, bookingNo }   hash = scrypt with its own salt; v goes up on
//                                every reset, and a session made with an older v stops working (old phones are logged out)
//   tenantSettings/main          { daysAfter, daysBefore, updatedAt, updatedBy }
//   loginGuard/t_<hash of booking no.> and loginGuard/i_<hash of address>   wrong-password counts (shared address count with owners)
// The password itself is never stored or logged. The PMS is read with PMS_ADMIN_JSON; the PMS is only written by Cleaning and Issues.
//
// Who can sign in: the booking exists, is not cancelled, has a password, and today (Malaysia) is from <daysBefore> days before check-in to
// <daysAfter> days after check-out (the check-out after an early termination). Checked again on EVERY request.
// The session lasts until that window ends.
//
// Vercel variables (Production and Preview):
//   PMS_ADMIN_JSON, PORTAL_ADMIN_JSON   already set
//   PMS_FIREBASE_API_KEY     NEW: the PMS project's Web API key (public, same as the PMS site's VITE_FIREBASE_API_KEY); checks staff logins
//   TENANT_SESSION_SECRET    NEW: any long random text (32+ characters); signs tenant sessions. Changing it logs every tenant out.
//   TENANT_AUTOMATION_KEY    NEW: any long random text (32+ characters); only the check-in email system knows it
//   TENANT_STAFF_ORIGINS     optional: extra PMS addresses allowed to call the staff actions, comma separated
//                            (widebed-pms.vercel.app, its Vercel previews and localhost are already allowed)
//   TENANT_PORTAL_URL        optional: the site address put in the login link (default: the address the request came to)
//   TENANT_PASSWORD_WEBHOOK_URL   optional: a Widebed Automation webhook URL. When set, a STAFF Make/Reset password (not the
//                            automation's own `issue`, which already knows) best-effort notifies it with the booking no.,
//                            tenant name/email, password, link and sign-in window, so an automation workflow can email the
//                            tenant straight away. Never blocks or fails the staff action if the call errors or times out.
//   TENANT_PASSWORD_WEBHOOK_SECRET   needed only if that webhook step has "Requires a signature" on (the shipped one does):
//                            its signing secret (whsec_..., available from the webhook step's details any time, not just
//                            when first published). Without it every call is rejected 401 and nothing shows on the
//                            workflow's Executions page.
import { createHash, createHmac, randomBytes, randomInt, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { HttpError, pms, portal, getDoc, setDoc, deleteDoc, query, batchGet, lower, myDay, send, fail } from './_lib.js';
import { day, nightsOf } from './_data.js';
import { cleaningInfo, requestCleaning, changeCleaning, cancelCleaning, cleaningSlip, cleaningPaid, cleaningCash, cleaningReviewPhoto, reviewCleaning } from './_cleaning.js';
import { issuesInfo, raiseIssue, issuePhoto, issueChat, issueSend, issuePic } from './_issues.js';
import { billsInfo, billSlip, billPaid, billDetail, proofFiles, rentMonthInfo, rentInvoiceInfo, receiptInfo } from './_bills.js';
import { checkInInfo } from './_checkin.js';
import { linkedIds, mainOf, liveBookings, currentOf, spanOf, bookingRow, addLinks, removeLink } from './_links.js';

const scrypt = promisify(scryptCb);
const DEFAULT_DAYS_AFTER = 30, DEFAULT_DAYS_BEFORE = 7, MAX_DAYS_AFTER = 365, MAX_DAYS_BEFORE = 60;
const MAX_NO = 5, MAX_IP = 20, WINDOW_MS = 15 * 60e3, LOCK_MS = 15 * 60e3;

// ---------- small helpers ----------
const addDays = (ymd, n) => new Date(Date.parse(ymd + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const isDay = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '');
const sha = s => createHash('sha256').update(String(s)).digest('hex').slice(0, 40);
const ipOf = req => String(req.headers['x-forwarded-for'] || req.headers['x-real-ip'] || '').split(',')[0].trim() || 'unknown';
const myTime = ms => new Date(ms).toLocaleTimeString('en-US', { timeZone: 'Asia/Kuala_Lumpur', hour: 'numeric', minute: '2-digit' });
const dmy = iso => { const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']; return isDay(iso) ? `${+iso.slice(8, 10)} ${M[+iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}` : ''; };
// "dm-015 " -> "DM-015"
export const normNo = v => String(v || '').toUpperCase().replace(/\s+/g, '');
const NO_OK = /^[A-Z0-9][A-Z0-9_-]{1,40}$/;
const ID_OK = /^[A-Za-z0-9_-]{1,120}$/;
const cancelled = b => lower(b?.status) === 'cancelled';
const secret = name => {
  const v = process.env[name] || '';
  if (v.length < 32) throw new HttpError(500, `${name} is missing on the server (32 or more characters).`);
  return v;
};
class TenantError extends HttpError { constructor(status, message, extra = {}) { super(status, message); this.extra = extra; } }

// ---------- password ----------
// 8 characters, no look-alikes (no 0 O o, 1 I l): easy to read out and type on a phone
const PW_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
export const newPassword = () => Array.from({ length: 8 }, () => PW_CHARS[randomInt(PW_CHARS.length)]).join('');
const SCRYPT = { N: 16384, r: 8, p: 1 };
export async function hashPassword(pw) {
  const salt = randomBytes(16).toString('base64url');
  const h = await scrypt(String(pw), salt, 32, SCRYPT);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt}$${h.toString('base64url')}`;
}
export async function checkPassword(pw, stored) {
  const [kind, N, r, p, salt, want] = String(stored || '').split('$');
  if (kind !== 'scrypt' || !salt || !want) return false;
  const got = await scrypt(String(pw), salt, 32, { N: +N, r: +r, p: +p });
  const w = Buffer.from(want, 'base64url');
  return w.length === got.length && timingSafeEqual(w, got);
}

// ---------- settings (days after check-out) ----------
let setCache = { at: 0, v: null };
async function settings() {
  if (setCache.v && Date.now() - setCache.at < 60000) return setCache.v;
  const d = await getDoc(portal(), 'tenantSettings/main');
  const n = Number(d?.daysAfter);
  const m = d?.daysBefore == null ? NaN : Number(d.daysBefore);
  const v = { daysAfter: Number.isInteger(n) && n >= 0 && n <= MAX_DAYS_AFTER ? n : DEFAULT_DAYS_AFTER,
    daysBefore: Number.isInteger(m) && m >= 0 && m <= MAX_DAYS_BEFORE ? m : DEFAULT_DAYS_BEFORE };
  setCache = { at: Date.now(), v };
  return v;
}

// ---------- bookings ----------
// The days a booking can sign in: daysBefore days before check-in to daysAfter days after check-out (both days included, Malaysia time)
export function windowOf(b, daysAfter, daysBefore = DEFAULT_DAYS_BEFORE) {
  const a = day(b.arrival), d = day(b.departure);
  if (!isDay(a) || !isDay(d)) return null;
  return { from: addDays(a, -daysBefore), until: addDays(d, daysAfter) };
}
// The live (not cancelled) booking with this booking no., or null. Two live bookings with one no. -> refused.
async function bookingByNo(no) {
  const k = pms();
  let list = await query(k, 'offlineBookings', [['bookingNo', 'EQUAL', no]], 10);
  if (!list.length) { const d = await getDoc(k, `offlineBookings/offline_${no}`); if (d) list = [d]; }   // Willow imports: offline_<booking no.>
  const live = list.filter(b => !cancelled(b));
  if (live.length > 1) throw new TenantError(409, 'This booking no. matches more than one booking. Please contact Widebed.');
  return live[0] || null;
}
async function bookingById(id) {
  if (!ID_OK.test(id || '')) throw new HttpError(400, 'Bad request.');
  return getDoc(pms(), `offlineBookings/${id}`);
}
// Throws when the booking can't be used right now; returns the window
function openFor(b, set, today = myDay()) {
  if (!b || cancelled(b)) throw new TenantError(403, 'This booking is not active. Please contact Widebed.', { code: 'inactive' });
  const w = windowOf(b, set.daysAfter, set.daysBefore);
  if (!w) throw new TenantError(403, 'This booking has no dates yet. Please contact Widebed.', { code: 'inactive' });
  if (today < w.from) throw new TenantError(403, `Your login opens on ${dmy(w.from)}.`, { code: 'early', from: w.from });
  if (today > w.until) throw new TenantError(403, 'Your access to this booking has ended. Please contact Widebed if you need anything.', { code: 'ended' });
  return w;
}

// ---------- sessions ----------
const sig = body => createHmac('sha256', secret('TENANT_SESSION_SECRET')).update(body).digest('base64url');
function makeToken(bookingId, v, until) {
  const exp = Date.parse(until + 'T23:59:59+08:00');
  const body = Buffer.from(JSON.stringify({ b: bookingId, v, exp })).toString('base64url');
  return { token: `${body}.${sig(body)}`, exp };
}
function readToken(req) {
  const m = /^Tenant ([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(req.headers.authorization || '');
  if (!m) throw new TenantError(401, 'Please sign in again.', { code: 'signin' });
  const want = Buffer.from(sig(m[1])), got = Buffer.from(m[2]);
  if (want.length !== got.length || !timingSafeEqual(want, got)) throw new TenantError(401, 'Please sign in again.', { code: 'signin' });
  let p; try { p = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8')); } catch { throw new TenantError(401, 'Please sign in again.', { code: 'signin' }); }
  if (!p?.b || !(p.exp > Date.now())) throw new TenantError(401, 'Your session has ended. Please sign in again.', { code: 'signin' });
  return p;
}
// The signed-in tenant's booking, checked again: same password version, not cancelled, inside the window. With other bookings
// attached, the one named in the request must be on the login NOW (a removed one is cut off at once).
async function tenantOf(req, body = {}) {
  const p = readToken(req);
  const [pw, main, set, ids] = await Promise.all([getDoc(portal(), `tenantPasswords/${p.b}`), bookingById(p.b), settings(), linkedIds(p.b)]);
  if (!pw || pw.v !== p.v) throw new TenantError(401, 'Your password was changed. Please sign in with the new one.', { code: 'signin' });
  const gone = () => new TenantError(403, 'That booking is no longer on your login.', { code: 'gone' });
  if (!ids.length) {
    const w = openFor(main, set);
    if (body.booking && body.booking !== p.b) throw gone();
    return { b: main, w, set };
  }
  const list = await stayList(main, p.b, ids), w = openSpan(list, set);
  const b = body.booking ? list.find(x => x.id === body.booking) : currentOf(list, myDay());
  if (!b) throw gone();
  return { b, w, set, list };
}
// The main booking (unless cancelled) with the attached ones, oldest arrival first
async function stayList(main, mainId, ids) {
  const own = main && !cancelled(main) ? [{ ...main, id: mainId }] : [];
  return [...own, ...(await liveBookings(ids))].sort((a, b) => day(a.arrival).localeCompare(day(b.arrival)));
}
function openSpan(list, set, today = myDay()) {
  const w = spanOf(list, set, windowOf);
  if (!w) throw new TenantError(403, 'This booking is not active. Please contact Widebed.', { code: 'inactive' });
  if (today < w.from) throw new TenantError(403, `Your login opens on ${dmy(w.from)}.`, { code: 'early', from: w.from });
  if (today > w.until) throw new TenantError(403, 'Your access has ended. Please contact Widebed if you need anything.', { code: 'ended' });
  return w;
}
// The sign-in window of a booking's login, its attached bookings counted
async function loginWindow(b, set) {
  const ids = await linkedIds(b.id);
  return ids.length ? spanOf(await stayList(b, b.id, ids), set, windowOf) : windowOf(b, set.daysAfter, set.daysBefore);
}
// New cleanings and reports only for a stay whose own window is open (an account also shows older and later ones)
async function actingOn(req, body) {
  const t = await tenantOf(req, body);
  if (t.list) {
    const w = windowOf(t.b, t.set.daysAfter, t.set.daysBefore), today = myDay();
    if (!w || today < w.from || today > w.until) throw new TenantError(403, w && today < w.from ? `This opens for this unit on ${dmy(w.from)}.` : 'This stay has ended, so this is closed for it.', { code: 'not_open' });
  }
  return t;
}

// ---------- wrong-password counting (same as api/login-guard.js) ----------
const lockOf = (d, now) => (d && d.lockedUntil > now ? d.lockedUntil : 0);
const lockedMsg = until => `Too many wrong tries. Sign-in is locked until ${myTime(until)} (Malaysia time).`;
async function bump(path, max, now) {
  const k = portal(), d = (await getDoc(k, path)) || {};
  const fresh = !d.firstAt || now - d.firstAt > WINDOW_MS;
  const count = (fresh ? 0 : d.count || 0) + 1;
  const lockedUntil = count >= max ? now + LOCK_MS : 0;
  await setDoc(k, path, lockedUntil ? { count: 0, firstAt: 0, lockedUntil } : { count, firstAt: fresh ? now : d.firstAt, lockedUntil: 0 });
  return { count, lockedUntil };
}

async function login(req, body) {
  const no = normNo(body.bookingNo), password = String(body.password || '');
  if (!no) throw new TenantError(400, 'Type your booking no.');
  if (!password) throw new TenantError(400, 'Type your password.');
  if (!NO_OK.test(no) || password.length > 200) throw new TenantError(401, 'Booking no. or password is not right.', { left: MAX_NO });
  const now = Date.now(), nPath = `loginGuard/t_${sha(no)}`, iPath = `loginGuard/i_${sha(ipOf(req))}`;
  const [n, i] = await Promise.all([getDoc(portal(), nPath), getDoc(portal(), iPath)]);
  const lockedNow = Math.max(lockOf(n, now), lockOf(i, now));
  if (lockedNow) throw new TenantError(423, lockedMsg(lockedNow), { code: 'locked' });

  let b = await bookingByNo(no);
  // A cancelled main booking still signs in while a booking attached to it is live
  if (!b) for (const x of await query(pms(), 'offlineBookings', [['bookingNo', 'EQUAL', no]], 10)) if ((await linkedIds(x.id)).length) { b = x; break; }
  const pw = b ? await getDoc(portal(), `tenantPasswords/${b.id}`) : null;
  // An unknown booking no. and a wrong password look the same, and both count
  if (!pw || !(await checkPassword(password, pw.hash))) {
    const [bn, bi] = await Promise.all([bump(nPath, MAX_NO, now), bump(iPath, MAX_IP, now)]);
    const until = Math.max(bn.lockedUntil, bi.lockedUntil);
    if (until) throw new TenantError(423, lockedMsg(until), { code: 'locked' });
    throw new TenantError(401, 'Booking no. or password is not right.', { left: MAX_NO - bn.count });
  }
  if (n) await deleteDoc(portal(), nPath).catch(() => {});
  const set = await settings(), ids = await linkedIds(b.id);
  if (ids.length) {
    const list = await stayList(b, b.id, ids), w = openSpan(list, set), first = currentOf(list, myDay());
    return { token: makeToken(b.id, pw.v, w.until).token, bookingNo: b.bookingNo || no, until: w.until, linked: true, pick: first.id, pickNo: first.bookingNo || '' };
  }
  const w = openFor(b, set);
  return { token: makeToken(b.id, pw.v, w.until).token, bookingNo: b.bookingNo || no, until: w.until };
}

// ---------- My stay ----------
// Security and utility deposits: Month charges on the booking's Payments tab, plus an older booking's own deposit fields.
// KEEP IN STEP with depositOf() / legacyCharges() in the PMS (src/lib/booking-invoice.js).
const n3 = v => Math.round((+v || 0) * 1000) / 1000;
function depositsOf(b) {
  const out = { securityDeposit: 0, utilityDeposit: 0 };
  for (const list of Object.values(b.monthCharges || {})) for (const c of Array.isArray(list) ? list : []) if (c && c.key in out) out[c.key] += n3(c.amount);
  if (!b.feesInPayments) { out.securityDeposit += n3(b.securityDeposit || b.deposit); out.utilityDeposit += n3(b.utilityDeposit); }
  return { security: Math.round(out.securityDeposit * 100) / 100, utility: Math.round(out.utilityDeposit * 100) / 100 };
}
const pick = (o, keys) => Object.fromEntries(keys.filter(k => o?.[k] != null && o[k] !== '').map(k => [k, o[k]]));
async function stay(b, w) {
  const k = pms(), today = myDay();
  const paths = [`offlineBookings/${b.id}/private/main`, `offlineBookings/${b.id}/private/contact`,
    ...(b.propertyId ? [`properties/${b.propertyId}`] : []), ...(b.unitId ? [`units/${b.unitId}`] : []), ...(b.tenantId ? [`tenants/${b.tenantId}/private/contact`] : [])];
  const d = await batchGet(k, paths);
  const priv = d[paths[0]] || {}, contact = d[`tenants/${b.tenantId}/private/contact`] || d[paths[1]] || {};
  const prop = d[`properties/${b.propertyId}`] || {}, unit = d[`units/${b.unitId}`] || {};
  const arrival = day(b.arrival), departure = day(b.departure);
  // The door passcode only while they stay (check-in day to check-out day), never before or after
  const during = today >= arrival && today <= departure;
  const code = during && priv.mainDoorPasscode ? { passcode: String(priv.mainDoorPasscode), expires: day(priv.currentExpiryDate) } : null;
  const et = b.earlyTermination?.date ? { originalDeparture: day(b.earlyTermination.originalDeparture) } : null;
  return {
    bookingNo: b.bookingNo || '', firstName: String(contact.name || '').trim().split(/\s+/)[0] || '',
    property: b.propertyName || prop.name || '', address: pick(prop.info, ['address', 'city', 'state']),
    unit: b.unitCode || unit.unitCode || '', unitInfo: pick(unit.info, ['type', 'bedrooms', 'bathrooms']),
    arrival, departure, nights: nightsOf(arrival, departure, b.nights), longTerm: b.longTerm === true || nightsOf(arrival, departure, b.nights) >= 30,
    status: lower(b.status) === 'pending' ? 'Awaiting payment' : 'Confirmed', endedEarly: et,
    deposits: depositsOf(b), door: code, doorLater: !code && today < arrival && !!priv.mainDoorPasscode,
    access: { from: w.from, until: w.until }, today
  };
}

// ---------- staff (PMS login) ----------
// Allowed PMS addresses for the staff actions (the browser sends these from the PMS site). The login itself is the real check.
function allowOrigin(req, res) {
  const o = String(req.headers.origin || '');
  if (!o) return;
  const extra = String(process.env.TENANT_STAFF_ORIGINS || '').split(',').map(s => s.trim().replace(/\/$/, '')).filter(Boolean);
  const ok = /^https:\/\/widebed-pms(-[a-z0-9-]+)?\.vercel\.app$/.test(o) || /^http:\/\/localhost:51\d\d$/.test(o) || extra.includes(o);
  if (ok) {
    res.setHeader('Access-Control-Allow-Origin', o);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Max-Age', '600');
  }
}
async function staffOf(req) {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
  if (!m) throw new HttpError(401, 'Sign in to the PMS again.');
  const apiKey = process.env.PMS_FIREBASE_API_KEY;
  if (!apiKey) throw new HttpError(500, 'PMS_FIREBASE_API_KEY is not set on the Owner Portal server.');
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${apiKey}`, { method: 'POST',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: m[1] }) });
  const u = (await r.json().catch(() => ({}))).users?.[0];
  if (!r.ok || !u?.localId || u.disabled) throw new HttpError(401, 'Sign in to the PMS again.');
  const rec = await getDoc(pms(), `users/${u.localId}`);
  if (!rec || rec.active === false || !rec.role) throw new HttpError(403, 'Your PMS account is not active.');
  // Their own ticks; none saved = the role's ticks from the Roles page (roles/{role}), as the PMS reads them (2 Dec 2026 fix)
  let perms = Array.isArray(rec.perms) ? rec.perms : null;
  if (!perms) { const r = await getDoc(pms(), `roles/${rec.role}`).catch(() => null); perms = Array.isArray(r?.perms) ? r.perms : null; }
  return { uid: u.localId, name: rec.displayName || u.email || '', role: rec.role, perms,
    properties: Array.isArray(rec.properties) ? rec.properties : [] };
}
// Make and reset passwords: Directors (every booking), Branch Directors and Operations (their own properties only)
export const canReset = (s, b) => s.role === 'director' || (['branchDirector', 'operations'].includes(s.role) && !!b?.propertyId && s.properties.includes(b.propertyId));
// Change the days-after setting: Directors, or the 'Tenant portal settings' tick (never Branch Directors: company-wide setting).
// KEEP IN STEP with can() and BD_DENIED in the PMS (src/lib/access.js). No role has the tick in its preset.
export const canSettings = s => s.role === 'director' || (s.role !== 'branchDirector' && (s.perms || []).includes('tenantPortal.edit'));

const linkOf = (req, no) => {
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
  const proto = /^(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:|$)/.test(host) ? 'http' : 'https';   // npm run dev (also --host on wifi) is plain http
  const base = process.env.TENANT_PORTAL_URL || (host ? `${proto}://${host}` : '');
  return `${base.replace(/\/$/, '')}/login?tab=tenant&b=${encodeURIComponent(no)}`;
};
async function issueFor(b, by, via) {
  const password = newPassword(), old = await getDoc(portal(), `tenantPasswords/${b.id}`);
  await setDoc(portal(), `tenantPasswords/${b.id}`, { hash: await hashPassword(password), v: (old?.v || 0) + 1, issuedAt: new Date().toISOString(),
    issuedBy: String(by || '').slice(0, 120), via, bookingNo: b.bookingNo || '' });
  return password;
}
// The tenant's name/email: tenants/{tenantId}/private/contact, or offlineBookings/{id}/private/contact for bookings
// with no linked tenant (Willow imports). Same two places and the same fallback order as "My stay" (stay() above).
async function contactOf(b) {
  const paths = [...(b.tenantId ? [`tenants/${b.tenantId}/private/contact`] : []), `offlineBookings/${b.id}/private/contact`];
  const d = await batchGet(pms(), paths);
  const c = (b.tenantId && d[paths[0]]) || d[`offlineBookings/${b.id}/private/contact`] || {};
  return { name: String(c.name || '').trim(), email: lower(c.email || '') };
}
// Posts the login to the automation webhook. Throws a clear TenantError on anything that stops it, for callers (the
// staff "Send email?" button) that need to show the real success or failure, not swallow it.
async function sendLoginEmailNow(b, password, link, w) {
  const url = process.env.TENANT_PASSWORD_WEBHOOK_URL;
  if (!url) throw new TenantError(400, 'No automation webhook is set up yet.', { code: 'not_configured' });
  const { name, email } = await contactOf(b);
  if (!email) throw new TenantError(400, 'No email on file for this tenant.', { code: 'no_email' });
  const payload = JSON.stringify({ bookingNo: b.bookingNo || '', tenantName: name, tenantEmail: email, password, link, loginFrom: w?.from || '', loginUntil: w?.until || '' });
  const headers = { 'Content-Type': 'application/json' };
  // The webhook step's own "Requires a signature" setting: its secret (whsec_..., from the step's details)
  // goes in TENANT_PASSWORD_WEBHOOK_SECRET, or every call is rejected 401 with no run logged.
  const secret = process.env.TENANT_PASSWORD_WEBHOOK_SECRET;
  if (secret) headers['x-widebed-signature'] = createHmac('sha256', secret).update(payload).digest('hex');
  let r;
  try { r = await fetch(url, { method: 'POST', headers, body: payload, signal: AbortSignal.timeout(8000) }); }
  catch { throw new TenantError(502, 'Could not reach the automation. Try again in a moment.', { code: 'unreachable' }); }
  if (!r.ok) throw new TenantError(502, 'The automation did not accept this — check its Executions page.', { code: 'rejected' });
  return email;
}
// Best-effort: tell a Widebed Automation webhook a STAFF Make/Reset just happened, so it can email the tenant their
// login straight away. Never throws — a staff password reset must never fail because the automation is slow or down.
async function notifyAutomation(b, password, link, w) {
  try { await sendLoginEmailNow(b, password, link, w); } catch { /* best-effort */ }
}

// Staff and the other bookings on a login. Every booking touched must be one the person may reset passwords for.
async function linkStaff(req, s, body) {
  const set = await settings(), today = myDay(), id = String(body.bookingId || '');
  const b = await bookingById(id);
  if (!b) throw new HttpError(404, 'Booking not found.');
  const mayAll = list => list.every(x => canReset(s, x));
  const info = async () => {
    const [under, ids] = await Promise.all([mainOf(id), linkedIds(id)]);
    const list = await liveBookings(ids), main = under ? await bookingById(under) : null;
    return { under: main ? bookingRow({ ...main, id: under }, today) : null, bookings: list.map(x => bookingRow(x, today)), canManage: mayAll([b, ...list]) };
  };
  if (body.action === 'links') return info();
  if (!mayAll([b, ...(await liveBookings(await linkedIds(id)))])) throw new HttpError(403, 'Only Directors and Operations (for their own properties) can change this.');
  const by = String(s.name || '').slice(0, 120);
  if (body.action === 'linkAdd') {
    const ids = [...new Set(Array.isArray(body.bookingIds) ? body.bookingIds : [])].map(String);
    const add = await Promise.all(ids.map(bookingById));
    if (cancelled(b)) throw new HttpError(400, 'This booking is cancelled.');
    if (add.some(x => !x)) throw new HttpError(404, 'Booking not found.');
    if (add.some(cancelled)) throw new HttpError(400, 'A cancelled booking cannot be added.');
    if (!mayAll(add)) throw new HttpError(403, 'You can add only bookings of your own properties.');
    await addLinks(id, ids, by);
  }
  if (body.action === 'linkRemove') await removeLink(id, String(body.otherId || ''), by);
  return info();
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    allowOrigin(req, res);
    if (req.method === 'OPTIONS') return res.status(204).end();
    if (req.method !== 'POST') throw new HttpError(405, 'POST only.');
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    switch (body.action) {
      case 'login': return send(res, 200, await login(req, body));
      case 'stay': {
        const { b, w, list } = await tenantOf(req, body), today = myDay();
        return send(res, 200, { stay: { ...(await stay(b, w)), ...(list ? { linked: { current: b.id, bookings: list.map(x => bookingRow(x, today)) } } : {}) } });
      }
      // What the OTHER bookings on the login still owe, for the Bills page and the stay switcher
      case 'otherBills': {
        const { b, list } = await tenantOf(req, body), today = myDay();
        const others = await Promise.all((list || []).filter(x => x.id !== b.id).map(async x => ({ ...bookingRow(x, today), toPay: (await billsInfo(x)).toPay })));
        return send(res, 200, { others: others.filter(x => x.toPay > 0) });
      }
      // Stage 2 (2 Dec 2026): Cleaning (api/_cleaning.js). Every change answers with the page's fresh state.
      case 'cleaning': { const { b } = await tenantOf(req, body); return send(res, 200, await cleaningInfo(b)); }
      case 'cleaningRequest': case 'cleaningChange': case 'cleaningCancel': case 'cleaningPaid': case 'cleaningCash': case 'cleaningReview': {
        const { b } = await (['cleaningRequest', 'cleaningChange'].includes(body.action) ? actingOn : tenantOf)(req, body);
        const run = { cleaningRequest: requestCleaning, cleaningChange: changeCleaning, cleaningCancel: cancelCleaning, cleaningPaid, cleaningCash, cleaningReview: reviewCleaning }[body.action];
        await run(b, body);
        return send(res, 200, await cleaningInfo(b));
      }
      case 'cleaningSlip': { const { b } = await tenantOf(req, body); return send(res, 200, await cleaningSlip(b, body, String(req.headers.origin || ''))); }
      // 8 Dec 2026: the tenant's review once a cleaning is Done (stars, comment, photos)
      case 'cleaningReviewPhoto': { const { b } = await tenantOf(req, body); return send(res, 200, await cleaningReviewPhoto(b, body, String(req.headers.origin || ''))); }

      // Issues (4 Dec 2026): the tenant's reports become PMS tickets hidden from the owner (api/_issues.js)
      case 'issues': { const { b } = await tenantOf(req, body); return send(res, 200, await issuesInfo(b)); }
      case 'issuePhoto': { const { b } = await actingOn(req, body); return send(res, 200, await issuePhoto(b, body, String(req.headers.origin || ''))); }
      case 'issueChat': case 'issueSend': case 'issuePic': {
        const { b } = await tenantOf(req, body);
        return send(res, 200, await { issueChat, issueSend, issuePic }[body.action](b, body));
      }
      case 'issueRaise': { const { b } = await actingOn(req, body); await raiseIssue(b, body); return send(res, 200, await issuesInfo(b)); }

      // Utility bills (7 Dec 2026): bills Operations save in the PMS; paid by QR or bank transfer with a receipt (api/_bills.js)
      case 'checkIn': { const { b } = await tenantOf(req, body); return send(res, 200, await checkInInfo(b)); }
      case 'bills': { const { b } = await tenantOf(req, body); return send(res, 200, await billsInfo(b)); }
      case 'bill': { const { b } = await tenantOf(req, body); return send(res, 200, await billDetail(b, body)); }
      case 'proof': { const { b } = await tenantOf(req, body); return send(res, 200, await proofFiles(b, body)); }
      case 'billSlip': { const { b } = await tenantOf(req, body); return send(res, 200, await billSlip(b, body, String(req.headers.origin || ''))); }
      case 'billPaid': { const { b } = await tenantOf(req, body); await billPaid(b, body); return send(res, 200, await billsInfo(b)); }
      // Rent (15 Dec 2026, api/_rent.js): a month's page, its invoice figures (the portal draws the PDF), an RC receipt's printed values
      case 'rentMonth': { const { b } = await tenantOf(req, body); return send(res, 200, await rentMonthInfo(b, body)); }
      case 'rentInvoice': { const { b } = await tenantOf(req, body); return send(res, 200, await rentInvoiceInfo(b, body)); }
      case 'receipt': { const { b } = await tenantOf(req, body); return send(res, 200, await receiptInfo(b, body)); }

      case 'issue': {
        const key = String(req.headers['x-automation-key'] || ''), want = secret('TENANT_AUTOMATION_KEY');
        if (key.length !== want.length || !timingSafeEqual(Buffer.from(key), Buffer.from(want))) throw new HttpError(401, 'Wrong automation key.');
        const no = normNo(body.bookingNo);
        if (!NO_OK.test(no)) throw new HttpError(400, 'Send bookingNo.');
        const b = await bookingByNo(no);
        if (!b) throw new TenantError(404, 'No active booking with this booking no.', { code: 'not_found' });
        if (await getDoc(portal(), `tenantPasswords/${b.id}`)) throw new TenantError(409, 'A password was already issued for this booking. Staff can reset it on the booking in the PMS.', { code: 'already_issued' });
        const set = await settings(), w = windowOf(b, set.daysAfter, set.daysBefore);
        if (!w) throw new TenantError(400, 'This booking has no dates.', { code: 'no_dates' });
        const password = await issueFor(b, 'Check-in email', 'automation');
        return send(res, 200, { bookingNo: b.bookingNo || no, password, link: linkOf(req, b.bookingNo || no), loginFrom: w.from, loginUntil: w.until });
      }

      case 'status': case 'reset': {
        const s = await staffOf(req), b = await bookingById(String(body.bookingId || ''));
        if (!b) throw new HttpError(404, 'Booking not found.');
        if (s.role !== 'director' && !['branchDirector', 'operations'].includes(s.role) && body.action === 'reset') throw new HttpError(403, 'Only Directors and Operations can reset tenant passwords.');
        const set = await settings(), w = await loginWindow(b, set), ok = canReset(s, b), no = b.bookingNo || '';
        if (body.action === 'status') {
          const pw = await getDoc(portal(), `tenantPasswords/${b.id}`);
          // True only for the booking's CURRENT arrival date — the automation writes this field each time it sends, so a
          // changed check-in date (or a booking that has never had the email) shows as not sent again.
          const sentForArrival = !!b.tenantPortalLoginSent && b.tenantPortalLoginSent === day(b.arrival);
          return send(res, 200, { issued: !!pw, issuedAt: pw?.issuedAt || '', issuedBy: pw?.issuedBy || '', via: pw?.via || '', loginFrom: w?.from || '', loginUntil: w?.until || '',
            daysAfter: set.daysAfter, canReset: ok, link: no ? linkOf(req, no) : '',
            loginEmailSent: sentForArrival, loginEmailSentAt: sentForArrival ? (b.tenantPortalLoginSentAt || '') : '' });
        }
        if (!ok) throw new HttpError(403, 'You can reset tenant passwords only for your own properties.');
        if (cancelled(b)) throw new HttpError(400, 'This booking is cancelled.');
        if (!no) throw new HttpError(400, 'This booking has no booking no.');
        const dup = await bookingByNo(normNo(no));   // two live bookings with this no. -> 409 from bookingByNo
        if (dup && dup.id !== b.id) throw new HttpError(409, 'Another live booking has the same booking no. Fix that first.');
        const password = await issueFor(b, s.name, 'staff'), link = linkOf(req, no);
        await notifyAutomation(b, password, link, w);
        return send(res, 200, { bookingNo: no, password, link, loginFrom: w?.from || '', loginUntil: w?.until || '' });
      }

      case 'links': case 'linkAdd': case 'linkRemove': {
        const s = await staffOf(req);
        return send(res, 200, await linkStaff(req, s, body));
      }

      case 'sendLoginEmail': {
        const s = await staffOf(req), b = await bookingById(String(body.bookingId || ''));
        if (!b) throw new HttpError(404, 'Booking not found.');
        if (!canReset(s, b)) throw new HttpError(403, 'You can email tenant portal logins only for your own properties.');
        if (cancelled(b)) throw new HttpError(400, 'This booking is cancelled.');
        const password = String(body.password || '');
        if (!password) throw new HttpError(400, 'No password to send.');
        const pwDoc = await getDoc(portal(), `tenantPasswords/${b.id}`);
        if (!pwDoc || !(await checkPassword(password, pwDoc.hash))) throw new HttpError(400, 'That password is no longer current. Make or reset it again first.');
        const set = await settings(), w = windowOf(b, set.daysAfter);
        const email = await sendLoginEmailNow(b, password, linkOf(req, b.bookingNo || ''), w);
        return send(res, 200, { sent: true, to: email });
      }

      case 'settings': case 'saveSettings': {
        const s = await staffOf(req), edit = canSettings(s);
        if (body.action === 'settings') return send(res, 200, { ...(await settings()), canEdit: edit });
        if (!edit) throw new HttpError(403, 'Only Directors (or staff given Tenant portal settings) can change this.');
        const n = Number(body.daysAfter);
        if (!Number.isInteger(n) || n < 0 || n > MAX_DAYS_AFTER) throw new HttpError(400, `Days after check-out must be a whole number from 0 to ${MAX_DAYS_AFTER}.`);
        // An older PMS page sends daysAfter only: keep the saved daysBefore
        const m = body.daysBefore == null ? (await settings()).daysBefore : Number(body.daysBefore);
        if (!Number.isInteger(m) || m < 0 || m > MAX_DAYS_BEFORE) throw new HttpError(400, `Days before check-in must be a whole number from 0 to ${MAX_DAYS_BEFORE}.`);
        await setDoc(portal(), 'tenantSettings/main', { daysAfter: n, daysBefore: m, updatedAt: new Date().toISOString(), updatedBy: s.name });
        setCache = { at: 0, v: null };
        return send(res, 200, { daysAfter: n, daysBefore: m });
      }
      default: throw new HttpError(400, 'Unknown request.');
    }
  } catch (e) {
    if (e instanceof TenantError) { res.status(e.status).json({ error: e.message, ...e.extra }); return; }
    fail(res, e);
  }
}
