// Other bookings on one tenant login (24 Dec 2026, Khairul), for a tenant who moves between units: the tenant keeps the main
// booking's no. and password, and staff attach their other bookings to it. Bills and payments stay on each booking.
// PORTAL Firestore only:
//   tenantLinks/{mainBookingId}      { bookingIds: [the attached ones], updatedAt, updatedBy }
//   tenantLinkedTo/{bookingId}       { mainId }     a booking is attached to one main booking at most
import { HttpError, portal, pms, getDoc, getDocTimed, batchGet, commit, deleteDoc, lower } from './_lib.js';
import { day } from './_data.js';

export const MAX_LINKED = 20;
const ID_OK = /^[A-Za-z0-9_-]{1,120}$/;
const path = id => `tenantLinks/${id}`;
const toPath = id => `tenantLinkedTo/${id}`;

export const linkedIds = async mainId => (await getDoc(portal(), path(mainId)))?.bookingIds || [];
// The main booking this one is attached to, or '' (a leftover pointer counts as none)
export async function mainOf(bookingId) {
  const p = await getDoc(portal(), toPath(bookingId));
  return p && (await linkedIds(p.mainId)).includes(bookingId) ? p.mainId : '';
}
// PMS bookings by id: not cancelled, oldest arrival first
export async function liveBookings(ids) {
  if (!ids.length) return [];
  const d = await batchGet(pms(), ids.map(i => `offlineBookings/${i}`));
  return ids.map(i => d[`offlineBookings/${i}`] && { ...d[`offlineBookings/${i}`], id: i })
    .filter(b => b && lower(b.status) !== 'cancelled')
    .sort((a, b) => day(a.arrival).localeCompare(day(b.arrival)));
}
export const whenOf = (b, today) => (day(b.departure) < today ? 'past' : day(b.arrival) > today ? 'next' : 'now');
// Shown first: the stay they are in, else the next one, else the last one
export const currentOf = (list, today) => list.filter(b => whenOf(b, today) === 'now').pop() || list.find(b => whenOf(b, today) === 'next') || list[list.length - 1] || null;
// The login works from the earliest booking's window to the latest one's, so older unpaid bills stay reachable
export function spanOf(list, set, windowOf) {
  const w = list.map(b => windowOf(b, set.daysAfter, set.daysBefore)).filter(Boolean);
  return w.length ? { from: w.map(x => x.from).sort()[0], until: w.map(x => x.until).sort().pop() } : null;
}
export const bookingRow = (b, today) => ({ id: b.id, bookingNo: b.bookingNo || '', unit: b.unitCode || '', property: b.propertyName || '',
  arrival: day(b.arrival), departure: day(b.departure), when: whenOf(b, today) });

export async function addLinks(mainId, ids, by) {
  const x = await getDocTimed(portal(), path(mainId)), have = x?.data.bookingIds || [];
  const add = [...new Set(Array.isArray(ids) ? ids : [])].filter(i => i !== mainId && !have.includes(i));
  if (add.some(i => typeof i !== 'string' || !ID_OK.test(i))) throw new HttpError(400, 'Bad request.');
  if (!add.length) throw new HttpError(400, 'Pick at least one other booking.');
  if (have.length + add.length > MAX_LINKED) throw new HttpError(400, `At most ${MAX_LINKED} other bookings on one login.`);
  if (await mainOf(mainId)) throw new HttpError(409, 'This booking is itself shown under another one. Add bookings there.');
  for (const i of add) {
    if (await mainOf(i)) throw new HttpError(409, 'One of those bookings is already on another login. Remove it there first.');
    if ((await linkedIds(i)).length) throw new HttpError(409, 'One of those bookings has bookings of its own on its login. Remove them first.');
  }
  await commit(portal(), [
    { path: path(mainId), data: { bookingIds: [...have, ...add], updatedAt: new Date().toISOString(), updatedBy: by }, ...(x ? { updateTime: x.updateTime } : { exists: false }) },
    ...add.map(i => ({ path: toPath(i), data: { mainId } }))
  ]);
}
export async function removeLink(mainId, bookingId, by) {
  const x = await getDocTimed(portal(), path(mainId)), have = x?.data.bookingIds || [];
  if (!have.includes(bookingId)) return;
  const left = have.filter(i => i !== bookingId);
  if (left.length) await commit(portal(), [{ path: path(mainId), data: { bookingIds: left, updatedAt: new Date().toISOString(), updatedBy: by }, mask: true, updateTime: x.updateTime }]);
  else await deleteDoc(portal(), path(mainId));
  await deleteDoc(portal(), toPath(bookingId));
}
