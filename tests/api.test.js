// Checks the server functions with a pretend PMS and a pretend portal database (no network, test data only).
// The point: an owner only ever gets their own units, stays, paid statements and visible tickets.
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { generateKeyPairSync, createSign } from 'node:crypto';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
process.env.PMS_ADMIN_JSON = JSON.stringify({ client_email: 'pms@x', private_key: privateKey, project_id: 'pms-test' });
process.env.PORTAL_ADMIN_JSON = JSON.stringify({ client_email: 'portal@x', private_key: privateKey, project_id: 'portal-test' });
process.env.PORTAL_FIREBASE_API_KEY = 'key';

// ---- pretend Firestore ----
const store = { 'pms-test': {}, 'portal-test': {} };
const enc = v => v == null ? { nullValue: null } : typeof v === 'string' ? { stringValue: v } : typeof v === 'boolean' ? { booleanValue: v }
  : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }) : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } }
  : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } };
const docOf = (pid, path) => ({ name: `projects/${pid}/databases/(default)/documents/${path}`, fields: Object.fromEntries(Object.entries(store[pid][path]).map(([k, v]) => [k, enc(v)])) });
const dec = v => ('stringValue' in v ? v.stringValue : 'booleanValue' in v ? v.booleanValue : 'integerValue' in v ? Number(v.integerValue) : v.doubleValue);
const reads = [];
const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });

