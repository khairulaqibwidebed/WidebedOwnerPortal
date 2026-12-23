// Tenant portal: Utility bills (7 Dec 2026, Khairul). Used by api/tenant.js (actions bills, billSlip, billPaid).
//
// Flow (decided by Khairul 7 Dec 2026):
//   1. Operations save a utility bill on a booking in the PMS (Utility Forms, or the Utilities part of an offline payment):
//      utilityBills/{id} { bookingId, lines [{ kind, from, to, amount }], total, paid, status }. The tenant sees it here at once
//      (read live, nothing is sent or copied).
//   2. The tenant ticks the bills to pay and pays by the branch QR or by bank transfer to the branch account (no payment
//      gateway), then uploads the receipt.
//   3. That makes offlinePayments/{payId} 'Pending' for Accounting, with tenantBills [{ billId, amount }] and an EMPTY Utilities
//      part (bills: [], billIds: []), so the bills stay Unpaid and nothing in the PMS counts it as rent.
//   4. Accounting check the money came in and set the payment to Checked on Offline Payments. The PMS then links the payment to
//      those bills in the same save (OfflinePayments.vue checkTenantBills) and the bills become Paid (or Partly paid).
//   While a payment waits, its bills show "Receipt sent, being checked" and can't be paid again here. If Accounting delete the
//   payment (the money never came), the bills can be paid again. Same if Accounting set it to Rejected with a reason (7 Dec 2026):
//   the tenant sees the reason on the bill and can pay or upload again.
//
// Bank details and QR: branchPay/{branchId} { accountName, bankName, accountNo, accounts (more accounts, 7 Dec), hasQr } and branchPay/{branchId}/files/qr
// (PMS Settings > Branch Management > Payment), for the branch that holds the booking's property.
import { createHmac } from 'node:crypto';
import { HttpError, pms, getDoc, query, commit, myDay, driveToken, dg, listFolder, DRIVE_API } from './_lib.js';
import { UPLOAD, monthFolder, payFolder, newId, bankAccounts } from './_cleaning.js';
// 15 Dec 2026 (Khairul): rent months on the same page and in the same payment (api/_rent.js)
import { rentState, rentShown, rentToPay, rentPayable, rentPicked, rentMonth, rentInvoice, receiptValues, receiptList, rentPaidBy } from './_rent.js';

// KEEP IN STEP with the PMS src/lib/utility-bills.js (KINDS, billOf, statusOf)
const KINDS = { electricity: 'Electricity', water: 'Water', sewerage: 'Sewerage', internet: 'Internet' };
const r2 = v => Math.round((Number(v) || 0) * 100) / 100;
const statusOf = (paid, total) => (paid > 0 && paid >= total - 0.005 ? 'paid' : paid > 0.004 ? 'partly' : 'unpaid');
function billOf(d) {
  let lines = Array.isArray(d.lines) ? d.lines.map(l => ({ kind: l.kind, from: l.from || '', to: l.to || '', amount: r2(l.amount) })) : null;
  if (!lines) lines = Object.keys(KINDS).filter(k => Number(d[k]) > 0).map(k => ({ kind: k, from: d[k + 'From'] || d.periodFrom || '', to: d[k + 'To'] || d.periodTo || '', amount: r2(d[k]) }));
  lines = lines.filter(l => l.amount > 0);
  const total = r2(d.total ?? lines.reduce((a, l) => a + l.amount, 0)), paid = r2(d.paid);
  return { id: d.id, lines, total, paid, left: r2(Math.max(0, total - paid)), status: statusOf(paid, total), lodgedAt: d.lodgedAt || d.createdAt || '',
    driveFolder: String(d.driveFolder || d.invoiceLink || ''), paymentIds: Array.isArray(d.paymentIds) ? d.paymentIds : [] };
}
const firstDate = b => b.lines.map(l => l.from).filter(Boolean).sort()[0] || '';
const dmy = d => (/^\d{4}-\d{2}-\d{2}$/.test(d || '') ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '?');
const money = n => `RM ${r2(n).toFixed(2)}`;
const WAITING = ['Pending', 'Unknown', 'Edited'];

