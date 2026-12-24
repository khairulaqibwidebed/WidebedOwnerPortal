// Tenant portal Stage 2: Cleaning (2 Dec 2026, Khairul). Used by api/tenant.js (actions cleaning*). Replaces the old tenant
// cleaning links of the PMS (api/cleaning.js there, removed): every CONFIRMED booking can ask, no link needed.
//
// Flow (decided by Khairul 2 Dec 2026):
//   1. The tenant picks a day (check-in day to check-out day, within config/housekeeping), a session (time slot), the type,
//      and Cash or QR -> cleaningRequests/{id} status 'pending'. Operations are notified.
//   2. Operations accept by assigning a housekeeper (status 'assigned'), or reject with a reason (PMS, Cleaning Requests).
//   3. QR: only AFTER it is accepted, the tenant pays with the branch QR and uploads the screenshot -> offlinePayments/{payId}
//      'Pending' for Finance, and the request gets offlinePaymentId. Cash: paid to the housekeeper after the cleaning.
//      (7 Dec 2026) Bank transfer ('bank') works the same as QR, into one of the branch's bank accounts the tenant picks. When
//      paying, the tenant may switch between QR and bank transfer; payMethod is set to the way they paid.
//   4. Not paid yet: the tenant may change the day / session or cancel. Paid by QR: change only, never cancel (no refunds).
//      Any change goes back to 'pending' (the housekeeper is taken off) for Operations to accept again; the payment stays.
//      Changes and cancels close 24 hours before the session starts (its start time is read from the slot's time text).
//   5. A paid request that Operations reject: the tenant picks another day (back to 'pending').
//   6. (7 Dec 2026) Accounting reject the QR receipt on Offline Payments: the tenant sees the reason and pays again (step 3).
// One request at a time per booking. A request is tied to its booking with linkId 'bk_<booking id>' and source 'portal'
// (both already allowed by the PMS rules, rqKeys). tenantCleaning/{booking id} in the PMS (no rules = no browser access)
// holds the last request id, written together with each new request so two quick taps can't make two.
//
// Sessions per property, day and slot (KEEP IN STEP with capOf() / slotCap() in the PMS, src/lib/cleaning.js):
//   hkCapacity/{propertyId} { mode 'hard' | 'soft', hard, offset, days { 'YYYY-MM-DD': { mode, hard, offset } } }
//   hard: `hard` cleanings per session. soft: housekeepers on that property's roster for that session (full day, or that
//   slot) + offset; nobody on the roster = 0 (no booking until Operations plan staff). A day in `days` overrides the
//   property for that day only. A property never set = hard, 2. Waiting and accepted requests use a place.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { HttpError, pms, getDoc, getDocTimed, batchGet, query, commit, lower, myDay, driveToken, driveRoot, dg, listFolder, DRIVE_API } from './_lib.js';
import { day } from './_data.js';