const users = {};
const made = {}, mails = [];   // accounts made by api/register.js, emails sent through the pretend script
let certFetches = 0;
globalThis.fetch = async (url, init = {}) => {
  url = String(url); const body = init.body && typeof init.body === 'string' ? JSON.parse(init.body) : {};
  if (url.startsWith('https://identitytoolkit.googleapis.com') && url.includes('accounts:lookup')) { const u = users[body.idToken]; return u ? json({ users: [u] }) : json({}, 400); }
  if (url.startsWith('https://identitytoolkit.googleapis.com') && url.endsWith('/projects/portal-test/accounts')) { if (made[body.email]) return json({ error: { message: 'DUPLICATE_EMAIL' } }, 400); made[body.email] = body.password; return json({ localId: 'n' }); }
  if (url === 'https://script.test/exec') { mails.push(body); return json({ ok: true }); }
  if (url.startsWith('https://identitytoolkit.googleapis.com') && url.endsWith('/projects/portal-test/accounts:sendOobCode')) { return json({ oobLink: `https://x.test/__/auth/action?mode=resetPassword&oobCode=CODE-${body.email}` }); }
  if (url.startsWith('https://www.googleapis.com/robot/v1/metadata/x509/securetoken')) { certFetches++; return { ...json({ k1: publicKey }), headers: { get: () => 'public, max-age=3600' } }; }
  if (url.startsWith('https://oauth2.googleapis.com')) return json({ access_token: 'tok', expires_in: 3600 });
  const m = /projects\/([^/]+)\/databases\/\(default\)\/documents(.*)$/.exec(url);
  if (!m) throw new Error('unexpected fetch ' + url);
  const [, pid, rest] = m, S = store[pid];
  if (rest.startsWith(':runQuery')) {
    const q = body.structuredQuery, f = q.where.compositeFilter ? q.where.compositeFilter.filters : [q.where];
    const out = Object.keys(S).filter(p => p.split('/').length === 2 && p.split('/')[0] === q.from[0].collectionId).filter(p => f.every(({ fieldFilter: x }) => {
      const have = S[p][x.field.fieldPath];
      if (x.op === 'EQUAL') return have === dec(x.value);
      return x.value.arrayValue.values.map(dec).includes(have);
    })).map(p => ({ document: docOf(pid, p) }));
    reads.push(...out.map(o => o.document.name)); return json(out);
  }
  if (rest.startsWith(':batchGet')) return json(body.documents.map(d => { const p = d.split('/documents/')[1]; reads.push(p); return S[p] ? { found: docOf(pid, p) } : { missing: d }; }));
  const path = decodeURIComponent(rest.replace(/^\//, '').split('?')[0]);
  if (init.method === 'PATCH') { S[path] = { ...(S[path] || {}), ...Object.fromEntries(Object.entries(body.fields).map(([k, v]) => [k, dec(v)])) }; return json({}); }
  if (init.method === 'DELETE') { delete S[path]; return json({}); }
  const parts = path.split('/');
  if (parts.length % 2 === 1) { const docs = Object.keys(S).filter(p => p.startsWith(path + '/') && p.split('/').length === parts.length + 1).map(p => docOf(pid, p)); return json({ documents: docs }); }
  return S[path] ? json(docOf(pid, path)) : json({}, 404);
};

const { default: portal } = await import('../api/portal.js');
const { default: register } = await import('../api/register.js');

const call = async (token, action, extra = {}, method = 'POST') => {
  let status = 0, data;
  await portal({ method, headers: { authorization: `Bearer ${token}` }, body: { action, ...extra } }, { status(c) { status = c; return this; }, json(d) { data = d; } });
  return { status, data };
};
const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

beforeEach(() => {
  reads.length = 0;
  Object.assign(users, { 'tok-A': { localId: 'uA', email: 'Owner.A@example.com', emailVerified: true }, 'tok-A2': { localId: 'uA2', email: 'co.a@example.com', emailVerified: true },
    'tok-B': { localId: 'uB', email: 'owner.b@example.com', emailVerified: true }, 'tok-U': { localId: 'uU', email: 'owner.a@example.com', emailVerified: false },
    'tok-X': { localId: 'uX', email: 'stranger@example.com', emailVerified: true } });
  const P = store['pms-test'];
  for (const k of Object.keys(P)) delete P[k];
  store['portal-test'] = {};
  Object.assign(P, {
    'owners/oA': { active: true }, 'owners/oB': { active: true }, 'owners/oC': { active: false },
    'owners/oA/private/contact': { fullName: 'Owner A', email: 'owner.a@example.com', coOwners: [{ fullName: 'Co A', email: 'co.a@example.com' }] },
    'owners/oB/private/contact': { fullName: 'Owner B', email: 'owner.b@example.com' },
    'owners/oC/private/contact': { fullName: 'Off', email: 'stranger@example.com' },
    'properties/p1': { name: 'Test Tower', info: { address: '1 Test Road', city: 'KL', ezeeAccount: 'SECRET' }, photoFileId: 'DRIVEPHOTO1' },
    'units/uA1': { ownerId: 'oA', propertyId: 'p1', unitCode: 'T-01', active: true, info: { bedrooms: 2, jmb: 'private-ish' } },
    'units/uB1': { ownerId: 'oB', propertyId: 'p1', unitCode: 'T-02', active: true, info: {} },
    'units/uA1/ownership/x1': { ownerId: 'oA', from: '2026-03-01' },
    'offlineBookings/b1': { unitId: 'uA1', arrival: day(10), departure: day(40), nights: 30, status: 'confirmed', ezeeReservationNo: 'R1', monthlyRent: 2000, rental: 0, securityDeposit: 4000, guestName: 'NO' },
    'offlineBookings/b2': { unitId: 'uB1', arrival: day(10), departure: day(12), status: 'confirmed' },
    'offlineBookings/b3': { unitId: 'uA1', arrival: day(5), departure: day(7), status: 'cancelled' },
    'bookings/R1': { unitId: 'uA1', reservationNo: 'R1', arrival: day(10), departure: day(40), status: 'active', departureMonth: day(40).slice(0, 7) },
    'bookings/R2': { unitId: 'uA1', reservationNo: 'R2', arrival: day(-20), departure: day(-18), nights: 2, status: 'active', departureMonth: day(-18).slice(0, 7), guestName: 'NO', allRoomCharges: 300, commission: 55, sst: 24, edits: { allRoomCharges: 320 } },
    'bookings/R3': { unitId: 'uA1', reservationNo: 'R3', arrival: '2026-01-05', departure: '2026-01-07', status: 'active', departureMonth: '2026-01' },
    'bookings/R4': { unitId: 'uB1', reservationNo: 'R4', arrival: day(-3), departure: day(-1), status: 'active', departureMonth: day(-1).slice(0, 7) },
    'statements/uA1_2026-09': { unitId: 'uA1', unitCode: 'T-01', month: '2026-09', status: 'completed', paymentStatus: 'paid', paidAmount: 100, paidDate: '2026-10-05', paidRef: 'REF1', arrangementLabel: 'Profit share', rates: { serviceFeePct: 0.4 }, totals: { payout: 100 }, lines: [{ source: 'Airbnb', arrival: '2026-09-01', departure: '2026-09-03', nights: 2, pto: 100 }] },
    'statements/uA1_2026-10': { unitId: 'uA1', unitCode: 'T-01', month: '2026-10', status: 'completed', paymentStatus: 'pending', totals: { payout: 50 } },
    'statements/uA1_2026-01': { unitId: 'uA1', unitCode: 'T-01', month: '2026-01', status: 'completed', paymentStatus: 'paid', paidAmount: 9, totals: { payout: 9 } },
    'statements/uB1_2026-09': { unitId: 'uB1', unitCode: 'T-02', month: '2026-09', status: 'completed', paymentStatus: 'paid', paidAmount: 77, totals: { payout: 77 } },
    'issues/i1': { type: 'customer', unitId: 'uA1', title: 'Leaking tap', status: 'progress', reportDate: '2026-11-02', driveFolderId: 'F1' },
    'issues/i2': { type: 'customer', unitId: 'uA1', title: 'Hidden job', status: 'open', reportDate: '2026-11-03', hideFromOwner: true },
    'issues/i3': { type: 'customer', unitId: 'uB1', title: 'Other owner job', status: 'open', reportDate: '2026-11-03' },
    'issues/i4': { type: 'inhouse', unitId: 'uA1', title: 'Internal', status: 'open' }
  });
});

describe('who may use the portal', () => {
  it('refuses a login with no token or a bad token', async () => { expect((await call('', 'overview')).status).toBe(401); expect((await call('nope', 'overview')).status).toBe(401); });
  it('refuses an unverified email', async () => { const r = await call('tok-U', 'overview'); expect(r.status).toBe(403); expect(r.data.error).toMatch(/verify/i); });
  it('refuses an email that is not an owner', async () => { expect((await call('tok-X', 'overview')).status).toBe(403); });
  it('refuses a switched-off owner', async () => { expect((await call('tok-X', 'overview')).data.error).toMatch(/not registered/); });
  it('matches the email in any capitals and finds a co-owner by their own email', async () => {
    expect((await call('tok-A', 'overview')).data.profile).toEqual({ name: 'Owner A', email: 'owner.a@example.com' });
    const co = await call('tok-A2', 'overview'); expect(co.data.profile.name).toBe('Co A'); expect(co.data.units.map(u => u.code)).toEqual(['T-01']);
  });
});

describe('an owner sees only their own data', () => {
  it('units: own units only, no private property fields', async () => {
    const r = (await call('tok-A', 'overview')).data;
    expect(r.units).toHaveLength(1); expect(r.units[0]).toMatchObject({ code: 'T-01', property: 'Test Tower', arrangement: 'Profit share', feePct: 0.4, owner_since: '2026-03-01' });
    expect(JSON.stringify(r)).not.toMatch(/SECRET|private-ish|T-02|Owner B/);
  });
  it('units: says the building has a photo, but never sends its Drive file ID (Dec 2026)', async () => {
    const r = (await call('tok-A', 'overview')).data;
    expect(r.units[0]).toMatchObject({ propertyId: 'p1', hasPhoto: true });
    expect(JSON.stringify(r)).not.toMatch(/DRIVEPHOTO1/);
  });
  it('stays: dates and nights only, no cancelled, no duplicates of an eZee-keyed booking, nothing before ownership, nothing of others', async () => {
    const s = (await call('tok-A', 'stays')).data.stays;
    expect(s.map(x => x.arrival)).toEqual([day(10), day(-20)]);   // R1 is the eZee copy of offline b1: shown once
    expect(Object.keys(s[0]).sort()).toEqual(['arrival', 'departure', 'grossPer', 'grossRental', 'nights', 'property', 'source', 'unit']);
    expect(s[0]).toMatchObject({ grossRental: 2000, grossPer: 'month' });   // Widebed long stay: monthly rent, deposit never shown
    expect(s[1]).toMatchObject({ grossRental: 320, grossPer: 'stay' });     // eZee: room charges (saved edit wins), no commission or SST
    expect(JSON.stringify(s)).not.toMatch(/guestName|NO|T-02|4000|"commission"|"sst"/);
  });
  it('payments: paid only, from ownership start, own units only', async () => {
    const p = (await call('tok-A', 'payments')).data.payments;
    expect(p.map(x => x.id)).toEqual(['uA1_2026-09']); expect(p[0]).toMatchObject({ amount: 100, ref: 'REF1', paidDate: '2026-10-05' });
  });
  it('statement data: only a paid statement of their own', async () => {
    const ok = await call('tok-A', 'statement', { id: 'uA1_2026-09' }); expect(ok.status).toBe(200); expect(ok.data.pdf.lines[0].amount).toBe(100);
    for (const id of ['uA1_2026-10', 'uB1_2026-09', 'uA1_2026-01', 'nope']) expect((await call('tok-A', 'statement', { id })).status).toBe(404);
  });
  it('terms: not agreed at first, then recorded and shown', async () => {
    const first = (await call('tok-A', 'terms')).data.terms;
    expect(first.accepted).toBe(false);
    const done = (await call('tok-A', 'acceptTerms')).data.terms;
    expect(done.accepted).toBe(true); expect(done.acceptedAt).toMatch(/^\d{4}-\d\d-\d\dT/);
    expect((await call('tok-A', 'terms')).data.terms.accepted).toBe(true);
    expect((await call('tok-B', 'terms')).data.terms.accepted).toBe(false);   // another owner is asked separately
  });
  it('tickets: status only, not hidden ones, not other units, not in-house', async () => {
    const t = (await call('tok-A', 'tickets')).data.tickets;
    expect(t.map(x => x.id)).toEqual(['i1']); expect(t[0]).toMatchObject({ status: 'In progress', title: 'Leaking tap' });
    expect(Object.keys(t[0]).sort()).toEqual(['date', 'hasFiles', 'id', 'property', 'status', 'title', 'unit']);
  });
  it('ticket files: refused for a hidden ticket or another owner\'s ticket', async () => {
    for (const id of ['i2', 'i3', 'i4', 'zzz']) expect((await call('tok-A', 'ticketFiles', { id })).status).toBe(404);
  });
  it('the other owner gets their own data and nothing of A', async () => {
    const b = await call('tok-B', 'payments'); expect(b.data.payments.map(x => x.id)).toEqual(['uB1_2026-09']);
    expect((await call('tok-B', 'statement', { id: 'uA1_2026-09' })).status).toBe(404);
    expect((await call('tok-B', 'tickets')).data.tickets.map(x => x.id)).toEqual(['i3']);
  });
  it('one unit page: only that unit, and never a unit of another owner', async () => {
    expect((await call('tok-A', 'stays', { unitId: 'uA1' })).data.stays.every(x => x.unit === 'T-01')).toBe(true);
    expect((await call('tok-A', 'payments', { unitId: 'uA1' })).data.payments.map(x => x.id)).toEqual(['uA1_2026-09']);
    expect((await call('tok-A', 'tickets', { unitId: 'uA1' })).data.tickets.map(x => x.id)).toEqual(['i1']);
    for (const a of ['stays', 'payments', 'tickets']) expect((await call('tok-A', a, { unitId: 'uB1' })).status).toBe(404);
  });
  it('unknown actions and wrong methods are refused', async () => { expect((await call('tok-A', 'dump')).status).toBe(400); expect((await call('tok-A', 'overview', {}, 'GET')).status).toBe(405); });
  it('overview says whether each unit is occupied today', async () => {
    store['pms-test']['offlineBookings/b9'] = { unitId: 'uA1', arrival: day(-1), departure: day(2), nights: 3, status: 'confirmed' };
    const real = Date.now, later = real() + 120000;   // past the 30 second server memory
    vi.spyOn(Date, 'now').mockImplementation(() => later);
    try { expect((await call('tok-A', 'overview')).data.units[0].occupied).toBe(true); } finally { vi.restoreAllMocks(); }
  });
});

describe('register', () => {
  const reg = async (body, headers = { host: 'portal.test', 'x-forwarded-host': 'evil.test' }) => { let status = 0, data; await register({ method: 'POST', headers, body }, { status(c) { status = c; return this; }, json(d) { data = d; } }); return { status, data }; };
  beforeAll(() => { process.env.DRIVE_SCRIPT_URL = 'https://script.test/exec'; process.env.DRIVE_SCRIPT_KEY = 'k'; });
  afterAll(() => { delete process.env.DRIVE_SCRIPT_URL; delete process.env.DRIVE_SCRIPT_KEY; });
  it('emails the link only to a PMS owner email (or co-owner)', async () => {
    expect((await reg({ email: 'Owner.A@example.com' })).status).toBe(200);
    expect((await reg({ email: 'co.a@example.com' })).status).toBe(200);
    expect((await reg({ email: 'stranger@example.com' })).status).toBe(403);   // owner switched off
    expect((await reg({ email: 'nobody@example.com' })).status).toBe(403);
    expect(mails.map(m => [m.action, m.to])).toEqual([['portalMail', 'owner.a@example.com'], ['portalMail', 'co.a@example.com']]);
    expect(mails[0].text).toContain('https://portal.test/set-password?oobCode=CODE-owner.a%40example.com');
    expect(mails[0].html).not.toContain('evil.test');
    expect(Object.keys(made)).toEqual(['owner.a@example.com', 'co.a@example.com']);
  });
  it('never uses a password from the caller; forgot says nothing about who is an owner', async () => {
    expect((await reg({ email: 'bad' })).status).toBe(400);
    expect((await reg({ email: 'owner.b@example.com', password: 'Chosen-by-caller1!' })).status).toBe(200);
    expect(made['owner.b@example.com']).not.toBe('Chosen-by-caller1!');
    const before = mails.length;
    expect((await reg({ email: 'nobody@example.com', forgot: true })).status).toBe(200);
    expect(mails.length).toBe(before);
  });
  it('sends at most 5 emails an hour to one address', async () => {
    const got = [];
    for (let i = 0; i < 6; i++) got.push((await reg({ email: 'owner.b@example.com', forgot: true })).status);
    expect(got.at(-1)).toBe(429);
    expect(got.filter(x => x === 200).length).toBeLessThanOrEqual(5);
  });
});

describe('owner booking requests', () => {
  const P = () => store['pms-test'];
  const mine = () => Object.entries(P()).filter(([p]) => p.startsWith('ownerBookingRequests/'));
  it('an owner asks to book their own unit: saved as pending, categorised Owner Booking, staff notified', async () => {
    const r = await call('tok-A', 'requestBooking', { unitId: 'uA1', arrival: day(50), departure: day(53), note: 'Family visit' });
    expect(r.status).toBe(200); expect(r.data.request).toMatchObject({ unit: 'T-01', status: 'pending', nights: 3, note: 'Family visit' });
    const [[, rec]] = mine();
    expect(rec).toMatchObject({ ownerId: 'oA', unitId: 'uA1', status: 'pending', category: 'Owner Booking', arrival: day(50), departure: day(53), createdVia: 'owner-portal' });
    const notes = Object.entries(P()).filter(([p]) => p.startsWith('notifications/')).map(([, n]) => n);
    expect(notes.map(n => n.recipientRole).sort()).toEqual(['director', 'operations']);
    expect(notes[0]).toMatchObject({ type: 'ownerBooking', link: '/Portfolio/bookings', title: 'Owner booking request' });
    expect((await call('tok-A', 'bookingRequests')).data.requests.map(x => x.arrival)).toEqual([day(50)]);
  });
  it('refused: someone else\'s unit, past dates, bad dates, a clash with a booking, a clash with their own request', async () => {
    expect((await call('tok-A', 'requestBooking', { unitId: 'uB1', arrival: day(50), departure: day(53) })).status).toBe(404);
    expect((await call('tok-A', 'requestBooking', { unitId: 'uA1', arrival: day(-3), departure: day(2) })).status).toBe(400);
    expect((await call('tok-A', 'requestBooking', { unitId: 'uA1', arrival: day(60), departure: day(60) })).status).toBe(400);
    expect((await call('tok-A', 'requestBooking', { unitId: 'uA1', arrival: '2026-02-30', departure: day(60) })).status).toBe(400);
    expect((await call('tok-A', 'requestBooking', { unitId: 'uA1', arrival: day(12), departure: day(14) })).status).toBe(400);   // inside b1 (day 10 to 40)
    await call('tok-A', 'requestBooking', { unitId: 'uA1', arrival: day(60), departure: day(62) });
    expect((await call('tok-A', 'requestBooking', { unitId: 'uA1', arrival: day(61), departure: day(64) })).status).toBe(400);
    expect(mine()).toHaveLength(1);
    expect((await call('tok-U', 'requestBooking', { unitId: 'uA1', arrival: day(70), departure: day(72) })).status).toBe(403);   // email not verified
  });
  it('owners see only their own requests; the answer from staff shows; waiting ones can be cancelled by their owner only', async () => {
    const id = (await call('tok-A', 'requestBooking', { unitId: 'uA1', arrival: day(80), departure: day(82) })).data.request.id;
    expect((await call('tok-B', 'bookingRequests')).data.requests).toEqual([]);
    expect((await call('tok-B', 'cancelBookingRequest', { id })).status).toBe(404);
    P()[`ownerBookingRequests/${id}`].status = 'declined'; P()[`ownerBookingRequests/${id}`].declineReason = 'Unit under repair';
    expect((await call('tok-A', 'bookingRequests')).data.requests[0]).toMatchObject({ status: 'declined', declineReason: 'Unit under repair' });
    expect((await call('tok-A', 'cancelBookingRequest', { id })).status).toBe(400);
    P()[`ownerBookingRequests/${id}`].status = 'pending';
    expect((await call('tok-A', 'cancelBookingRequest', { id })).status).toBe(200);
    expect((await call('tok-A', 'bookingRequests')).data.requests).toEqual([]);   // cancelled ones are not listed
  });
  it('at most 10 waiting at once', async () => {
    for (let i = 0; i < 10; i++) expect((await call('tok-A', 'requestBooking', { unitId: 'uA1', arrival: day(100 + i * 3), departure: day(101 + i * 3) })).status).toBe(200);
    expect((await call('tok-A', 'requestBooking', { unitId: 'uA1', arrival: day(200), departure: day(201) })).status).toBe(400);
  });
});

// Dec 2026 (speed): a Firebase ID token is checked on the server with Google's public keys; Google's account lookup still runs alongside.
describe('signed sign-in tokens', () => {
  const { privateKey: otherKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
  const b = v => Buffer.from(JSON.stringify(v)).toString('base64url');
  const jwt = (claims, key = privateKey, kid = 'k1') => {
    const now = Math.floor(Date.now() / 1000);
    const head = b({ alg: 'RS256', kid, typ: 'JWT' }), body = b({ aud: 'portal-test', iss: 'https://securetoken.google.com/portal-test', iat: now - 10, exp: now + 3600, ...claims });
    return `${head}.${body}.${createSign('RSA-SHA256').update(`${head}.${body}`).sign(key, 'base64url')}`;
  };
  it('accepts a correctly signed token and sends the terms with the Home answer', async () => {
    const t = jwt({ sub: 'uA', email: 'owner.a@example.com', email_verified: true });
    users[t] = users['tok-A'];
    const r = await call(t, 'overview');
    expect(r.status).toBe(200); expect(r.data.profile.name).toBe('Owner A');
    expect(r.data.terms).toMatchObject({ accepted: false });
    expect(certFetches).toBeGreaterThan(0);
  });
  it('refuses a token signed with another key, or for another project', async () => {
    const bad = jwt({ sub: 'uA', email: 'owner.a@example.com', email_verified: true }, otherKey);
    expect((await call(bad, 'overview')).status).toBe(401);
    const other = jwt({ sub: 'uA', email: 'owner.a@example.com', email_verified: true, aud: 'someone-else' });
    expect((await call(other, 'overview')).status).toBe(401);
  });
  it('refuses when Google says the token belongs to someone else or the account is gone', async () => {
    const t = jwt({ sub: 'uZ', email: 'owner.a@example.com', email_verified: true });
    users[t] = users['tok-A'];   // Google answers uA, the token says uZ
    expect((await call(t, 'overview')).status).toBe(401);
    const gone = jwt({ sub: 'uY', email: 'owner.a@example.com', email_verified: true });
    expect((await call(gone, 'overview')).status).toBe(401);
    expect(store['portal-test']['ownerLinks/uY']).toBeUndefined();   // nothing written for a token Google did not confirm
  });
});