// The booking's bills (newest first) and the tenant's portal payments still waiting for Accounting
async function ctx(b) {
  const k = pms();
  const [bills, pays] = await Promise.all([
    query(k, 'utilityBills', [['bookingId', 'EQUAL', b.id]], 200),
    query(k, 'offlinePayments', [['bookingId', 'EQUAL', b.id]], 500, ['status', 'tenantBills', 'billIds', 'parts', 'amount', 'date', 'mode', 'createdAt', 'rejectReason', 'verifiedDate',
      'forMonth', 'receiptNo', 'tenantRent', 'source', 'docsLink'])]);
  const list = bills.map(billOf).filter(x => x.total > 0)
    .sort((x, y) => firstDate(y).localeCompare(firstDate(x)) || String(y.lodgedAt).localeCompare(String(x.lodgedAt)));
  // A portal payment not yet linked (Checked links it, and then the bill's own paid amount shows it)
  const waiting = pays.filter(p => Array.isArray(p.tenantBills) && p.tenantBills.length && !(p.billIds || []).length && WAITING.includes(p.status));
  const held = {};
  for (const p of waiting) for (const x of p.tenantBills) held[x.billId] = r2((held[x.billId] || 0) + r2(x.amount));
  // 7 Dec 2026: receipts Accounting rejected (PMS Offline Payments, with a reason). They hold nothing, so the bill can be paid again.
  const rejected = pays.filter(p => Array.isArray(p.tenantBills) && p.tenantBills.length && !(p.billIds || []).length && p.status === 'Rejected')
    .sort((p, q) => String(q.verifiedDate || q.date || '').localeCompare(String(p.verifiedDate || p.date || '')));
  return { k, list, held, waiting, pays, rejected, rent: rentState(b, pays) };
}
// A payment the tenant sent from the portal: they may open what they attached (proofFiles below)
export const proofId = p => (p.source === 'tenantPortal' && p.docsLink ? p.id : '');
const billPart = (p, id) => r2(p.tenantBills.filter(t => t.billId === id).reduce((a, t) => a + (Number(t.amount) || 0), 0));
const rejText = p => String(p.rejectReason || '').slice(0, 500);

async function branchPay(b, withQr) {
  if (!b.propertyId) return null;
  const k = pms(), branches = await query(k, 'branches', [['propertyIds', 'ARRAY_CONTAINS', b.propertyId]], 20);
  const br = branches.find(x => x.active !== false) || branches[0];
  const bp = br ? await getDoc(k, `branchPay/${br.id}`) : null;
  if (!bp) return null;
  const qr = withQr && bp.hasQr ? String((await getDoc(k, `branchPay/${br.id}/files/qr`))?.data || '') : '';
  // 7 Dec 2026: every bank account the tenant may pick, with its logo (bankAccounts in _cleaning.js, shared with cleaning)
  const accounts = bankAccounts(bp);
  return { accountName: String(bp.accountName || ''), bankName: String(bp.bankName || ''), accountNo: String(bp.accountNo || ''), accounts, qrOk: !!bp.hasQr, qr };
}

// One bill as the tenant sees it
const shown = (c, x) => {
  const waiting = r2(Math.min(x.left, c.held[x.id] || 0));
  // The latest rejected receipt, only while the bill is still open and nothing newer is being checked
  const rj = x.left > 0.004 && waiting <= 0.004 ? c.rejected.find(p => p.tenantBills.some(t => t.billId === x.id)) : null;
  return { rejected: rj ? { date: rj.date || '', amount: billPart(rj, x.id), reason: rejText(rj) } : null, id: x.id, lines: x.lines.map(l => ({ kind: l.kind, label: KINDS[l.kind] || l.kind, from: l.from, to: l.to, amount: l.amount })),
    total: x.total, paid: x.paid, left: x.left, status: x.status, waiting, canPay: x.left > 0.004 && waiting < x.left - 0.004, lodgedAt: x.lodgedAt };
};

