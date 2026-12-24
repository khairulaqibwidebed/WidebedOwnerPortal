// Tenant portal: Issues (4 Dec 2026, Khairul). Used by api/tenant.js (actions issues, issueRaise, issuePhoto, issueChat,
// issueSend, issuePic).
// A tenant's report is first a REQUEST (PMS tenantRequests/TR-0001, status 'review'). Directors and Operations of the
// property review it (PMS Site Ops > Tenant Requests), chatting with the tenant. Accepted: they make a normal ticket
// (issues/IS-..., hidden from the owner) and the chat is copied into its comments. Declined: a reason the tenant sees.
// The chat closes either way. Owners see nothing of a request.
// The tenant sees only their own: title, area, text, date, status, their photo count, the decline reason and the review
// chat. Never ticket comments, people, costs or files. Tickets made directly by an earlier version (no tenantRequestId)
// still show, without a chat.
// Photos (up to 5) go to Widebed PMS Files / Issues / <month> / "Tenant issue <unit> <date> (<last 5 of driveRid>)", never to
// the owner's folders. The browser uploads them straight to Drive before the request is made; the links are read from that
// folder by this server, so a tenant can't attach anything else.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { HttpError, pms, getDoc, getDocTimed, batchGet, query, listSub, commit, myDay, driveToken, driveRoot, listFolder, dg } from './_lib.js';
import { newId, folder, monthFolder, UPLOAD } from './_cleaning.js';

// KEEP IN STEP with AREAS in the PMS (src/lib/maintenance.js)
export const AREAS = ['Bedroom', 'Bathroom / Toilet', 'Kitchen', 'Living room', 'Balcony', 'All areas', 'Other'];
const MAX_OPEN = 5, MAX_PHOTOS = 5, MAX_BYTES = 10 * 1024 * 1024;
const clean = (v, n) => String(v || '').replace(/\r\n?/g, '\n').trim().slice(0, n);

const mine = b => Promise.all([query(pms(), 'tenantRequests', [['bookingId', 'EQUAL', b.id]], 200), query(pms(), 'issues', [['bookingId', 'EQUAL', b.id]], 200)])
  .then(([requests, issues]) => ({ requests, issues }));
const live = t => t.status === 'open' || t.status === 'progress';
const openCount = ({ requests, issues }) => requests.filter(r => r.status === 'review').length + issues.filter(t => t.source === 'tenant' && live(t)).length;
const TICKET = { open: 'Accepted', progress: 'In progress', done: 'Completed', deleted: 'Closed' };
// The tenant's own words, without the line an earlier version added for staff
const own = body => String(body || '').split('\n\nSent from the tenant portal')[0];
function view(data) {
  const byId = new Map(data.issues.map(t => [t.id, t]));
  const rows = data.requests.map(r => {
    const t = r.status === 'accepted' ? byId.get(r.issueId) : null;
    const status = r.status === 'review' ? 'In review' : r.status === 'declined' ? 'Declined' : TICKET[t?.status] || 'Accepted';
    return { id: t ? t.id : r.id, requestId: r.id, title: String(r.title || ''), area: String(r.area || ''), body: String(r.body || ''), date: String(r.reportDate || ''), status,
      reason: r.status === 'declined' ? String(r.declineReason || '') : '', photos: (r.links || []).length,
      chatAt: String(r.chatLast?.at || ''), chatFrom: r.chatLast?.from || '', chatText: String(r.chatLast?.text || ''), canChat: r.status === 'review', hasChat: r.status === 'review' || !!r.chatLast, at: String(r.createdAt || '') };
  });
  for (const t of data.issues) if (t.source === 'tenant' && !t.tenantRequestId && t.status !== 'deleted')
    rows.push({ id: t.id, requestId: '', title: String(t.title || ''), area: String(t.area || ''), body: own(t.body), date: String(t.reportDate || ''), status: TICKET[t.status] || 'In progress',
      reason: '', photos: Number(t.tenantPhotos) || 0, chatAt: '', chatFrom: '', chatText: '', canChat: false, hasChat: false, at: String(t.createdAt || '') });
  rows.sort((a, b) => b.at.localeCompare(a.at));
  return { areas: AREAS, issues: rows, canNew: openCount(data) < MAX_OPEN };
}

