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
    query(k, 'offlinePayments', [['bookingId', 'EQUAL', b.id]], 500, ['status', 'tenantBills', 'billIds', 'parts', 'amount', 'date', 'mode', 'createdAt', 'rejectReason', 'verifiedDate'])]);
  const list = bills.map(billOf).filter(x => x.total > 0)
    .sort((x, y) => firstDate(y).localeCompare(firstDate(x)) || String(y.lodgedAt).localeCompare(String(x.lodgedAt)));
  // A portal payment not yet linked (Checked links it, and then the bill's own paid amount shows it)
  const waiting = pays.filter(p => Array.isArray(p.tenantBills) && p.tenantBills.length && !(p.billIds || []).length && WAITING.includes(p.status));
  const held = {};
  for (const p of waiting) for (const x of p.tenantBills) held[x.billId] = r2((held[x.billId] || 0) + r2(x.amount));
  // 7 Dec 2026: receipts Accounting rejected (PMS Offline Payments, with a reason). They hold nothing, so the bill can be paid again.
  const rejected = pays.filter(p => Array.isArray(p.tenantBills) && p.tenantBills.length && !(p.billIds || []).length && p.status === 'Rejected')
    .sort((p, q) => String(q.verifiedDate || q.date || '').localeCompare(String(p.verifiedDate || p.date || '')));
  return { k, list, held, waiting, pays, rejected };
}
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
  const due = bills.some(x => x.canPay);
  const pay = due ? await branchPay(b, true).catch(e => { console.error('[tenant bills] branch pay', e.message); return null; }) : null;
  const ways = { qr: !!pay?.qrOk && !!pay?.qr, bank: !!pay?.accounts?.length };
  return { bills, toPay: r2(bills.reduce((a, x) => a + (x.canPay ? x.left - x.waiting : 0), 0)),
    pay: due ? { ...ways, qr: ways.qr ? pay.qr : '', accountName: pay?.accountName || '', bankName: pay?.bankName || '', accountNo: pay?.accountNo || '', accounts: pay?.accounts || [] } : null };
}

