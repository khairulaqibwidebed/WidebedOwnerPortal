// Tenant portal: rent on the Bills page (15 Dec 2026, Khairul). Used by api/_bills.js and api/tenant.js.
//
// What the tenant sees (decided by Khairul 15 Dec 2026, mockup G):
//   - A lease (30 nights or more) is paid month by month. The months, their rent and charges and what is paid are worked out
//     exactly as the PMS booking's Payments tab does it (lib/booking-invoice.js leaseMonths, month charges, Checked payments,
//     carry forward), from the copies in api/_rent-core.js. Yearly leases run same day to same day; Monthly leases in 30-night
//     months (PMS rule, unchanged). A lease ended early shows its shortened end.
//   - A month is due on its first day (pay on or before). Its bill shows 7 days before that day (18 Dec 2026); the first
//     month shows from the start. Every month that is paid or being checked shows too. Other months are not listed.
//   - The tenant may pay any month shown that is not paid, oldest first, together with utility bills in one
//     transfer (api/_bills.js billSlip / billPaid). That makes one Pending offline payment with a Rental line per month
//     (forMonth = the lease month's key, as the PMS uses), so it counts on the booking once Accounting set it to Checked.
//     A month's agent commission charge goes in a Charges "Agent commission" line, as the booking form does.
//   - Invoice: this month's page, and next month's once its bill shows, of of the booking invoice (same figures as the PMS invoice).
//   - Receipts: the RC receipt the PMS made when the payment was Checked (offlineReceipts/{RC-xxxx}, printed values).
import { HttpError, getDoc, batchGet, myDay } from './_lib.js';
import * as R from './_rent-core.js';

const r2 = v => Math.round((Number(v) || 0) * 100) / 100;
const r3 = v => Math.round((Number(v) || 0) * 1000) / 1000;
const WAITING = ['Pending', 'Unknown', 'Edited'];
const nightsOf = b => (b?.arrival && b?.departure ? Math.round((Date.parse(b.departure) - Date.parse(b.arrival)) / 864e5) : 0);
// BookingDrawer.vue cleanCharges: month charges with an amount, by month
const cleanCharges = mc => Object.fromEntries(Object.entries(mc || {}).sort(([a], [b]) => a.localeCompare(b))
  .map(([m, l]) => [m, (Array.isArray(l) ? l : []).filter(x => Number(x.amount) > 0)]).filter(([, l]) => l.length));
const kindOf = key => (key === 'securityDeposit' || key === 'utilityDeposit' ? 'deposit' : key === 'agentCommission' ? 'commission' : 'charge');
const isComm = l => l.kind === 'commission' || /^\s*agent comm?ission\s*$/i.test(l.label || '');
// The PMS booking shape the month code expects (BookingDrawer cal(): the booking's own fields)
const leaseOf = b => ({ arrival: b.arrival, departure: b.departure, earlyTermination: b.earlyTermination?.date ? b.earlyTermination : null, extraNight: !!b.extraNight });
// 18 Dec 2026 (Khairul): the day a month's bill shows, 7 days before it is due
const SHOW_DAYS = 7;
const showsOn = from => new Date(Date.parse(from) - SHOW_DAYS * 864e5).toISOString().slice(0, 10);
const tenantRent = p => (Array.isArray(p.tenantRent) ? p.tenantRent : []);