export const OPEN = ['pending', 'assigned'];
const DEFAULTS = {
  slots: [{ id: 'am', label: 'AM', time: '9:00 AM to 1:00 PM' }, { id: 'pm', label: 'PM', time: '2:00 PM to 6:00 PM' }],
  types: [{ id: 'standard', label: 'Standard cleaning', points: 10, price: 0 }],
  days: [1, 2, 3, 4, 5, 6], noticeDays: 1, aheadDays: 14, note: ''
};
// 2 Dec 2026: price = base (the branch's price for the unit type) + the type's price; Standard cleaning is the base. Never below RM0.
// KEEP IN STEP with the PMS lib/cleaning.js (BASE_TYPE, typeAdd, priceWith, withBase).
const BASE_TYPE = 'standard';
const r2 = n => Math.round(n * 100) / 100;
const typeAdd = t => (!t || t.id === BASE_TYPE ? 0 : r2(Number(t.price) || 0));
const priceWith = (base, t) => (base == null || !Number.isFinite(Number(base)) ? null : Math.max(0, r2(Number(base) + typeAdd(t))));
const withBase = types => {
  const list = (types || []).filter(t => t && t.id !== BASE_TYPE);
  const base = (types || []).find(t => t && t.id === BASE_TYPE);
  return [{ id: BASE_TYPE, label: 'Standard cleaning', points: Number.isInteger(base?.points) ? base.points : 10, price: 0 }, ...list];
};
const int = (v, lo, hi, dflt) => (Number.isInteger(v) && v >= lo && v <= hi ? v : dflt);
// Same reading as loadHkConfig() in the PMS
function configOf(c = {}) {
  return {
    slots: Array.isArray(c.slots) && c.slots.length ? c.slots.filter(s => s && s.id && s.label) : DEFAULTS.slots,
    types: withBase(Array.isArray(c.types) ? c.types.filter(t => t && t.id && t.label) : []),
    days: Array.isArray(c.days) && c.days.length ? c.days.filter(Number.isInteger) : DEFAULTS.days,
    noticeDays: int(c.noticeDays, 0, 14, DEFAULTS.noticeDays), aheadDays: int(c.aheadDays, 1, 60, DEFAULTS.aheadDays),
    note: typeof c.note === 'string' ? c.note.slice(0, 500) : ''
  };
}
const addDays = (ymd, n) => new Date(Date.parse(ymd + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const isoDow = ymd => { const d = new Date(ymd + 'T00:00:00Z').getUTCDay(); return d === 0 ? 7 : d; };
const isDay = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '');
export const newId = () => { const a = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'; return [...randomBytes(20)].map(x => a[x % 62]).join(''); };

// ---------- sessions per property ----------
export const DEFAULT_CAP = { mode: 'hard', hard: 2, offset: 0 };
const capRule = c => (c && (c.mode === 'hard' || c.mode === 'soft') ? { mode: c.mode, hard: int(c.hard, 0, 50, 2), offset: int(c.offset, -50, 50, 0) } : null);
// The rule for one property on one day: the day's override, else the property's, else hard 2
export function capOf(capDoc, date) {
  const o = capRule(capDoc?.days?.[date]);
  return o ? { ...o, override: true } : { ...(capRule(capDoc) || DEFAULT_CAP), override: false };
}
// How many cleanings one session can take. hk = Set of housekeeper uids (the roster can also hold Maintenance staff).
export function slotCap(rule, entries, hk, propertyId, slotId) {
  if (rule.mode === 'hard') return rule.hard;
  const ids = new Set();
  for (const e of entries || []) if (e && e.propertyId === propertyId && hk.has(e.uid) && ((e.shift || 'full') === 'full' || e.shift === slotId)) ids.add(e.uid);
  return ids.size ? Math.max(0, ids.size + rule.offset) : 0;
}
// When a session starts (ms), from its time text: "9:00 AM to 1:00 PM", "9am", "14:00". No time = the start of the day.
export function sessionStart(date, slotTime) {
  const t = String(slotTime || '');
  let h = 0, m = 0, x = /(\d{1,2})(?::(\d{2}))?\s*([ap])\.?\s*m/i.exec(t);
  if (x) { h = (+x[1] % 12) + (/p/i.test(x[3]) ? 12 : 0); m = +(x[2] || 0); }
  else if ((x = /\b(\d{1,2}):(\d{2})\b/.exec(t))) { h = +x[1]; m = +x[2]; }
  if (h > 23 || m > 59) { h = 0; m = 0; }
  return Date.parse(`${date}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00+08:00`);
}
const CUTOFF_MS = 24 * 3600e3;

let hkCache = { at: 0, set: null };
async function housekeepers() {
  if (hkCache.set && Date.now() - hkCache.at < 300000) return hkCache.set;
  const list = await query(pms(), 'users', [['role', 'EQUAL', 'housekeeping']], 1000, ['active']);
  hkCache = { at: Date.now(), set: new Set(list.filter(u => u.active !== false).map(u => u.id)) };
  return hkCache.set;
}

// ---------- the request's state ----------
// 7 Dec 2026: a QR receipt Accounting rejected (PMS Offline Payments) counts as not paid: the tenant pays again, can cancel,
// and the new payment replaces offlinePaymentId (the rejected one stays in Offline Payments). ctx() sets r.payRejected.
// 7 Dec 2026: 'bank' (bank transfer to a branch account) works like 'qr': paid on the portal after Operations accept, with a receipt.
const online = r => r?.payMethod === 'qr' || r?.payMethod === 'bank';
const paidOf = r => online(r) && !!r.offlinePaymentId && !r.payRejected;
const beforeCutoff = r => Date.now() <= sessionStart(r.date, r.slotTime) - CUTOFF_MS;
const blocking = r => !!r && (OPEN.includes(r.status) || (r.status === 'rejected' && paidOf(r)));
const canChange = r => !!r && ((OPEN.includes(r.status) && beforeCutoff(r)) || (r.status === 'rejected' && paidOf(r)));
const canCancel = r => !!r && OPEN.includes(r.status) && !paidOf(r) && beforeCutoff(r);
const needsPay = r => !!r && r.status === 'assigned' && online(r) && (!r.offlinePaymentId || !!r.payRejected);
const confirmed = b => lower(b.status) !== 'pending';   // 'pending' = Awaiting payment on the PMS

// Everything about one booking's cleaning, read once per call
async function ctx(b) {
  const k = pms();
  const [cfgDoc, cap, hk, open, mine] = await Promise.all([
    getDoc(k, 'config/housekeeping'), b.propertyId ? getDoc(k, `hkCapacity/${b.propertyId}`) : null, housekeepers(),
    b.propertyId ? query(k, 'cleaningRequests', [['propertyId', 'EQUAL', b.propertyId], ['status', 'IN', OPEN]], 1000) : [],
    query(k, 'cleaningRequests', [['linkId', 'EQUAL', `bk_${b.id}`]], 100)]);
  const cur = mine.sort((x, y) => String(y.createdAt || '').localeCompare(String(x.createdAt || '')))[0] || null;
  // The current request's QR / bank payment, once (status for show(); Rejected frees it to be paid again)
  const pay = online(cur) && cur.offlinePaymentId ? await getDoc(k, `offlinePayments/${cur.offlinePaymentId}`).catch(() => null) : null;
  if (cur) cur.payRejected = pay?.status === 'Rejected';
  return { k, cfg: configOf(cfgDoc || {}), cap, hk, open, cur, pay };
}
// The days the tenant may pick: check-in day to check-out day, notice / ahead days and open weekdays from the settings
function pickDays(cfg, b, today = myDay()) {
  const from = [addDays(today, cfg.noticeDays), day(b.arrival)].sort()[1], last = [addDays(today, cfg.aheadDays), day(b.departure)].sort()[0], out = [];
  if (!isDay(from) || !isDay(last)) return out;
  for (let d = from; d <= last; d = addDays(d, 1)) if (cfg.days.includes(isoDow(d))) out.push(d);
  return out;
}
// Free places per day and session: [{ date, slots: { slotId: free } }]. exceptId = a request that should not count (being changed).
async function availability(c, b, days, exceptId = '') {
  if (!days.length) return [];
  const roster = await batchGet(c.k, days.map(d => `housekeepingRoster/${d}`));
  return days.map(date => {
    const rule = capOf(c.cap, date), entries = roster[`housekeepingRoster/${date}`]?.entries || [];
    const slots = Object.fromEntries(c.cfg.slots.map(s => {
      const used = c.open.filter(r => r.id !== exceptId && r.date === date && r.slotId === s.id).length;
      return [s.id, Math.max(0, slotCap(rule, entries, c.hk, b.propertyId, s.id) - used)];
    }));
    return { date, slots };
  });
}

// The branch's bank accounts the tenant may pay into: the first (accountName / bankName / accountNo, logo bankLogo) then accounts[].
// Shared with _bills.js. KEEP IN STEP with the PMS src/lib/branch-pay.js validLogo / MAX_ACCOUNTS.
const logoOk = v => (typeof v === 'string' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v) && v.length <= 80000 ? v : '');
const acctOf = (x, lg, logos) => ({ accountName: String(x?.accountName || '').slice(0, 100), bankName: String(x?.bankName || '').slice(0, 60), accountNo: String(x?.accountNo || '').slice(0, 30), logo: logos ? logoOk(lg) : '' });
export const bankAccounts = (bp, logos = true) => (bp ? [acctOf(bp, bp.bankLogo, logos), ...(Array.isArray(bp.accounts) ? bp.accounts.slice(0, 4).map(x => acctOf(x, x?.logo, logos)) : [])].filter(x => x.accountNo) : []);

// ---------- price and QR (KEEP IN STEP with lib/branch-pay.js typeKey / startPrice in the PMS) ----------
const typeKey = t => String(t || '').toLowerCase().replace(/[^a-z0-9]/g, '') || 'typenotset';
function startPrice(type) {
  const t = String(type || '').toLowerCase();
  if (t.includes('dual') || t.includes('penthouse')) return 150;
  const m = /(\d+)\s*-?\s*(b|br|bed|bedroom|bedrooms)\b/.exec(t);
  return m && +m[1] >= 3 ? 150 : 100;
}
// withQr = the tenant has to pay now: the QR picture and the bank logos come too
async function payInfo(b, withQr) {
  const k = pms();
  const [unit, branches] = await Promise.all([b.unitId ? getDoc(k, `units/${b.unitId}`) : null,
    b.propertyId ? query(k, 'branches', [['propertyIds', 'ARRAY_CONTAINS', b.propertyId]], 20) : []]);
  const br = branches.find(x => x.active !== false) || branches[0];
  const bp = br ? await getDoc(k, `branchPay/${br.id}`) : null;
  const type = String(unit?.info?.type || '').trim(), key = typeKey(type);
  const row = (Array.isArray(bp?.prices) ? bp.prices : []).find(x => x && typeKey(x.type) === key);
  let amount = Number(row?.amount);
  if (!row || !Number.isFinite(amount) || amount < 0) amount = startPrice(type);
  const qr = withQr && bp?.hasQr ? String((await getDoc(k, `branchPay/${br.id}/files/qr`))?.data || '') : '';
  const accounts = bankAccounts(bp, withQr);
  return { amount: Math.round(amount * 100) / 100, accountName: bp?.accountName || '', qrOk: !!bp?.hasQr, qr, bankOk: accounts.length > 0, accounts };
}

// ---------- Drive: the payment screenshot (same folders as the PMS: Offline Payments / <month> / "<label> (<last 5 of id>)") ----------
export const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const qs = s => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthFolder = () => { const d = new Date(Date.now() + 8 * 3600e3); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')} ${MONTHS[d.getUTCMonth()]}`; };
export async function folder(tok, parent, name, create = true) {
  const url = `${DRIVE_API}/files?q=${encodeURIComponent(`'${qs(parent)}' in parents and name='${qs(name)}' and mimeType='application/vnd.google-apps.folder' and trashed=false`)}&fields=files(id)&supportsAllDrives=true&includeItemsFromAllDrives=true`;
  const found = (await (await dg(url, tok)).json()).files?.[0];
  if (found || !create) return found?.id || '';
  return (await (await dg(`${DRIVE_API}/files?supportsAllDrives=true&fields=id`, tok, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder', parents: [parent] }) })).json()).id;
}
export async function payFolder(tok, payId, label, month, create = true) {
  const kind = await folder(tok, driveRoot('finance'), 'Offline Payments', create); if (!kind) return '';   // tok = driveToken('finance')
  const m = await folder(tok, kind, month, create); if (!m) return '';
  const tag = payId.slice(-5);
  const url = `${DRIVE_API}/files?q=${encodeURIComponent(`'${m}' in parents and name contains '(${tag})' and mimeType='application/vnd.google-apps.folder' and trashed=false`)}&fields=files(id)&supportsAllDrives=true&includeItemsFromAllDrives=true`;
  const found = (await (await dg(url, tok)).json()).files?.[0];
  if (found || !create) return found?.id || '';
  return folder(tok, m, `${String(label).replace(/[\\/'"]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)} (${tag})`);
}

// ---------- what the tenant sees ----------
async function show(c, r) {
  if (!r) return null;
  let payStatus = '', payRejectReason = '';
  if (online(r) && r.offlinePaymentId) {
    const p = r === c.cur ? c.pay : await getDoc(c.k, `offlinePayments/${r.offlinePaymentId}`).catch(() => null);
    payStatus = p?.status || 'Pending';
    if (payStatus === 'Rejected') payRejectReason = String(p?.rejectReason || '').slice(0, 500);   // 7 Dec 2026: Accounting rejected the QR receipt
  }
  return { id: r.id, status: r.status, date: r.date, slotId: r.slotId, slotLabel: r.slotLabel || '', slotTime: r.slotTime || '', typeLabel: r.typeLabel || '',
    payMethod: r.payMethod || '', amount: Number.isFinite(r.amount) ? r.amount : null, paid: paidOf(r), payStatus, payRejectReason,
    rejectReason: r.status === 'rejected' ? r.rejectReason || '' : '', cancelledByTenant: r.status === 'cancelled' && /tenant/i.test(r.closedByName || ''),
    canChange: canChange(r), canCancel: canCancel(r), needsPay: needsPay(r),
    review: reviewOf(r), canReview: canReview(r),
    changeUntil: OPEN.includes(r.status) ? new Date(sessionStart(r.date, r.slotTime) - CUTOFF_MS).toISOString() : '' };
}

// GET-like: everything the Cleaning page needs
export async function cleaningInfo(b) {
  const c = await ctx(b);
  if (!confirmed(b)) return { enabled: false, reason: 'You can ask for a cleaning once your booking is confirmed.', request: await show(c, c.cur) };
  const days = await availability(c, b, pickDays(c.cfg, b), canChange(c.cur) ? c.cur.id : '');
  const pay = await payInfo(b, needsPay(c.cur)).catch(e => { console.error('[tenant cleaning] price', e.message); return { amount: null, accountName: '', qrOk: false, qr: '', bankOk: false, accounts: [] }; });
  return { enabled: true, slots: c.cfg.slots.map(s => ({ id: s.id, label: s.label, time: s.time || '' })), types: c.cfg.types.map(t => ({ id: t.id, label: t.label, add: typeAdd(t) })),
    note: c.cfg.note, days, request: await show(c, c.cur), canNew: !blocking(c.cur), pay };
}

// A PMS notification (same fields as services/notificationService.js): to a role, or to one person (uid)
const note = (role, uid, title, message, refId, extra = {}) => ({
  path: `notifications/${newId()}`, exists: false, now: ['createdAt'],
  data: { recipientUid: uid || null, recipientRole: uid ? null : role, title: title.slice(0, 200), message: message.slice(0, 600), type: 'cleaning',
    link: uid ? '/Housekeeping/tasks' : '/Operations/housekeeping/requests', refId, readBy: [], starredBy: [], createdByUid: null, createdByName: 'Tenant portal', ...extra } });
const dayText = d => { const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']; return isDay(d) ? `${+d.slice(8, 10)} ${M[+d.slice(5, 7) - 1]}` : d; };
// The day and session asked for must be pickable and have a free place
async function checkPick(c, b, date, slotId, exceptId) {
  if (!pickDays(c.cfg, b).includes(date)) throw new HttpError(400, 'That day can no longer be picked. Please choose another day.');
  const slot = c.cfg.slots.find(s => s.id === slotId);
  if (!slot) throw new HttpError(400, 'Please choose a time.');
  const [a] = await availability(c, b, [date], exceptId);
  if (!(a?.slots[slotId] > 0)) throw new HttpError(409, 'That time is full now. Please choose another time or day.');
  return slot;
}
async function contactOf(b) {
  const p = [`offlineBookings/${b.id}/private/contact`, ...(b.tenantId ? [`tenants/${b.tenantId}/private/contact`] : [])];
  const d = await batchGet(pms(), p);
  return d[p[1]] || d[p[0]] || {};
}

export async function requestCleaning(b, body) {
  if (!confirmed(b)) throw new HttpError(400, 'You can ask for a cleaning once your booking is confirmed.');
  const c = await ctx(b);
  if (blocking(c.cur)) throw new HttpError(409, 'You already have a cleaning request. You can ask for another once it is done.');
  const date = String(body.date || ''), slot = await checkPick(c, b, date, String(body.slotId || ''), '');
  const type = c.cfg.types.find(t => t.id === String(body.typeId || '')) || (c.cfg.types.length === 1 ? c.cfg.types[0] : null);
  if (!type) throw new HttpError(400, 'Please choose the type of cleaning.');
  const payMethod = String(body.payMethod || '');
  if (!['cash', 'qr', 'bank'].includes(payMethod)) throw new HttpError(400, 'Please choose how you will pay: Cash, QR or bank transfer.');
  const pay = await payInfo(b, false);
  if (payMethod === 'qr' && !pay.qrOk) throw new HttpError(400, 'QR payment is not available for this unit. Please choose another way.');
  if (payMethod === 'bank' && !pay.bankOk) throw new HttpError(400, 'Bank transfer is not available for this unit. Please choose another way.');
  const phone = String(body.phone || '').trim().slice(0, 30), notes = String(body.notes || '').trim().slice(0, 500);
  if (phone && !/^[0-9+()\-\s]{6,30}$/.test(phone)) throw new HttpError(400, 'Check the phone number.');
  const who = await contactOf(b), name = String(who.name || '').trim().slice(0, 120) || 'Tenant';
  const id = newId(), lock = await getDocTimed(c.k, `tenantCleaning/${b.id}`);
  const rec = { linkId: `bk_${b.id}`, source: 'portal', status: 'pending', propertyId: b.propertyId || '', propertyName: b.propertyName || '', unitId: b.unitId || '', unitCode: b.unitCode || '',
    tenantName: name, phone: phone || String(who.phone || '').slice(0, 30), bookingRef: String(b.bookingNo || '').slice(0, 60),
    date, slotId: slot.id, slotLabel: String(slot.label).slice(0, 40), slotTime: String(slot.time || '').slice(0, 60), typeId: type.id, typeLabel: String(type.label).slice(0, 60),
    points: Number.isFinite(type.points) ? type.points : 0, notes, payMethod, amount: priceWith(pay.amount, type), offlinePaymentId: '', createdBy: '', createdByName: 'Tenant portal', updatedBy: '', updatedByName: 'Tenant portal' };
  await commit(c.k, [
    { path: `cleaningRequests/${id}`, data: rec, exists: false, now: ['createdAt', 'updatedAt'] },
    { path: `tenantCleaning/${b.id}`, data: { lastRequestId: id, bookingNo: rec.bookingRef }, ...(lock ? { updateTime: lock.updateTime } : { exists: false }) },
    note('operations', null, `Cleaning request: ${rec.unitCode || 'a unit'}`, `${name} (booking ${rec.bookingRef}) asked for ${type.label} on ${dayText(date)} (${slot.label}), paying by ${payMethod === 'qr' ? 'QR after you accept' : payMethod === 'bank' ? 'bank transfer after you accept' : 'cash after the cleaning'}. Review it on Cleaning Requests.`, id)]);
}

export async function changeCleaning(b, body) {
  const c = await ctx(b), r = c.cur;
  if (!canChange(r)) throw new HttpError(400, 'This cleaning can no longer be changed here (24 hours before it starts). Please contact Widebed.');
  const date = String(body.date || ''), slotId = String(body.slotId || '');
  if (OPEN.includes(r.status) && date === r.date && slotId === r.slotId) throw new HttpError(400, 'That is already the day and time of your cleaning. Please choose a different one.');
  const slot = await checkPick(c, b, date, slotId, r.id);
  const t = await getDocTimed(c.k, `cleaningRequests/${r.id}`);
  const writes = [{ path: `cleaningRequests/${r.id}`, mask: true, updateTime: t.updateTime, now: ['updatedAt'],
    data: { date, slotId: slot.id, slotLabel: String(slot.label).slice(0, 40), slotTime: String(slot.time || '').slice(0, 60), status: 'pending',
      assignedUid: '', assignedName: '', assignedBy: '', assignedByName: '', rejectReason: '', updatedBy: '', updatedByName: 'Tenant portal' } },
    note('operations', null, `Cleaning changed: ${r.unitCode || 'a unit'}`, `${r.tenantName || 'The tenant'} moved their cleaning from ${dayText(r.date)} (${r.slotLabel}) to ${dayText(date)} (${slot.label})${paidOf(r) ? ' (already paid)' : ''}. Please accept it again on Cleaning Requests.`, r.id)];
  if (r.status === 'assigned' && r.assignedUid) writes.push(note('', r.assignedUid, `Cleaning moved: ${r.unitCode || ''}`, `The tenant moved the cleaning on ${dayText(r.date)} (${r.slotLabel}). It is no longer yours unless Operations assign it again.`, r.id));
  await commit(c.k, writes);
}

export async function cancelCleaning(b) {
  const c = await ctx(b), r = c.cur;
  if (paidOf(r)) throw new HttpError(400, 'A paid cleaning cannot be cancelled. You can change the day instead.');
  if (!canCancel(r)) throw new HttpError(400, 'This cleaning can no longer be cancelled here (24 hours before it starts). Please contact Widebed.');
  const t = await getDocTimed(c.k, `cleaningRequests/${r.id}`);
  const writes = [{ path: `cleaningRequests/${r.id}`, mask: true, updateTime: t.updateTime, now: ['closedAt', 'updatedAt'],
    data: { status: 'cancelled', closedBy: '', closedByName: 'Tenant (portal)', updatedBy: '', updatedByName: 'Tenant portal' } },
    note('operations', null, `Cleaning cancelled: ${r.unitCode || 'a unit'}`, `${r.tenantName || 'The tenant'} cancelled the cleaning on ${dayText(r.date)} (${r.slotLabel}).`, r.id)];
  if (r.status === 'assigned' && r.assignedUid) writes.push(note('', r.assignedUid, `Cleaning cancelled: ${r.unitCode || ''}`, `The tenant cancelled the cleaning on ${dayText(r.date)} (${r.slotLabel}).`, r.id));
  await commit(c.k, writes);
}

// ---------- QR or bank transfer payment after Operations accept ----------
const PAY_ID = /^[A-Za-z0-9]{20}$/, MONTH_OK = /^\d{4}-\d{2} [A-Za-z]+$/;
const signPay = (reqId, payId, month) => createHmac('sha256', process.env.TENANT_SESSION_SECRET || '').update(`cleaning-pay:${reqId}:${payId}:${month}`).digest('base64url').slice(0, 32);
const payLabel = r => `${myDay()} Cleaning ${r.unitCode || ''} ${r.tenantName || ''}`;
// Opens a Drive upload for the payment screenshot. Sending back the payId / month / sig it gave adds to the same folder.
export async function cleaningSlip(b, body, origin) {
  const c = await ctx(b), r = c.cur;
  if (!needsPay(r)) throw new HttpError(400, 'There is no payment to make right now.');
  const mime = String(body.mimeType || '');
  if (!/^image\/(?!svg)[a-z0-9.+-]+$/i.test(mime) && mime !== 'application/pdf') throw new HttpError(400, 'Upload a picture or PDF of your payment.');
  if (!(Number(body.size) > 0) || Number(body.size) > 10 * 1024 * 1024) throw new HttpError(400, 'That file is too big (10 MB at most).');
  const again = PAY_ID.test(String(body.payId || '')) && MONTH_OK.test(String(body.month || '')) && String(body.sig || '') === signPay(r.id, body.payId, body.month);
  const payId = again ? String(body.payId) : newId(), month = again ? String(body.month) : monthFolder();
  const tok = await driveToken('finance'), folderId = await payFolder(tok, payId, payLabel(r), month);
  const s = await dg(`${UPLOAD}/files?uploadType=resumable&supportsAllDrives=true&fields=id`, tok, { method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': mime, 'X-Upload-Content-Length': String(Number(body.size)), ...(origin ? { Origin: origin } : {}) },
    body: JSON.stringify({ name: String(body.name || 'payment').replace(/[\\/]/g, '_').slice(0, 120), parents: [folderId] }) });
  return { uploadUrl: s.headers.get('location'), payId, month, sig: signPay(r.id, payId, month) };
}
// After the upload: the payment goes to Offline Payments as Pending for Finance, and the request is marked paid
export async function cleaningPaid(b, body) {
  const c = await ctx(b), r = c.cur;
  if (!needsPay(r)) throw new HttpError(400, 'There is no payment to make right now.');
  // 7 Dec 2026: how they paid (QR or bank transfer; either works, whatever they picked at first) and, for a bank transfer, which account
  const method = ['qr', 'bank'].includes(String(body.method || '')) ? String(body.method) : r.payMethod;
  const payId = String(body.payId || ''), month = String(body.month || '');
  if (!PAY_ID.test(payId) || !MONTH_OK.test(month) || String(body.sig || '') !== signPay(r.id, payId, month)) throw new HttpError(400, 'Please upload the screenshot of your payment.');
  const tok = await driveToken('finance'), folderId = await payFolder(tok, payId, payLabel(r), month, false);
  const files = folderId ? ((await (await dg(`${DRIVE_API}/files?q=${encodeURIComponent(`'${folderId}' in parents and trashed=false`)}&fields=files(id)&pageSize=5&supportsAllDrives=true&includeItemsFromAllDrives=true`, tok)).json()).files || []) : [];
  if (!files.length) throw new HttpError(400, 'Please upload the screenshot of your payment.');
  const [prop, t, pay] = await Promise.all([b.propertyId ? getDoc(c.k, `properties/${b.propertyId}`) : null, getDocTimed(c.k, `cleaningRequests/${r.id}`),
    method === 'bank' ? payInfo(b, false).catch(() => null) : null]);
  let to = '';
  if (method === 'bank') {
    const accts = pay?.accounts || [], i = Number(body.account), a = Number.isInteger(i) && i >= 0 && accts[i] ? accts[i] : accts[0];
    if (a) to = ` to ${[a.bankName, a.accountNo].filter(Boolean).join(' ')}`;
  }
  const how = method === 'bank' ? 'bank transfer' + to : 'QR';
  const state = prop?.state || prop?.info?.state || '', amount = Number.isFinite(r.amount) ? r.amount : 0;
  await commit(c.k, [
    { path: `offlinePayments/${payId}`, exists: false, now: ['createdAt'], data: { ...(state ? { state } : {}), kind: 'cleaning', cleaningRequestId: r.id, date: myDay(), amount,
      propertyId: r.propertyId || '', propertyName: r.propertyName || '', unitCode: r.unitCode || '', guest: r.tenantName || '',
      purpose: `Cleaning on ${r.date} (${r.slotLabel})${r.bookingRef ? ', booking ' + r.bookingRef : ''}, paid by ${how} on the tenant portal`.slice(0, 300),
      mode: method === 'bank' ? 'Bank transfer' : 'Online banking / QR', bankRef: '', docsLink: `https://drive.google.com/drive/folders/${folderId}`, remarks: '', status: 'Pending', verifiedByName: '', verifiedDate: '',
      createdBy: '', submittedByName: 'Tenant portal' } },
    { path: `cleaningRequests/${r.id}`, mask: true, updateTime: t.updateTime, now: ['updatedAt'], data: { offlinePaymentId: payId, payMethod: method, updatedBy: '', updatedByName: 'Tenant portal' } },
    note('finance', null, `${method === 'bank' ? 'Bank transfer' : 'QR payment'} to check: cleaning ${r.unitCode || ''}`, `${r.tenantName || 'A tenant'} paid RM ${amount.toFixed(2)} by ${how} for a cleaning on ${dayText(r.date)}${r.payRejected ? ' (new receipt after the last one was rejected)' : ''}. Check it on Offline Payments.`, payId,
      { type: 'payment', link: '/Finance/offline-payments' }),
    note('operations', null, `Paid: cleaning ${r.unitCode || ''}`, `${r.tenantName || 'The tenant'} paid the cleaning on ${dayText(r.date)} (${r.slotLabel}) by ${method === 'bank' ? 'bank transfer' : 'QR'}. Finance will check it.`, r.id)]);
}

// 7 Dec 2026 (Khairul): an accepted cleaning not paid yet (or whose receipt Accounting rejected) can be paid in cash instead:
// payMethod becomes 'cash' and the housekeeper collects it after the cleaning (Mark done with the cash photo, as before).
// A rejected payment stays in Offline Payments; offlinePaymentId is cleared so it no longer belongs to this request.
export async function cleaningCash(b) {
  const c = await ctx(b), r = c.cur;
  if (!needsPay(r)) throw new HttpError(400, 'There is no payment to make right now.');
  const t = await getDocTimed(c.k, `cleaningRequests/${r.id}`);
  const amt = Number.isFinite(r.amount) ? ` (RM ${r.amount.toFixed(2)})` : '';
  const writes = [{ path: `cleaningRequests/${r.id}`, mask: true, updateTime: t.updateTime, now: ['updatedAt'],
    data: { payMethod: 'cash', offlinePaymentId: '', updatedBy: '', updatedByName: 'Tenant portal' } },
    note('operations', null, `Cash instead: cleaning ${r.unitCode || ''}`.trim(), `${r.tenantName || 'The tenant'} will pay the cleaning on ${dayText(r.date)} (${r.slotLabel}) in cash${amt} to the housekeeper after the cleaning, instead of ${r.payMethod === 'bank' ? 'bank transfer' : 'QR'}.`, r.id)];
  if (r.assignedUid) writes.push(note('', r.assignedUid, `Collect cash: ${r.unitCode || ''}`.trim(), `The tenant will pay the cleaning on ${dayText(r.date)} (${r.slotLabel}) in cash${amt}. Please collect it after the cleaning.`, r.id));
  await commit(c.k, writes);
}

// ---------- the tenant's review after the cleaning (8 Dec 2026, Khairul) ----------
// Once a cleaning is Done, the tenant may rate it once: 1 to 5 stars, a comment (optional, 500 characters) and up to 5 photos
// (optional). Final once sent. Kept on the request as tenantReview { stars, comment, photos: [{ name, url }], driveFolderId }
// with tenantReviewAt. The PMS rules need no change: staff can only update open requests (pending / assigned), never a done
// one, and only this server writes these fields. The review card shows on the last cleaning until the tenant asks for another.
// Operations are notified; 1 or 2 stars say "Low rating" in the notification title.
// Photos go to Widebed PMS Files / Cleaning Reviews / <month> / "Cleaning review <unit> <date> (<last 5 of request id>)".
const MAX_REVIEW_PHOTOS = 5, REVIEW_PHOTO_BYTES = 10 * 1024 * 1024;
const canReview = r => !!r && r.status === 'done' && !r.tenantReview;
// The photos come as short-lived signed links to /api/file?k=review (api/file.js checks the file is still in the review's folder)
const REVIEW_FILE_HOURS = 2;
export const signReviewFile = (reqId, fileId, exp) => createHmac('sha256', process.env.TENANT_SESSION_SECRET || '').update(`review-file:${reqId}:${fileId}:${exp}`).digest('base64url').slice(0, 32);
const driveFileId = url => /\/file\/d\/([A-Za-z0-9_-]{10,80})/.exec(String(url || ''))?.[1] || '';
function reviewOf(r) {
  const v = r?.tenantReview;
  if (!v) return null;
  // Rounded to the hour, so the links stay the same over the page's quiet refreshes (every ~10 s) and the pictures don't reload
  const exp = (Math.floor(Date.now() / 3600e3) + REVIEW_FILE_HOURS + 1) * 3600e3;
  const photos = (Array.isArray(v.photos) ? v.photos : []).map(f => ({ name: String(f?.name || 'Photo'), id: driveFileId(f?.url) })).filter(f => f.id)
    .map(f => ({ name: f.name, url: `/api/file?k=review&id=${encodeURIComponent(r.id)}&f=${encodeURIComponent(f.id)}&e=${exp}&s=${signReviewFile(r.id, f.id, exp)}` }));
  return { stars: Number(v.stars) || 0, comment: String(v.comment || ''), photos, at: String(r.tenantReviewAt || '') };
}
const signReview = (reqId, month) => createHmac('sha256', process.env.TENANT_SESSION_SECRET || '').update(`cleaning-review:${reqId}:${month}`).digest('base64url').slice(0, 32);
// The month this server gave out for this request's photos, or '' when it was not signed by it
function reviewMonth(r, body) {
  const month = String(body.month || ''), sig = Buffer.from(String(body.sig || ''));
  if (!MONTH_OK.test(month)) return '';
  const want = Buffer.from(signReview(r.id, month));
  return sig.length === want.length && timingSafeEqual(sig, want) ? month : '';
}
async function reviewFolder(tok, r, month, create) {
  const kind = await folder(tok, driveRoot(), 'Cleaning Reviews', create); if (!kind) return '';
  const m = await folder(tok, kind, month, create); if (!m) return '';
  const tag = `(${r.id.slice(-5)})`;
  const hit = (await listFolder(tok, m)).find(f => String(f.name || '').endsWith(tag));
  if (hit || !create) return hit?.id || '';
  const unit = String(r.unitCode || '').replace(/[\/'"]/g, ' ').trim().slice(0, 40);
  return folder(tok, m, `Cleaning review ${unit} ${r.date || ''} ${tag}`.replace(/\s+/g, ' '));
}
// Opens a Drive upload for one review photo. Sending back the month / sig it gave adds to the same folder.
export async function cleaningReviewPhoto(b, body, origin) {
  const c = await ctx(b), r = c.cur;
  if (!canReview(r)) throw new HttpError(400, 'There is no cleaning to review right now.');
  const mime = String(body.mimeType || ''), size = Number(body.size);
  if (!/^image\/(?!svg)[a-z0-9.+-]+$/i.test(mime)) throw new HttpError(400, 'Photos only, please.');
  if (!(size > 0) || size > REVIEW_PHOTO_BYTES) throw new HttpError(400, 'That photo is too big (10 MB at most).');
  const old = reviewMonth(r, body), month = old || monthFolder();
  const tok = await driveToken(), folderId = await reviewFolder(tok, r, month, true);
  if (old && (await listFolder(tok, folderId)).length >= MAX_REVIEW_PHOTOS) throw new HttpError(400, `Up to ${MAX_REVIEW_PHOTOS} photos.`);
  const s = await dg(`${UPLOAD}/files?uploadType=resumable&supportsAllDrives=true&fields=id`, tok, { method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': mime, 'X-Upload-Content-Length': String(size), ...(origin ? { Origin: origin } : {}) },
    body: JSON.stringify({ name: String(body.name || 'photo.jpg').replace(/[\/]/g, '_').slice(-80), parents: [folderId], appProperties: { pms: 'cleaning-reviews' } }) });
  return { uploadUrl: s.headers.get('location'), month, sig: signReview(r.id, month) };
}
export async function reviewCleaning(b, body) {
  const c = await ctx(b), r = c.cur;
  if (!canReview(r)) throw new HttpError(400, r?.tenantReview ? 'You have already reviewed this cleaning.' : 'There is no cleaning to review right now.');
  const stars = Number(body.stars);
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) throw new HttpError(400, 'Please pick 1 to 5 stars.');
  const comment = String(body.comment || '').replace(/\r\n?/g, '\n').trim().slice(0, 500);
  // Photos: read from the Drive folder this server gave out, so nothing else can be attached
  let photos = [], driveFolderId = '';
  if (body.month) {
    const month = reviewMonth(r, body);
    const tok = month && await driveToken();
    driveFolderId = month ? await reviewFolder(tok, r, month, false) : '';
    const files = driveFolderId ? await listFolder(tok, driveFolderId) : [];
    if (!files.length) throw new HttpError(400, 'Your photos did not arrive. Please add them again.');
    photos = files.slice(0, MAX_REVIEW_PHOTOS).reverse().map(f => ({ name: String(f.name).slice(-80), url: `https://drive.google.com/file/d/${f.id}/view` }));
  }
  const t = await getDocTimed(c.k, `cleaningRequests/${r.id}`);
  if (t?.data?.tenantReview) throw new HttpError(409, 'You have already reviewed this cleaning.');
  const low = stars <= 2, starText = `${stars} star${stars === 1 ? '' : 's'}`;
  const extra = [comment ? `"${comment.slice(0, 200)}"` : '', photos.length ? `${photos.length} photo${photos.length === 1 ? '' : 's'}` : ''].filter(Boolean).join(', ');
  await commit(c.k, [
    { path: `cleaningRequests/${r.id}`, mask: true, updateTime: t.updateTime, now: ['tenantReviewAt'],
      data: { tenantReview: { stars, comment, photos, driveFolderId, ...(driveFolderId ? { driveFolderUrl: `https://drive.google.com/drive/folders/${driveFolderId}` } : {}) } } },
    note('operations', null, `${low ? 'Low rating' : 'Cleaning review'} (${starText}): ${r.unitCode || 'a unit'}`,
      `${r.tenantName || 'The tenant'} rated the cleaning on ${dayText(r.date)} (${r.slotLabel})${r.assignedName ? ' by ' + r.assignedName : ''} ${starText}${extra ? ': ' + extra : '.'}`, r.id)]);
}