// What the Bills page needs
export async function billsInfo(b) {
  const c = await ctx(b);
  const bills = c.list.map(x => shown(c, x));
  const due = bills.some(x => x.canPay) || rentPayable(c.rent).length > 0;
  const pay = due ? await branchPay(b, true).catch(e => { console.error('[tenant bills] branch pay', e.message); return null; }) : null;
  const ways = { qr: !!pay?.qrOk && !!pay?.qr, bank: !!pay?.accounts?.length };
  return { bills, rent: rentShown(c.rent), paid: paidHistory(c), checking: checkingList(c), toPay: r2(bills.reduce((a, x) => a + (x.canPay ? x.left - x.waiting : 0), 0) + rentToPay(c.rent)),
    pay: due ? { ...ways, qr: ways.qr ? pay.qr : '', accountName: pay?.accountName || '', bankName: pay?.bankName || '', accountNo: pay?.accountNo || '', accounts: pay?.accounts || [] } : null };
}

// 15 Dec 2026 (Khairul, Paid tab style J1): the Checked payments on this booking, newest first, each with what it paid:
// rent months (api/_rent.js rentPaidBy) and utility bills (its Utilities part). A paid month or bill no payment names (paid by
// carry forward, or marked paid in the PMS without a payment) goes in a last group with no date.
function paidHistory(c) {
  const seenRent = new Set(), seenBill = new Set();
  const billItems = p => (Array.isArray(p.parts) ? p.parts : []).filter(t => t?.type === 'utilities').flatMap(t => t.bills || [])
    .map(t => ({ bill: c.list.find(x => x.id === t?.billId), amount: r2(t?.amount) })).filter(x => x.bill && x.amount > 0);
  const label = b => [...new Set(b.lines.map(l => KINDS[l.kind] || l.kind))].join(', ') || 'Utility bill';
  const span = b => ({ from: b.lines.map(l => l.from).filter(Boolean).sort()[0] || '', to: b.lines.map(l => l.to).filter(Boolean).sort().slice(-1)[0] || '' });
  const pays = c.pays.filter(p => p.status === 'Checked').map(p => {
    const rent = rentPaidBy(c.rent, p), bills = billItems(p);
    rent.forEach(x => seenRent.add(x.key)); bills.forEach(x => seenBill.add(x.bill.id));
    const items = [...rent.map(x => ({ type: 'rent', ...x })), ...bills.map(x => ({ type: 'bill', id: x.bill.id, kind: x.bill.lines[0]?.kind || '', label: label(x.bill), ...span(x.bill), amount: x.amount }))];
    return items.length ? { id: p.id, date: p.date || '', mode: p.mode || '', amount: r2(p.amount), receiptNo: p.receiptNo || '', proof: proofId(p), items } : null;
  }).filter(Boolean).sort((p, q) => String(q.date).localeCompare(String(p.date)));
  const otherRent = (c.rent?.months || []).filter(m => m.state === 'paid' && !seenRent.has(m.key)).map(m => ({ type: 'rent', key: m.key, label: m.label, from: m.from, to: m.to, amount: m.due }));
  const otherBills = c.list.filter(x => x.status === 'paid' && !seenBill.has(x.id)).map(x => ({ type: 'bill', id: x.id, kind: x.lines[0]?.kind || '', label: label(x), ...span(x), amount: x.total }));
  const other = [...otherRent, ...otherBills];
  return other.length ? [...pays, { id: 'other', date: '', mode: '', amount: r2(other.reduce((t, x) => t + x.amount, 0)), receiptNo: '', other: true, items: other }] : pays;
}

// 15 Dec 2026 (Khairul, To pay style K2): payments still waiting for Accounting (Pending, Unknown, Edited), newest first, each
// with the rent months and utility bills it covers (a tenant portal receipt: what the tenant ticked; else its lines).
function checkingList(c) {
  const label = b => [...new Set(b.lines.map(l => KINDS[l.kind] || l.kind))].join(', ') || 'Utility bill';
  const span = b => ({ from: b.lines.map(l => l.from).filter(Boolean).sort()[0] || '', to: b.lines.map(l => l.to).filter(Boolean).sort().slice(-1)[0] || '' });
  return c.pays.filter(p => WAITING.includes(p.status)).map(p => {
    const billParts = Array.isArray(p.tenantBills) && p.tenantBills.length && !(p.billIds || []).length ? p.tenantBills
      : (Array.isArray(p.parts) ? p.parts : []).filter(t => t?.type === 'utilities').flatMap(t => t.bills || []);
    const bills = billParts.map(t => ({ bill: c.list.find(x => x.id === t?.billId), amount: r2(t?.amount) })).filter(x => x.bill && x.amount > 0);
    const items = [...rentPaidBy(c.rent, p).map(x => ({ type: 'rent', ...x })),
      ...bills.map(x => ({ type: 'bill', id: x.bill.id, kind: x.bill.lines[0]?.kind || '', label: label(x.bill), ...span(x.bill), amount: x.amount }))];
    return items.length ? { id: p.id, date: p.date || '', mode: p.mode || '', amount: r2(p.amount), proof: proofId(p), items } : null;
  }).filter(Boolean).sort((p, q) => String(q.date).localeCompare(String(p.date)));
}