// Every lease month with what is due, paid and waiting. null for a stay under 30 nights (no months: paid as one amount).
export function rentState(b, pays, today = myDay()) {
  if (R.leaseNights(b?.arrival, b?.departure) < 30) return null;
  const ms = R.leaseMonths(leaseOf(b), Number(b.monthlyRent) || 0);
  if (!ms.length) return null;
  const rows = ms.map((x, i) => ({ i, key: R.leaseKey(ms, i), x, charges: [], paid: 0, waiting: 0, receipts: [] }));
  const slot = m => R.leaseSlot(ms, m);
  for (const p of pays) {
    const parts = R.duePaidParts(p);
    if (R.payCounts(p)) parts.forEach(q => { const r = rows[slot(q.m)]; r.paid += q.amount; if (p.receiptNo && q.amount > 0 && !r.receipts.includes(p.receiptNo)) r.receipts.push(p.receiptNo); });
    else if (WAITING.includes(p.status)) parts.forEach(q => { rows[slot(q.m)].waiting += q.amount; });
  }
  Object.entries(cleanCharges(R.allMonthCharges(b))).forEach(([m, list]) => list.forEach(c => {
    rows[slot(m)].charges.push({ kind: kindOf(c.key), label: R.chargeLabel(c), amount: r2(c.amount) });
  }));
  const carry = R.withCarry(rows.map(r => ({ paid: r3(r.paid), due: r3(r.x.rent + r.charges.reduce((t, c) => t + c.amount, 0)) })));
  let cur = 0;
  rows.forEach((r, i) => { if (r.x.from <= today) cur = i; });
  const rejectedFor = key => pays.filter(p => p.status === 'Rejected' && tenantRent(p).some(t => t.key === key))
    .sort((p, q) => String(q.verifiedDate || q.date || '').localeCompare(String(p.verifiedDate || p.date || '')))[0] || null;
  const months = rows.map((r, i) => {
    const c = carry[i], due = r2(c.due), have = r2(c.have), left = r2(Math.max(0, due - have));
    const waiting = r2(Math.min(left, r.waiting)), toPay = r2(left - waiting);
    const open = i === 0 || today >= showsOn(r.x.from);
    const state = left <= 0.004 ? 'paid' : toPay <= 0.004 ? 'checking' : today > r.x.from ? 'late' : open ? 'due' : 'upcoming';
    const rj = toPay > 0.004 && waiting <= 0.004 ? rejectedFor(r.key) : null;
    const lines = [{ kind: 'rent', label: r.x.days ? `Rent (${r.x.days} day${r.x.days === 1 ? '' : 's'})` : 'Monthly rent', amount: r2(r.x.rent) }, ...r.charges].filter(l => l.amount > 0);
    return { key: r.key, i, no: i + 1, label: r.x.label, from: r.x.from, to: r.x.to, lines, due, paid: have, carryIn: r2(c.carryIn), left, waiting, toPay, state,
      canPay: toPay > 0.004 && open, invoice: i === cur || (i === cur + 1 && open), receipts: r.receipts,
      rejected: rj ? { date: rj.date || '', amount: r2(tenantRent(rj).filter(t => t.key === r.key).reduce((t, x) => t + (Number(x.amount) || 0), 0)), reason: String(rj.rejectReason || '').slice(0, 500) } : null };
  });
  const et = b.earlyTermination?.date ? b.earlyTermination : null;
  const term = R.rentTermLabel(b.rentType) || (nightsOf(b) >= 365 ? 'Yearly Lease' : 'Monthly Lease');
  return { term, from: b.arrival, to: b.departure, shortened: et ? { was: et.originalDeparture || '' } : null, cur, months, ms };
}

// What the Bills page gets: the months to show (none before its day), without the internal lease list. nextShows = the day
// the next bill appears
export function rentShown(st) {
  if (!st) return null;
  const months = st.months.filter(m => m.state !== 'upcoming').map(({ i, ...m }) => m);
  const later = st.months.filter(m => m.state === 'upcoming'), next = later.find(m => m.toPay > 0.004);
  return { term: st.term, from: st.from, to: st.to, shortened: st.shortened, months, later: later.length, nextShows: next ? showsOn(next.from) : '' };
}
// The amount on the To pay card: every month shown that is still to pay
export const rentToPay = st => (st ? r2(st.months.filter(m => m.canPay).reduce((t, m) => t + m.toPay, 0)) : 0);
export const rentPayable = st => (st ? st.months.filter(m => m.canPay) : []);

