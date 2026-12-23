// Reading one owner's data from the PMS (read only, server side). Used by api/portal.js and api/file.js.
import { HttpError, pms, query, batchGet, listSub, getDoc, cached } from './_lib.js';

const STATEMENT_FIELDS = ['unitId', 'unitCode', 'month', 'status', 'paymentStatus', 'paidDate', 'paidAmount', 'paidRef', 'arrangementLabel', 'fixed', 'rates', 'totals'];
export const day = v => { const s = String(v || '').slice(0, 10); return s.length === 7 ? s + '-01' : s; };
export const nightsOf = (a, d, n) => Number(n) || (a && d ? Math.max(0, Math.round((Date.parse(d) - Date.parse(a)) / 864e5)) : 0);

// Same as fileLines() in the PMS (lib/summaries.js): the booking and expense lines of the owner's PDF statement. KEEP IN STEP.
export function fileLines(rec) {
  const lines = (rec.lines || []).map(l => ({ source: l.source, arrival: l.arrival, departure: l.departure, nights: l.nights, amount: l.pto }));
  let exps = rec.expenseLines || [];
  const type = rec.rates?.type, pc = x => `${+(Number(x || 0) * 100).toFixed(2)}%`, rm = x => (Number(x) || 0).toFixed(2);
  if (type === 'profit') {
    const before = exps.filter(e => e.kind === 'expense');
    if (before.length) {
      lines.push({ source: 'Unit expenses (before fees)', nights: 0, amount: before.reduce((s, e) => s + (Number(e.amount) || 0), 0) });
      exps = exps.filter(e => e.kind !== 'expense');
    }
  }
  if (type === 'pool' && rec.pool) {
    const own = lines.reduce((s, l) => s + (Number(l.amount) || 0), 0), p = rec.pool;
    lines.push({ source: `Pool share: ${pc(p.unitPct)} of Net Rental # RM ${rm(p.netRental)} (${pc(p.netRentalPct)} of pot RM ${rm(p.pot)})`, nights: 0, amount: p.share - own });
  }
  return { lines, expenses: exps.map(e => ({ description: e.description, amount: e.amount })) };
}

// The owner's units with property, the date they became the owner, and their statements (kept 60 seconds per owner: they
// rarely change and reading them takes several reads per unit; bookings and repairs are near-live, see portal.js)
const cache = cached(60000);
export const load = owner => cache.get(owner.ownerId, () => readOwner(owner));
async function readOwner(owner) {
  const k = pms();
  const units = (await query(k, 'units', [['ownerId', 'EQUAL', owner.ownerId]])).filter(u => u.active !== false && u.unitCode);
  // Buildings are read at the same time as each unit's ownership and statements (Dec 2026, speed), not before them
  const propsP = batchGet(k, [...new Set(units.map(u => u.propertyId).filter(Boolean))].map(id => `properties/${id}`));
  propsP.catch(() => {});
  const rows = await Promise.all(units.map(async u => {
    const [own, sts] = await Promise.all([listSub(k, `units/${u.id}/ownership`).catch(() => []),
      query(k, 'statements', [['unitId', 'EQUAL', u.id]], 200, STATEMENT_FIELDS)]);
    const props = await propsP;
    const mine = own.filter(o => o.ownerId === owner.ownerId);
    const cur = mine.filter(o => !o.to).sort((a, b) => String(b.from).localeCompare(String(a.from)))[0] || mine.sort((a, b) => String(b.from).localeCompare(String(a.from)))[0];
    const from = day(cur?.from);
    const p = props[`properties/${u.propertyId}`] || {};
    const done = sts.filter(s => s.status === 'completed' && (!from || String(s.month) >= from.slice(0, 7))).sort((a, b) => String(b.month).localeCompare(String(a.month)));
    // photo: the property's picture, a Google Drive file ID set in the PMS (properties/{id}.photoFileId, optional, Dec 2026). Never sent to the browser.
    return { id: u.id, code: u.unitCode, propertyId: u.propertyId || '', property: p.name || '', info: p.info || {}, details: u.info || {}, from, statements: done, photo: typeof p.photoFileId === 'string' ? p.photoFileId : '',
      arrangement: done.find(x => x.arrangementLabel)?.arrangementLabel || '', feePct: done.find(x => x.rates?.serviceFeePct != null)?.rates.serviceFeePct ?? null, fixed: !!done[0]?.fixed };
  }));
  return { rows };
}

// A ticket of one of this owner's units that is not hidden, with its Drive folder (never sent to the browser)
// 23 Dec 2026: a repair dated before this owner took the unit belongs to the previous owner
export const beforeOwner = (t, from) => { const d = day(t.reportDate || t.createdAt); return !!(from && d && d < from); };
export async function ticketOf(rows, id) {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id || '')) throw new HttpError(400, 'Bad request.');
  const t = await getDoc(pms(), `issues/${id}`);
  if (!t || t.type !== 'customer' || t.hideFromOwner === true || !rows.some(r => r.id === t.unitId && !beforeOwner(t, r.from))) throw new HttpError(404, 'Not found.');
  return t;
}
export async function statementOf(rows, id) {
  const r = rows.find(x => x.statements.some(s => s.id === id));
  const s = r?.statements.find(x => x.id === id);
  if (!s || s.paymentStatus !== 'paid') throw new HttpError(404, 'Not found.');   // only PAID statements are shown
  return { r, s };
}