// The bills picked, checked against what is still payable: [{ bill, amount }]
function picked(c, ids, rentKeys = []) {
  if (!Array.isArray(ids) || ids.length > 30 || (!ids.length && !rentKeys.length)) throw new HttpError(400, 'Tick the bills you are paying.');
  const out = [];
  for (const id of [...new Set(ids.map(String))]) {
    const x = c.list.find(y => y.id === id);
    const amount = x ? r2(x.left - Math.min(x.left, c.held[x.id] || 0)) : 0;
    if (!x || amount <= 0.004) throw new HttpError(409, 'One of these bills is already paid or being checked. Please refresh.');
    out.push({ bill: x, amount });
  }
  return out;
}
const METHODS = { qr: 'Online banking / QR', bank: 'Bank transfer' };
const PAY_ID = /^[A-Za-z0-9]{20}$/, MONTH_OK = /^\d{4}-\d{2} [A-Za-z]+$/;
// 15 Dec 2026: the rent months ticked are part of the signature too (keys = lease month keys, oldest first)
const signPay = (bookingId, payId, month, ids, method, keys = []) => createHmac('sha256', process.env.TENANT_SESSION_SECRET || '')
  .update(`bill-pay:${bookingId}:${payId}:${month}:${[...ids].map(String).sort().join(',')}:${method}${keys.length ? ':rent:' + keys.join(',') : ''}`).digest('base64url').slice(0, 32);
const what = (bills, rent) => (bills && rent ? 'Rent and utilities' : rent ? 'Rent' : 'Utilities');
const payLabel = (b, bills = true, rent = false) => `${myDay()} ${what(bills, rent)} ${b.unitCode || ''} ${b.bookingNo || ''}`;
const keysOf = body => (Array.isArray(body.rentKeys) ? body.rentKeys.map(String).slice(0, 24) : []);

// Opens a Drive upload for the receipt (same folders as the PMS: Offline Payments / <month> / "<label> (<last 5 of id>)").
// Sending back the payId / month / sig it gave adds another file to the same folder.
export async function billSlip(b, body, origin) {
  const c = await ctx(b), ids = Array.isArray(body.billIds) ? body.billIds : [], method = String(body.method || ''), keys = keysOf(body);
  if (!METHODS[method]) throw new HttpError(400, 'Choose how you paid: QR or bank transfer.');
  picked(c, ids, keys); rentPicked(c.rent, keys);
  const mime = String(body.mimeType || '');
  if (!/^image\/(?!svg)[a-z0-9.+-]+$/i.test(mime) && mime !== 'application/pdf') throw new HttpError(400, 'Upload a picture or PDF of your receipt.');
  if (!(Number(body.size) > 0) || Number(body.size) > 10 * 1024 * 1024) throw new HttpError(400, 'That file is too big (10 MB at most).');
  const again = PAY_ID.test(String(body.payId || '')) && MONTH_OK.test(String(body.month || '')) && String(body.sig || '') === signPay(b.id, body.payId, body.month, ids, method, keys);
  const payId = again ? String(body.payId) : newId(), month = again ? String(body.month) : monthFolder();
  const tok = await driveToken('finance'), folderId = await payFolder(tok, payId, payLabel(b, ids.length > 0, keys.length > 0), month);
  const s = await dg(`${UPLOAD}/files?uploadType=resumable&supportsAllDrives=true&fields=id`, tok, { method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': mime, 'X-Upload-Content-Length': String(Number(body.size)), ...(origin ? { Origin: origin } : {}) },
    body: JSON.stringify({ name: String(body.name || 'receipt').replace(/[\\/]/g, '_').slice(0, 120), parents: [folderId] }) });
  return { uploadUrl: s.headers.get('location'), payId, month, sig: signPay(b.id, payId, month, ids, method, keys) };
}