// The months ticked, checked: each still payable and oldest first (no skipping a month). [{ month, amount, parts }]
export function rentPicked(st, keys) {
  const list = [...new Set((Array.isArray(keys) ? keys : []).map(String))];
  if (!list.length) return [];
  const open = rentPayable(st);
  if (list.length > open.length || list.some((k, i) => open[i]?.key !== k))
    throw new HttpError(409, list.some(k => !open.some(m => m.key === k)) ? 'One of these rent months is already paid or being checked. Please refresh.' : 'Pay the rent months in order: the earliest month first.');
  return list.map((k, i) => {
    const m = open[i], amount = m.toPay;
    // Rent and other charges first, the agent commission last (as the PMS booking form splits a payment)
    const comm = r2(m.lines.filter(isComm).reduce((t, l) => t + l.amount, 0));
    const rest = r2(Math.max(0, m.due - comm - m.paid - m.waiting));
    const commPart = r2(Math.max(0, Math.min(comm, amount - rest))), rental = r2(amount - commPart);
    const parts = [...(rental > 0 ? [{ type: 'rental', amount: rental, forMonth: m.key }] : []),
      ...(commPart > 0 ? [{ type: 'charges', amount: commPart, note: 'Agent commission', forMonth: m.key }] : [])];
    return { month: m, amount, parts };
  });
}

// 15 Dec 2026 (Paid tab, J1): the rent months one payment paid: [{ key, label, from, to, amount }] (only months it put money in)
export function rentPaidBy(st, p) {
  if (!st) return [];
  const by = new Map();
  R.duePaidParts(p).filter(q => q.amount > 0).forEach(q => { const i = R.leaseSlot(st.ms, q.m); by.set(i, r2((by.get(i) || 0) + q.amount)); });
  return [...by.entries()].sort(([a], [b]) => b - a).map(([i, amount]) => { const m = st.months[i]; return { key: m.key, label: m.label, from: m.from, to: m.to, amount }; });
}

// ---------- one month's page ----------
const PAY_TEXT = { Checked: 'Paid', Pending: 'Being checked', Unknown: 'Being checked', Edited: 'Being checked', Rejected: 'Rejected' };
export async function rentMonth(k, b, pays, body) {
  const st = rentState(b, pays), key = String(body.key || '');
  const m = st?.months.find(x => x.key === key);
  // A later month with money on it (paid over an earlier one) still opens: the Paid tab links to it
  if (!m || (m.state === 'upcoming' && !(m.paid > 0) && !(m.waiting > 0))) throw new HttpError(404, 'This month is not here. Please go back to Bills.');
  const inSlot = p => r2(R.duePaidParts(p).filter(q => R.leaseSlot(st.ms, q.m) === m.i).reduce((t, q) => t + q.amount, 0));
  const payments = pays.map(p => {
    const rej = p.status === 'Rejected';
    const amount = rej ? r2(tenantRent(p).filter(t => t.key === key).reduce((t, x) => t + (Number(x.amount) || 0), 0)) : inSlot(p);
    // 15 Dec 2026 (mockup H): how many lease months this payment pays, so its receipt can say "for 3 months"
    const months = new Set(R.duePaidParts(p).filter(q => q.amount > 0).map(q => R.leaseSlot(st.ms, q.m))).size;
    return amount > 0 && PAY_TEXT[p.status] ? { date: p.date || '', mode: p.mode || '', amount, status: PAY_TEXT[p.status], receiptNo: p.status === 'Checked' ? p.receiptNo || '' : '',
      months, reason: rej ? String(p.rejectReason || '').slice(0, 500) : '', proof: p.source === 'tenantPortal' && p.docsLink ? p.id : '' } : null;
  }).filter(Boolean).sort((p, q) => String(q.date).localeCompare(String(p.date)));
  const receipts = await receiptList(k, [...m.receipts, ...payments.map(p => p.receiptNo)]);
  // Each payment carries its receipt (number and the receipt's own amount)
  payments.forEach(p => { const r = receipts.find(x => x.no === p.receiptNo); p.receipt = r ? { no: r.no, amount: r.amount } : null; delete p.receiptNo; });
  const { i, ...out } = m;
  return { month: { ...out, payments, receipts }, term: st.term, last: st.months.length };
}