// GET-like: everything the Issues page needs
export async function issuesInfo(b) { return view(await mine(b)); }

// ---------- photos ----------
const RID = /^[a-f0-9]{20}$/, MONTH_OK = /^\d{4}-\d{2} [A-Za-z]+$/;
const sign = (bookingId, rid, month) => createHmac('sha256', process.env.TENANT_SESSION_SECRET || '').update(`issue-photo:${bookingId}:${rid}:${month}`).digest('base64url').slice(0, 32);
// The folder this server gave out for this booking, or null when the values were not signed by it
function given(b, body) {
  const rid = String(body.rid || ''), month = String(body.month || ''), sig = Buffer.from(String(body.sig || ''));
  if (!RID.test(rid) || !MONTH_OK.test(month)) return null;
  const want = Buffer.from(sign(b.id, rid, month));
  return sig.length === want.length && timingSafeEqual(sig, want) ? { rid, month } : null;
}
async function photoFolder(tok, b, rid, month, create) {
  const kind = await folder(tok, driveRoot(), 'Issues', create); if (!kind) return '';
  const m = await folder(tok, kind, month, create); if (!m) return '';
  const tag = `(${rid.slice(-5)})`;
  const hit = (await listFolder(tok, m)).find(f => String(f.name || '').endsWith(tag));
  if (hit || !create) return hit?.id || '';
  const unit = String(b.unitCode || '').replace(/[\\/'"]/g, ' ').trim().slice(0, 40);
  return folder(tok, m, `Tenant issue ${unit} ${myDay()} ${tag}`.replace(/\s+/g, ' '));
}
// Opens a Drive upload for one photo. Sending back the rid / month / sig it gave adds to the same folder.
export async function issuePhoto(b, body, origin) {
  const mime = String(body.mimeType || ''), size = Number(body.size);
  if (!/^image\/(?!svg)[a-z0-9.+-]+$/i.test(mime)) throw new HttpError(400, 'Photos only, please.');
  if (!(size > 0) || size > MAX_BYTES) throw new HttpError(400, 'That photo is too big (10 MB at most).');
  if (openCount(await mine(b)) >= MAX_OPEN) throw new HttpError(400, `You already have ${MAX_OPEN} issues open. Please contact Widebed about anything urgent.`);
  const old = given(b, body), rid = old?.rid || randomBytes(10).toString('hex'), month = old?.month || monthFolder();
  const tok = await driveToken(), folderId = await photoFolder(tok, b, rid, month, true);
  if (old && (await listFolder(tok, folderId)).length >= MAX_PHOTOS) throw new HttpError(400, `Up to ${MAX_PHOTOS} photos.`);
  const s = await dg(`${UPLOAD}/files?uploadType=resumable&supportsAllDrives=true&fields=id`, tok, { method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': mime, 'X-Upload-Content-Length': String(size), ...(origin ? { Origin: origin } : {}) },
    body: JSON.stringify({ name: String(body.name || 'photo.jpg').replace(/[\\/]/g, '_').slice(-80), parents: [folderId], appProperties: { pms: 'issues' } }) });
  return { uploadUrl: s.headers.get('location'), rid, month, sig: sign(b.id, rid, month) };
}
// What the ticket keeps: its folder and a link per photo, read from Drive
async function photosOf(b, body) {
  if (!body.rid) return null;
  const g = given(b, body);
  const tok = g && await driveToken(), folderId = g ? await photoFolder(tok, b, g.rid, g.month, false) : '';
  const files = folderId ? await listFolder(tok, folderId) : [];
  if (!files.length) throw new HttpError(400, 'Your photos did not arrive. Please add them again.');
  return { rid: g.rid, folderId, links: files.slice(0, MAX_PHOTOS).reverse().map(f => ({ name: String(f.name).slice(-80), url: `https://drive.google.com/file/d/${f.id}/view` })) };
}

async function contactOf(b) {
  const p = [`offlineBookings/${b.id}/private/contact`, ...(b.tenantId ? [`tenants/${b.tenantId}/private/contact`] : [])];
  const d = await batchGet(pms(), p);
  return d[p[1]] || d[p[0]] || {};
}
// A PMS notification to Operations (the page there shows each person only their own properties)
const note = (title, message, id) => ({
  path: `notifications/${newId()}`, exists: false, now: ['createdAt'],
  data: { recipientUid: null, recipientRole: 'operations', title: title.slice(0, 200), message: message.slice(0, 600), type: 'issue',
    link: `/Operations/tenant-requests?id=${id}`, refId: id, readBy: [], starredBy: [], createdByUid: null, createdByName: 'Tenant portal' } });

export async function raiseIssue(b, body) {
  const title = clean(body.title, 200).replace(/\s+/g, ' '), text = clean(body.body, 3000), area = String(body.area || '');
  if (!title) throw new HttpError(400, 'Give your issue a short title.');
  if (!AREAS.includes(area)) throw new HttpError(400, 'Please choose where the problem is.');
  if (!text) throw new HttpError(400, 'Describe what happened.');
  const phone = clean(body.phone, 30);
  if (phone && !/^[0-9+()\-\s]{6,30}$/.test(phone)) throw new HttpError(400, 'Check the phone number.');
  const k = pms();
  const [data, who, prop] = await Promise.all([mine(b), contactOf(b), b.propertyId ? getDoc(k, `properties/${b.propertyId}`) : null]);
  if (openCount(data) >= MAX_OPEN) throw new HttpError(400, `You already have ${MAX_OPEN} issues open. Please contact Widebed about anything urgent.`);
  // The same report sent twice (a double tap, a retry after a slow answer) is kept once
  if (data.requests.some(r => r.status === 'review' && r.reportDate === myDay() && r.title === title && r.area === area)) return;

  const pics = await photosOf(b, body);
  const name = String(who.name || '').trim().slice(0, 120) || 'Tenant';
  const ref = String(b.bookingNo || '').slice(0, 60), state = prop?.state || prop?.info?.state || '';
  const rec = { status: 'review', bookingId: b.id, bookingNo: ref, name, phone: phone || String(who.phone || '').slice(0, 30), title, body: text, area,
    unit: b.unitCode || '', unitId: b.unitId || null, property: b.propertyName || prop?.name || '', propertyId: b.propertyId || '', ...(state ? { state } : {}),
    reportDate: myDay(), driveRid: pics?.rid || randomBytes(10).toString('hex'), links: pics?.links || [],
    ...(pics ? { driveFolderId: pics.folderId, driveFolderUrl: `https://drive.google.com/drive/folders/${pics.folderId}` } : {}) };

  // The next TR number and the request in one write. Someone else taking the number at the same moment answers 409: try again.
  for (let attempt = 0; ; attempt++) {
    const counter = await getDocTimed(k, 'counters/tenantRequests');
    const n = counter?.data.next || 1, id = 'TR-' + String(n).padStart(4, '0');
    try {
      await commit(k, [
        { path: 'counters/tenantRequests', data: { next: n + 1 }, ...(counter ? { updateTime: counter.updateTime } : { exists: false }) },
        { path: `tenantRequests/${id}`, exists: false, now: ['createdAt', 'updatedAt'], data: rec },
        note(`Tenant request ${id} to review`, `${name} (${rec.unit || 'a unit'}, booking ${ref}) reported "${title}".`, id)]);
      return;
    } catch (e) {
      if (e.status !== 409 || attempt >= 3) throw e;
    }
  }
}

// ---------- the review chat (4 Dec 2026) ----------
// tenantRequests/{id}/chat. One photo per message, kept in the message as a small JPEG. Open only while the request is in
// review. KEEP IN STEP with requestSource() in the PMS (src/lib/chat-sources.js) and rules Draft 1.37.
const MAX_IMAGE = 420000, MAX_UNANSWERED = 15;
const ID = /^[A-Za-z0-9_-]{1,64}$/;
async function ownRequest(b, id) {
  if (!ID.test(String(id || ''))) throw new HttpError(400, 'Bad request.');
  const r = await getDocTimed(pms(), `tenantRequests/${id}`);
  if (!r || r.data.bookingId !== b.id) throw new HttpError(404, 'This issue was not found.');
  return r;
}
// The newest 100, oldest first, without the photos themselves (each is asked for once, when shown)
async function messagesOf(id) {
  const mask = ['from', 'text', 'createdAt', 'hasImage'].map(f => `&mask.fieldPaths=${f}`).join('');
  return (await listSub(pms(), `tenantRequests/${id}/chat`, `&orderBy=createdAt%20desc${mask}`)).reverse();
}
export async function issueChat(b, body) {
  const { data: r } = await ownRequest(b, body.requestId);
  // Live chat: the open page asks every few seconds with the version it has; nothing new = the messages are not read again
  const version = `${r.status}|${r.chatLast?.at || ''}`;
  if (body.since === version) return { same: true };
  const list = await messagesOf(r.id);
  return { version, canSend: r.status === 'review', messages: list.map(m => ({ id: m.id, from: m.from === 'tenant' ? 'tenant' : 'staff', text: String(m.text || ''), at: String(m.createdAt || ''), photo: m.hasImage === true })) };
}
export async function issuePic(b, body) {
  const { data: r } = await ownRequest(b, body.requestId);
  if (!ID.test(String(body.messageId || ''))) throw new HttpError(400, 'Bad request.');
  const data = String((await getDoc(pms(), `tenantRequests/${r.id}/chat/${body.messageId}`))?.image || '');
  if (!data.startsWith('data:image/')) throw new HttpError(404, 'Photo not found.');
  return { data };
}
export async function issueSend(b, body) {
  const found = await ownRequest(b, body.requestId), r = found.data;
  if (r.status !== 'review') throw new HttpError(400, 'This chat is closed.');
  const text = clean(body.text, 2000), image = String(body.image || '');
  if (!text && !image) throw new HttpError(400, 'Write a message or add a photo first.');
  if (image && (image.length > MAX_IMAGE || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(image))) throw new HttpError(400, 'That photo could not be sent. Try another one.');
  const list = await messagesOf(r.id);
  const lastStaff = list.map(m => m.from).lastIndexOf('staff');
  if (list.length - 1 - lastStaff >= MAX_UNANSWERED) throw new HttpError(400, 'Please wait for our reply before sending more.');
  // The request must not have changed since it was read, so nothing is added to one that was just answered
  const writes = [
    { path: `tenantRequests/${r.id}/chat/${newId()}`, exists: false, now: ['createdAt'], data: { from: 'tenant', text, ...(image ? { image, hasImage: true } : {}), byName: r.name || 'Tenant', byUid: '' } },
    { path: `tenantRequests/${r.id}`, mask: true, updateTime: found.updateTime, now: ['updatedAt'], data: { chatLast: { at: new Date(), from: 'tenant', text: text.slice(0, 140) || 'Photo' } } }];
  // Staff are told once per wait: for the first message after theirs, not for every line
  if (list.length && list[list.length - 1].from === 'staff') writes.push(note(`Tenant message on ${r.id}`, `${r.name || 'The tenant'} (${r.unit || 'a unit'}) replied about "${r.title}".`, r.id));
  await commit(pms(), writes);
  return issueChat(b, { requestId: r.id });
}