// The bills picked, checked against what is still payable: [{ bill, amount }]
function picked(c, ids) {
  if (!Array.isArray(ids) || !ids.length || ids.length > 30) throw new HttpError(400, 'Tick the bills you are paying.');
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
const signPay = (bookingId, payId, month, ids, method) => createHmac('sha256', process.env.TENANT_SESSION_SECRET || '')
  .update(`bill-pay:${bookingId}:${payId}:${month}:${[...ids].map(String).sort().join(',')}:${method}`).digest('base64url').slice(0, 32);
const payLabel = b => `${myDay()} Utilities ${b.unitCode || ''} ${b.bookingNo || ''}`;

// Opens a Drive upload for the receipt (same folders as the PMS: Offline Payments / <month> / "<label> (<last 5 of id>)").
// Sending back the payId / month / sig it gave adds another file to the same folder.
export async function billSlip(b, body, origin) {
  const c = await ctx(b), ids = Array.isArray(body.billIds) ? body.billIds : [], method = String(body.method || '');
  if (!METHODS[method]) throw new HttpError(400, 'Choose how you paid: QR or bank transfer.');
  picked(c, ids);
  const mime = String(body.mimeType || '');
  if (!/^image\/[a-z0-9.+-]+$/i.test(mime) && mime !== 'application/pdf') throw new HttpError(400, 'Upload a picture or PDF of your receipt.');
  if (Number(body.size) > 10 * 1024 * 1024) throw new HttpError(400, 'That file is too big (10 MB at most).');
  const again = PAY_ID.test(String(body.payId || '')) && MONTH_OK.test(String(body.month || '')) && String(body.sig || '') === signPay(b.id, body.payId, body.month, ids, method);
  const payId = again ? String(body.payId) : newId(), month = again ? String(body.month) : monthFolder();
  const tok = await driveToken('finance'), folderId = await payFolder(tok, payId, payLabel(b), month);
  const s = await dg(`${UPLOAD}/files?uploadType=resumable&supportsAllDrives=true&fields=id`, tok, { method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': mime, ...(origin ? { Origin: origin } : {}) },
    body: JSON.stringify({ name: String(body.name || 'receipt').replace(/[\\/]/g, '_').slice(0, 120), parents: [folderId] }) });
  return { uploadUrl: s.headers.get('location'), payId, month, sig: signPay(b.id, payId, month, ids, method) };
}

// A PMS notification to a role (same fields as services/notificationService.js in the PMS)
const note = (role, title, message, refId, link) => ({
  path: `notifications/${newId()}`, exists: false, now: ['createdAt'],
  data: { recipientUid: null, recipientRole: role, title: title.slice(0, 200), message: message.slice(0, 600), type: 'payment', link, refId,
    readBy: [], starredBy: [], createdByUid: null, createdByName: 'Tenant portal' } });

// After the upload: the payment goes to Offline Payments as Pending; the bills stay Unpaid until Accounting set it to Checked
export async function billPaid(b, body) {
  const c = await ctx(b), ids = Array.isArray(body.billIds) ? body.billIds : [], method = String(body.method || '');
  const payId = String(body.payId || ''), month = String(body.month || '');
  if (!METHODS[method] || !PAY_ID.test(payId) || !MONTH_OK.test(month) || String(body.sig || '') !== signPay(b.id, payId, month, ids, method)) throw new HttpError(400, 'Please upload your receipt.');
  const list = picked(c, ids);
  const tok = await driveToken('finance'), folderId = await payFolder(tok, payId, payLabel(b), month, false);
  const files = folderId ? ((await (await dg(`${DRIVE_API}/files?q=${encodeURIComponent(`'${folderId}' in parents and trashed=false`)}&fields=files(id)&pageSize=5&supportsAllDrives=true&includeItemsFromAllDrives=true`, tok)).json()).files || []) : [];
  if (!files.length) throw new HttpError(400, 'Please upload your receipt.');
  const [prop, contact] = await Promise.all([b.propertyId ? getDoc(c.k, `properties/${b.propertyId}`) : null,
    getDoc(c.k, b.tenantId ? `tenants/${b.tenantId}/private/contact` : `offlineBookings/${b.id}/private/contact`).catch(() => null)]);
  const state = prop?.state || prop?.info?.state || '', amount = r2(list.reduce((a, x) => a + x.amount, 0));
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
  const purpose = [`Utilities ${money(amount)}:`, ...lines.map((l, i) => `${i + 1}. ${KINDS[l.kind] || l.kind} ${dmy(l.from)} - ${dmy(l.to)} · ${money(l.amount)}`),
    `Paid by ${method === 'qr' ? 'QR' : 'bank transfer' + to} on the tenant portal`].join('\n').slice(0, 1000);
  await commit(c.k, [
    { path: `offlinePayments/${payId}`, exists: false, now: ['createdAt'], data: { ...(state ? { state } : {}), kind: 'utilities', source: 'tenantPortal', date: myDay(), amount,
      bookingId: b.id, bookingNo: b.bookingNo || '', propertyId: b.propertyId || '', propertyName: b.propertyName || '', unitCode: b.unitCode || '', guest,
      purpose, mode: METHODS[method], bankRef: '', docsLink: `https://drive.google.com/drive/folders/${folderId}`, remarks: '', status: 'Pending', verifiedByName: '', verifiedDate: '',
      parts: [{ type: 'utilities', amount, bills: [] }], billIds: [], tenantBills: list.map(x => ({ billId: x.bill.id, amount: x.amount })),
      createdBy: '', submittedByName: 'Tenant portal' } },
    note('finance', `Utility bill receipt to check: ${b.unitCode || ''}`.trim(), `${guest || 'A tenant'} (booking ${b.bookingNo || ''}) paid ${money(amount)} for ${list.length === 1 ? 'a utility bill' : list.length + ' utility bills'} by ${method === 'qr' ? 'QR' : 'bank transfer' + to}. Check it on Offline Payments; setting it to Checked marks the bills paid.`, payId, '/Finance/offline-payments')]);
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
    ...linked.map(p => ({ date: p.date || '', amount: partOf(p), mode: p.mode || '', status: PAY_TEXT[p.status] || p.status || '' })),
    ...c.waiting.filter(p => p.tenantBills.some(t => t.billId === x.id)).map(p => ({ date: p.date || '', mode: p.mode || '', status: 'Being checked',
      amount: billPart(p, x.id) })),
    ...c.rejected.filter(p => p.tenantBills.some(t => t.billId === x.id)).map(p => ({ date: p.date || '', mode: p.mode || '', status: 'Rejected',
      reason: rejText(p), amount: billPart(p, x.id) }))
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
  return { bill: { ...shown(c, x), payments, files, filesError } };
}