// RC receipts by number: [{ no, amount, date }] (the printed values)
export async function receiptList(k, nos) {
  const list = [...new Set((nos || []).filter(n => /^RC-\d{1,8}$/.test(n)))];
  if (!list.length) return [];
  const got = await batchGet(k, list.map(n => `offlineReceipts/${n}`));
  return list.map(n => got[`offlineReceipts/${n}`]).filter(x => x?.values).map(x => ({ no: x.no, amount: String(x.values.amount || ''), date: String(x.values.paymentDate || '') }))
    .sort((a, b) => b.no.localeCompare(a.no, undefined, { numeric: true }));
}
// One receipt's printed values, only when it is for one of this booking's payments
export async function receiptValues(k, pays, body) {
  const no = String(body.no || '');
  if (!/^RC-\d{1,8}$/.test(no)) throw new HttpError(400, 'Bad request.');
  const r = await getDoc(k, `offlineReceipts/${no}`);
  const mine = new Set(pays.map(p => p.id));
  if (!r?.values || !(r.paymentIds || []).some(id => mine.has(id))) throw new HttpError(404, 'This receipt is not here.');
  return { values: r.values };
}

// ---------- the invoice (this month's or next month's page) ----------
// As the PMS booking drawer makes it (BookingDrawer.vue openInvoice and components/InvoiceDialog.vue): the tenant's name,
// email and phone, the unit type, the property's name and address, Booking settings > Other fees, and the T&Cs kept on the
// booking (else the default from Booking settings > Invoice & T&Cs). The portal draws the PDF (src/lib/invoice-pdf.js).
const propertyAddressOf = p => {
  const i = p?.info || {}, a = String(i.address || '').trim(), c = String(i.city || '').trim();
  return [a, c && !a.toLowerCase().includes(c.toLowerCase()) ? c : ''].filter(Boolean).join(', ');
};
export async function rentInvoice(k, b, pays, body) {
  const st = rentState(b, pays), m = st?.months.find(x => x.key === String(body.key || ''));
  if (!m || !m.invoice) throw new HttpError(404, 'The invoice is only for this month and next month.');
  const who = b.tenantId ? `tenants/${b.tenantId}` : `offlineBookings/${b.id}`;
  const [contact, main, unit, prop, feeDoc, defs] = await Promise.all([
    getDoc(k, `${who}/private/contact`).catch(() => null),
    getDoc(k, `${who}/private/main`).catch(() => null),   // only the company name is taken from it
    b.unitId ? getDoc(k, `units/${b.unitId}`).catch(() => null) : null,
    b.propertyId ? getDoc(k, `properties/${b.propertyId}`).catch(() => null) : null,
    getDoc(k, 'config/bookingFees').catch(() => null),
    getDoc(k, 'config/invoiceDefaults').catch(() => null)]);
  const pick = key => (typeof defs?.[key] === 'string' && defs[key].trim() ? defs[key] : R.INVOICE_DEFAULTS[key]);
  const fees = (Array.isArray(feeDoc?.fees) ? feeDoc.fees : []).filter(f => f && typeof f.id === 'string').map(f => ({ id: f.id, mode: f.mode || {} }));
  const inv = R.invoiceOf({ ...b, ...leaseOf(b), monthlyRent: b.monthlyRent, feesInPayments: true, monthCharges: cleanCharges(R.allMonthCharges(b)) },
    { name: String(contact?.name || ''), email: String(contact?.email || ''), phone: String(contact?.phone || ''), company: String(main?.company || '') },
    { propertyName: b.propertyName || '', unitCode: b.unitCode || b.unitId || '', unitType: unit?.info?.type || '', propertyAddress: propertyAddressOf(prop), fees });
  const terms = typeof b.invoiceTerms?.text === 'string' && b.invoiceTerms.text.trim() ? b.invoiceTerms.text : pick('terms');
  return { inv, only: inv.months.length > 1 ? m.i : null, header: pick('header'), terms, bank: pick('bank'), folio: b.bookingNo || '' };
}