// A PMS notification to a role (same fields as services/notificationService.js in the PMS)
const note = (role, title, message, refId, link) => ({
  path: `notifications/${newId()}`, exists: false, now: ['createdAt'],
  data: { recipientUid: null, recipientRole: role, title: title.slice(0, 200), message: message.slice(0, 600), type: 'payment', link, refId,
    readBy: [], starredBy: [], createdByUid: null, createdByName: 'Tenant portal' } });

// After the upload: the payment goes to Offline Payments as Pending; the bills stay Unpaid until Accounting set it to Checked
export async function billPaid(b, body) {
  const c = await ctx(b), ids = Array.isArray(body.billIds) ? body.billIds : [], method = String(body.method || ''), keys = keysOf(body);
  const payId = String(body.payId || ''), month = String(body.month || '');
  if (!METHODS[method] || !PAY_ID.test(payId) || !MONTH_OK.test(month) || String(body.sig || '') !== signPay(b.id, payId, month, ids, method, keys)) throw new HttpError(400, 'Please upload your receipt.');
  const list = picked(c, ids, keys), rent = rentPicked(c.rent, keys);
  const tok = await driveToken('finance'), folderId = await payFolder(tok, payId, payLabel(b, ids.length > 0, keys.length > 0), month, false);
  const files = folderId ? ((await (await dg(`${DRIVE_API}/files?q=${encodeURIComponent(`'${folderId}' in parents and trashed=false`)}&fields=files(id)&pageSize=5&supportsAllDrives=true&includeItemsFromAllDrives=true`, tok)).json()).files || []) : [];
  if (!files.length) throw new HttpError(400, 'Please upload your receipt.');
  const [prop, contact] = await Promise.all([b.propertyId ? getDoc(c.k, `properties/${b.propertyId}`) : null,
    getDoc(c.k, b.tenantId ? `tenants/${b.tenantId}/private/contact` : `offlineBookings/${b.id}/private/contact`).catch(() => null)]);
  const state = prop?.state || prop?.info?.state || '', util = r2(list.reduce((a, x) => a + x.amount, 0)), rentAmt = r2(rent.reduce((a, x) => a + x.amount, 0));
  const amount = r2(util + rentAmt);
  // 7 Dec 2026: which bank account the tenant says they paid into (body.account = its place in the list they were shown)
  let to = '';
  if (method === 'bank') {
    const accts = (await branchPay(b, false).catch(() => null))?.accounts || [], i = Number(body.account);
    const a = Number.isInteger(i) && i >= 0 ? accts[i] : accts[0];
    if (a) to = ` to ${[a.bankName, a.accountNo].filter(Boolean).join(' ')}`;
  }
  const guest = String(contact?.name || '').trim().slice(0, 120);
  // Same layout as purposeText() in the PMS: "Utilities RM 94.00:" then each line numbered with its dates
  const lines = list.flatMap(x => x.bill.lines);
  // 15 Dec 2026: rent months first ("Rental RM 1800.00:" and one line per month), then the utilities as before
  const purpose = [...(rent.length ? [`Rental ${money(rentAmt)}:`, ...rent.map((x, i) => `${i + 1}. ${x.month.label} ${dmy(x.month.from)} - ${dmy(x.month.to)} · ${money(x.amount)}`)] : []),
    ...(list.length ? [`Utilities ${money(util)}:`, ...lines.map((l, i) => `${i + 1}. ${KINDS[l.kind] || l.kind} ${dmy(l.from)} - ${dmy(l.to)} · ${money(l.amount)}`)] : []),
    `Paid by ${method === 'qr' ? 'QR' : 'bank transfer' + to} on the tenant portal`].join('\n').slice(0, 1000);
  // The payment's lines: one Rental line per month (forMonth = its lease month key) and the month's agent commission as a
  // Charges line, then an EMPTY Utilities part for the bills (Checked links them, OfflinePayments.vue checkTenantBills)
  const parts = [...rent.flatMap(x => x.parts), ...(list.length ? [{ type: 'utilities', amount: util, bills: [] }] : [])];
  const kind = list.length && rent.length ? 'rentalUtilities' : rent.length ? 'rental' : 'utilities';
  const paidWhat = [rent.length ? (rent.length === 1 ? `rent for ${rent[0].month.label}` : `rent for ${rent.length} months`) : '', list.length ? (list.length === 1 ? 'a utility bill' : list.length + ' utility bills') : ''].filter(Boolean).join(' and ');
  await commit(c.k, [
    { path: `offlinePayments/${payId}`, exists: false, now: ['createdAt'], data: { ...(state ? { state } : {}), kind, source: 'tenantPortal', date: myDay(), amount,
      ...(rent.length ? { forMonth: rent[0].month.key, tenantRent: rent.map(x => ({ key: x.month.key, amount: x.amount })) } : {}),
      bookingId: b.id, bookingNo: b.bookingNo || '', propertyId: b.propertyId || '', propertyName: b.propertyName || '', unitCode: b.unitCode || '', guest,
      purpose, mode: METHODS[method], bankRef: '', docsLink: `https://drive.google.com/drive/folders/${folderId}`, remarks: '', status: 'Pending', verifiedByName: '', verifiedDate: '',
      parts, billIds: [], ...(list.length ? { tenantBills: list.map(x => ({ billId: x.bill.id, amount: x.amount })) } : {}),
      createdBy: '', submittedByName: 'Tenant portal' } },
    note('finance', `${rent.length ? (list.length ? 'Rent and utility' : 'Rent') : 'Utility bill'} receipt to check: ${b.unitCode || ''}`.trim(), `${guest || 'A tenant'} (booking ${b.bookingNo || ''}) paid ${money(amount)} for ${paidWhat} by ${method === 'qr' ? 'QR' : 'bank transfer' + to}. Check it on Offline Payments; setting it to Checked marks ${rent.length && !list.length ? 'the rent' : rent.length ? 'the rent and the bills' : 'the bills'} paid.`, payId, '/Finance/offline-payments')]);
}

