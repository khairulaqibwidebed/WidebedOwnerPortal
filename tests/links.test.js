// Other bookings on one tenant login. The database is a stand-in kept in memory.
import { describe, it, expect, vi, beforeAll } from 'vitest';

const db = new Map();
const get = p => (db.has(p) ? { ...db.get(p), id: p.split('/').pop() } : null);
vi.mock('../api/_lib.js', async real => ({
  ...(await real()),
  pms: () => 'pms', portal: () => 'portal',
  getDoc: async (k, p) => get(p),
  getDocTimed: async (k, p) => (db.has(p) ? { data: get(p), updateTime: 't' } : null),
  batchGet: async (k, paths) => Object.fromEntries(paths.filter(p => db.has(p)).map(p => [p, get(p)])),
  query: async (k, col, filters) => [...db.keys()].filter(p => p.startsWith(col + '/') && filters.every(([f, , v]) => db.get(p)[f] === v)).map(get),
  setDoc: async (k, p, data) => { db.set(p, { ...db.get(p), ...data }); },
  deleteDoc: async (k, p) => { db.delete(p); },
  commit: async (k, writes) => {
    for (const w of writes) if (w.exists === false && db.has(w.path)) throw new Error('exists');
    for (const w of writes) db.set(w.path, w.mask ? { ...db.get(w.path), ...w.data } : { ...w.data });
  },
  myDay: () => '2026-12-24'
}));

const { default: handler } = await import('../api/tenant.js');

async function call(body, auth = '') {
  let status = 0, out;
  const res = { setHeader() {}, status(s) { status = s; return this; }, json(j) { out = j; return this; }, end() {} };
  await handler({ method: 'POST', headers: { authorization: auth, host: 'localhost:5174' }, body }, res);
  return { status, ...out };
}
const staff = body => call(body, 'Bearer staff');
const booking = (no, unit, arrival, departure) => ({ bookingNo: no, unitCode: unit, arrival, departure, propertyId: 'p1', status: 'confirmed' });

beforeAll(() => {
  process.env.TENANT_SESSION_SECRET = 'x'.repeat(40);
  process.env.PMS_FIREBASE_API_KEY = 'k';
  vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => ({ users: [{ localId: 'u1' }] }) }));
  db.set('users/u1', { role: 'director', displayName: 'Test Director', active: true });
  db.set('offlineBookings/a', booking('ANG-004', 'ANG 2003', '2026-12-08', '2027-01-05'));
  db.set('offlineBookings/b', booking('NOV-053', 'N-27-12', '2027-01-05', '2027-02-05'));
  db.set('offlineBookings/c', booking('RB-009', 'R 1', '2026-12-01', '2027-01-01'));
});

describe('other bookings on one login', () => {
  let password, token;
  const stay = extra => call({ action: 'stay', ...extra }, `Tenant ${token}`);
  const signIn = no => call({ action: 'login', bookingNo: no, password });

  it('adds nothing to a login with one booking', async () => {
    ({ password } = await staff({ action: 'reset', bookingId: 'b' }));
    const login = await signIn('NOV-053');
    token = login.token;
    expect([login.status, login.pick]).toEqual([403, undefined]);   // this one only opens 7 days before check-in
  });

  it('shows an attached booking under the same booking no.', async () => {
    const added = await staff({ action: 'linkAdd', bookingId: 'b', bookingIds: ['a'] });
    expect([added.status, added.bookings.map(x => x.id)]).toEqual([200, ['a']]);
    expect((await staff({ action: 'links', bookingId: 'a' })).under.bookingNo).toBe('NOV-053');
    const login = await signIn('nov-053');
    expect([login.status, login.pick]).toEqual([200, 'a']);
    token = login.token;
    expect((await stay({})).stay.unit).toBe('ANG 2003');
    expect((await stay({ booking: 'b' })).stay.unit).toBe('N-27-12');
    const other = await stay({ booking: 'c' });
    expect([other.status, other.code]).toEqual([403, 'gone']);
  });

  it('keeps a booking under one login only', async () => {
    await staff({ action: 'reset', bookingId: 'c' });
    expect((await staff({ action: 'linkAdd', bookingId: 'c', bookingIds: ['a'] })).status).toBe(409);
    expect((await staff({ action: 'linkAdd', bookingId: 'c', bookingIds: ['b'] })).status).toBe(409);
    expect((await staff({ action: 'linkAdd', bookingId: 'a', bookingIds: ['c'] })).status).toBe(409);
  });

  it('still signs in when the main booking is cancelled', async () => {
    db.get('offlineBookings/b').status = 'cancelled';
    expect((await signIn('NOV-053')).status).toBe(200);
    db.get('offlineBookings/b').status = 'confirmed';
  });

  it('cuts a removed booking off at once', async () => {
    expect((await staff({ action: 'linkRemove', bookingId: 'b', otherId: 'a' })).bookings).toEqual([]);
    expect((await stay({ booking: 'a' })).status).toBe(403);   // and NOV-053 by itself is not open yet
    expect(db.has('tenantLinks/b')).toBe(false);
  });
});
