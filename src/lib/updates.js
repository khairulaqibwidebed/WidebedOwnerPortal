// "Updates" (the bell): built in the browser from data the portal already loads (payments, repairs, your booking requests).
// Nothing new is stored on the server. "Seen" is remembered in this browser only.
import { reactive } from 'vue';
import { dmy, monthName, rm } from '@/lib/format.js';

const KEY = 'wb-updates-seen';
export const updates = reactive({ fresh: false });
const seenAt = () => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } };

const REQ = { pending: 'waiting for Widebed', confirmed: 'booked', declined: 'Widebed could not book these dates' };
// Newest first. Each item: { icon, tone, title, sub, date (YYYY-MM-DD), to }
export function buildUpdates({ payments = [], tickets = [], requests = [] }) {
  const out = [];
  const months = new Map();
  for (const p of payments) { const m = months.get(p.month) || { n: 0, total: 0, date: '' }; m.n++; m.total += +p.amount || 0; if ((p.paidDate || '') > m.date) m.date = p.paidDate || ''; months.set(p.month, m); }
  for (const [month, m] of months) out.push({ icon: 'pay', tone: 'green', title: `${monthName(month)} is paid`, sub: `${m.n} ${m.n === 1 ? 'unit' : 'units'} · ${rm(m.total)}`, date: m.date, to: '/payments' });
  for (const t of tickets) {
    const word = t.status === 'Completed' ? 'Repair finished' : t.status === 'In progress' ? 'We are fixing it' : 'Repair reported';
    out.push({ icon: 'wrench', tone: t.status === 'Completed' ? 'green' : 'amber', title: `${word}: ${t.title}`, sub: t.unit, date: t.date || '', to: `/maintenance/${t.id}` });
  }
  for (const r of requests) out.push({ icon: 'cal', tone: r.status === 'confirmed' ? 'green' : r.status === 'declined' ? '' : 'amber', title: `Your stay request: ${REQ[r.status] || r.status}`, sub: `${r.unit} · ${dmy(r.arrival)} to ${dmy(r.departure)}`, date: r.created || r.arrival || '', to: '/stays' });
  return out.filter(x => x.date).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 30);
}
// Show the dot on the bell when something is newer than the last visit to Updates
export function noteUpdates(items) { const s = seenAt(); updates.fresh = items.some(x => x.date > s); }
export function markSeen(items) {
  const top = items[0]?.date || new Date().toISOString().slice(0, 10);
  try { localStorage.setItem(KEY, top); } catch { /* private mode: the dot just stays */ }
  updates.fresh = false;
}
export const isNew = (item, seen = seenAt()) => item.date > seen;
export const lastSeen = seenAt;