// ---------- one bill's page (7 Dec 2026): its lines, its payments and its files ----------
// Files: whatever Operations uploaded to the bill's Drive folder in the PMS (Utility Forms, DriveFiles kind 'utility-bills';
// the bill keeps the folder's link in driveFolder). The browser gets short-lived signed links to /api/file?k=bill (api/file.js),
// which checks the signature and that the file still sits in this bill's folder. The Drive folder itself is never shown.
const FILE_HOURS = 2;
export const folderIdOf = link => /\/folders\/([A-Za-z0-9_-]{10,})/.exec(String(link || ''))?.[1] || (/^[A-Za-z0-9_-]{20,}$/.test(String(link || '')) ? String(link) : '');
export const signFile = (billId, fileId, exp) => createHmac('sha256', process.env.TENANT_SESSION_SECRET || '').update(`bill-file:${billId}:${fileId}:${exp}`).digest('base64url').slice(0, 32);
const PAY_TEXT = { Checked: 'Paid', Pending: 'Being checked', Unknown: 'Being checked', Edited: 'Being checked' };

export async function billDetail(b, body) {
  const c = await ctx(b), id = String(body.billId || '');
  const x = c.list.find(y => y.id === id);
  if (!x) throw new HttpError(404, 'This bill is no longer here. It may have been removed or changed. Please go back to Bills.');
  // Payments on this bill: the ones Accounting linked (paymentIds), and the tenant's own receipts still being checked
  const linked = x.paymentIds.length ? c.pays.filter(p => x.paymentIds.includes(p.id)) : [];
  const partOf = p => r2((Array.isArray(p.parts) ? p.parts : []).filter(t => t?.type === 'utilities').flatMap(t => t.bills || []).filter(t => t?.billId === x.id).reduce((a, t) => a + (Number(t.amount) || 0), 0));
  const payments = [
    ...linked.map(p => ({ date: p.date || '', amount: partOf(p), mode: p.mode || '', status: PAY_TEXT[p.status] || p.status || '', receiptNo: p.status === 'Checked' ? p.receiptNo || '' : '', proof: proofId(p) })),
    ...c.waiting.filter(p => p.tenantBills.some(t => t.billId === x.id)).map(p => ({ date: p.date || '', mode: p.mode || '', status: 'Being checked',
      amount: billPart(p, x.id), proof: proofId(p) })),
    ...c.rejected.filter(p => p.tenantBills.some(t => t.billId === x.id)).map(p => ({ date: p.date || '', mode: p.mode || '', status: 'Rejected',
      reason: rejText(p), amount: billPart(p, x.id), proof: proofId(p) }))
  ].filter(p => p.amount > 0).sort((p, q) => String(q.date).localeCompare(String(p.date)));
  let files = [], filesError = '';
  const folder = folderIdOf(x.driveFolder);
  if (folder) {
    try {
      const exp = Date.now() + FILE_HOURS * 3600e3;
      files = (await listFolder(await driveToken(), folder)).filter(f => f.mimeType !== 'application/vnd.google-apps.folder').slice(0, 30)
        .map(f => ({ id: f.id, name: f.name || 'File', mimeType: f.mimeType || '', size: Number(f.size) || 0,
          url: `/api/file?k=bill&id=${encodeURIComponent(x.id)}&f=${encodeURIComponent(f.id)}&e=${exp}&s=${signFile(x.id, f.id, exp)}` }));
    } catch (e) { console.error('[tenant bills] files', e.message); filesError = 'The attachments could not be loaded just now. Please try again later.'; }
  }
  // 15 Dec 2026: the RC receipts of the Checked payments on this bill
  const receipts = await receiptList(c.k, linked.filter(p => p.status === 'Checked').map(p => p.receiptNo)).catch(() => []);
  return { bill: { ...shown(c, x), payments, files, filesError, receipts } };
}

// ---------- the tenant's own proof of payment (23 Dec 2026) ----------
// Only payments sent from the portal. The PMS tags every file staff upload (appProperties.pms) and staff add theirs after the
// payment exists, so a file is the tenant's only when it has no tag AND was there when the payment was sent.
export const signProof = (payId, fileId, exp) => createHmac('sha256', process.env.TENANT_SESSION_SECRET || '').update(`proof-file:${payId}:${fileId}:${exp}`).digest('base64url').slice(0, 32);
export const isTenantFile = (f, sentAt) => !f.appProperties?.pms && /^(image\/(?!svg)[a-z0-9.+-]+|application\/pdf)$/i.test(f.mimeType || '')
  && Date.parse(f.createdTime) <= Date.parse(sentAt) + 60000;
export async function proofFiles(b, body) {
  const c = await ctx(b), p = c.pays.find(x => x.id === String(body.payId || '') && proofId(x));
  const folder = p ? folderIdOf(p.docsLink) : '';
  if (!folder) throw new HttpError(404, 'There is no file to show for this payment.');
  // The Accounting Drive; a receipt sent before the switch to it is on the company Drive
  let files = [];
  for (const acct of ['finance', 'main']) {
    try {
      const url = `${DRIVE_API}/files?q=${encodeURIComponent(`'${folder}' in parents and trashed=false`)}&fields=files(id,name,mimeType,size,createdTime,appProperties)&pageSize=20&supportsAllDrives=true&includeItemsFromAllDrives=true`;
      files = ((await (await dg(url, await driveToken(acct))).json()).files || []).filter(f => isTenantFile(f, p.createdAt));
    } catch (e) { console.error('[tenant proof]', acct, e.message); }
    if (files.length) break;
  }
  if (!files.length) throw new HttpError(404, 'There is no file to show for this payment.');
  const exp = Date.now() + FILE_HOURS * 3600e3;
  return { files: files.map(f => ({ name: f.name || 'File', mimeType: f.mimeType || '',
    url: `/api/file?k=proof&id=${encodeURIComponent(p.id)}&f=${encodeURIComponent(f.id)}&e=${exp}&s=${signProof(p.id, f.id, exp)}` })) };
}

// ---------- rent (15 Dec 2026): one month's page, its invoice, and any receipt of this booking (api/_rent.js) ----------
export async function rentMonthInfo(b, body) { const c = await ctx(b); return rentMonth(c.k, b, c.pays, body); }
export async function rentInvoiceInfo(b, body) { const c = await ctx(b); return rentInvoice(c.k, b, c.pays, body); }
export async function receiptInfo(b, body) { const c = await ctx(b); return receiptValues(c.k, c.pays, body); }
