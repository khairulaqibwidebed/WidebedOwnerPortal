// GET /api/file?k=slip|ticket|property&id=<statement, ticket or property id>&f=<Drive file id>&t=<portal ID token>
// property (Dec 2026): the building's photo, only for a property where this owner has a unit, and only the file the PMS set for it.
// Streams ONE photo, video or pay slip to the signed-in owner, after checking that the file sits in the Drive folder of
// a paid statement / visible ticket of THIS owner's units. Supports Range requests so videos play on phones.
// (The token travels in the address because <img>, <video> and downloads cannot send headers; it is a short-lived
// Firebase ID token and the address is only ever used on this site.)
// k=bill (7 Dec 2026): a utility bill's attachment for a TENANT (no Firebase account): &e=<expiry ms>&s=<signature> made by
// api/_bills.js billDetail for that tenant's own bill. The file must still sit in the bill's Drive folder.
import { timingSafeEqual } from 'node:crypto';
import { HttpError, caller, ownerOf, driveToken, fileMeta, payslipFolders, dg, DRIVE_API, fail, pms, getDoc } from './_lib.js';
import { load, ticketOf, statementOf } from './_data.js';
import { folderIdOf, signFile, signProof } from './_bills.js';
import { signReviewFile } from './_cleaning.js';
import { signGuideFile } from './_checkin.js';

export const config = { maxDuration: 60 };

const PHOTO_WIDTH = 1600, PHOTO_SMALL = 400 * 1024;   // originals under 400 KB are already light: sent as they are
// Sizes the browser may ask for with &w=: 1600 (default: building photos, a repair photo opened full screen) and 600 (the small
// squares on a repair page; for a video, a still picture of it)
const WIDTHS = new Set([600, 1600]);
// Resized building and repair photos are kept in this server's memory for 10 minutes (up to 80 pictures / 40 MB), so the next
// look gets them without asking Drive again. Each one keeps the Drive folders it sits in, so a repair photo is only ever sent
// after the same folder check as before. Never slips, and never whole videos.
const kept = new Map(), KEEP_MS = 10 * 60000, KEEP_MAX = 80, KEEP_BYTES = 40 * 1024 * 1024;
const keptBytes = () => [...kept.values()].reduce((n, x) => n + x.buf.length, 0);
function keep(key, v) {
  kept.delete(key); kept.set(key, v);
  while (kept.size > KEEP_MAX || keptBytes() > KEEP_BYTES) kept.delete(kept.keys().next().value);
}
// Drive's resized copy of an image, from its thumbnail link: { buf, type } or null (no thumbnail, Drive refused it, not an image)
// webp (7 Dec 2026, tenant bill files): Drive's copy as WebP (the -rw option), much smaller than PNG or JPEG
async function resized(tok, file, link, w, parents, webp = false) {
  if (!link) return null;
  try {
    // the link ends in a size such as =s220; ask for the width instead (Drive never makes it bigger than the original)
    const opt = `=w${w}${webp ? '-rw' : ''}`;
    const url = /=s\d+(-[a-z0-9-]+)?$/i.test(link) ? link.replace(/=s\d+(-[a-z0-9-]+)?$/i, opt) : `${link}${opt}`;
    const r = await fetch(url, { headers: { Authorization: `Bearer ${tok}` } });
    const type = r.headers.get('content-type') || '';
    if (!r.ok || !/^image\//.test(type)) { r.body?.cancel?.(); return null; }
    const v = { buf: Buffer.from(await r.arrayBuffer()), type, at: Date.now(), parents: parents || [] };
    keep(`${file}|${w}${webp ? '|webp' : ''}`, v);
    return v;
  } catch { return null; }
}

// 23 Dec 2026 (security): only these open inside the page. Anything else (an SVG or HTML file can run script as this site)
// is sent as a plain download, whatever Drive says it is.
const INLINE = /^(image\/(jpeg|png|gif|webp|bmp|heic|heif|avif)|video\/[a-z0-9.+-]+|application\/pdf)$/i;
export function setFileHeaders(res, type, { name = '', download = false } = {}) {
  const safe = INLINE.test(type || '');
  res.setHeader('Content-Type', safe ? type : 'application/octet-stream');
  res.setHeader('Content-Disposition', `${safe && !download ? 'inline' : 'attachment'}${name ? `; filename*=UTF-8''${encodeURIComponent(name)}` : ''}`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
}

function sendPhoto(res, t) {
  res.status(200);
  setFileHeaders(res, t.type);
  res.setHeader('Content-Length', t.buf.length);
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.end(t.buf);
}

// A check-in guide photo or video (10 Dec 2026): signed link still valid and the file was uploaded by the PMS as a guide file.
// Videos go out in pieces of 3 MB at most (the player asks for the next one), so one reply never runs long.
async function guideFile(req, res, u, file) {
  const exp = Number(u.searchParams.get('e')), sig = String(u.searchParams.get('s') || '');
  const want = Buffer.from(signGuideFile(file, exp)), got = Buffer.from(sig);
  if (!(exp > Date.now()) || want.length !== got.length || !timingSafeEqual(want, got)) throw new HttpError(403, 'This link has ended. Open the check-in page again.');
  const tok = await driveToken();
  const meta = await (await dg(`${DRIVE_API}/files/${file}?fields=name,mimeType,size,parents,appProperties,thumbnailLink&supportsAllDrives=true`, tok)).json();
  if (meta.appProperties?.pms !== 'check-in') throw new HttpError(404, 'Not found.');
  const size = Number(meta.size) || 0, video = /^video\//.test(meta.mimeType || '');
  const w = WIDTHS.has(Number(u.searchParams.get('w'))) ? Number(u.searchParams.get('w')) : 0;
  if (w) {
    const t = await resized(tok, file, meta.thumbnailLink, w, meta.parents, true);
    if (t) return sendPhoto(res, t);
    if (video) throw new HttpError(404, 'No picture for this video yet.');
  }
  let range = String(req.headers.range || '');
  const m = /^bytes=(\d+)-(\d*)$/.exec(range);
  if (video && size) {
    const start = m ? Number(m[1]) : 0;
    const end = Math.min(m && m[2] ? Number(m[2]) : size - 1, start + 3 * 1024 * 1024 - 1, size - 1);
    range = `bytes=${start}-${end}`;
  }
  const r = await dg(`${DRIVE_API}/files/${file}?alt=media&supportsAllDrives=true`, tok, { headers: { 'Accept-Encoding': 'identity', ...(range ? { Range: range } : {}) } });
  res.status(r.status);
  setFileHeaders(res, meta.mimeType);
  res.setHeader('Cache-Control', 'private, max-age=300');
  res.setHeader('Accept-Ranges', 'bytes');
  for (const h of ['content-length', 'content-range']) if (r.headers.get(h)) res.setHeader(h, r.headers.get(h));
  for await (const chunk of r.body) res.write(chunk);
  res.end();
}

// A tenant's file (utility bill attachment, or a photo of their own cleaning review): signed link still valid, file inside the
// bill's / review's folder, then streamed like the others. 8 Dec 2026: k=review (api/_cleaning.js reviewOf).
const TENANT_KINDS = {
  bill: { sign: signFile, ended: 'This link has ended. Open the bill again.',
    folder: async id => { const bill = await getDoc(pms(), `utilityBills/${id}`); return folderIdOf(bill?.driveFolder || bill?.invoiceLink); } },
  review: { sign: signReviewFile, ended: 'This link has ended. Open the Cleaning page again.',
    folder: async id => String((await getDoc(pms(), `cleaningRequests/${id}`))?.tenantReview?.driveFolderId || '') },
  // 23 Dec 2026: what the tenant attached to their own payment (api/_bills.js proofFiles picks and signs the files)
  proof: { sign: signProof, ended: 'This link has ended. Open the payment again.', finance: true,
    folder: async id => folderIdOf((await getDoc(pms(), `offlinePayments/${id}`))?.docsLink) }
};
async function billFile(req, res, u, billId, file, kind = 'bill') {
  const K = TENANT_KINDS[kind];
  const exp = Number(u.searchParams.get('e')), sig = String(u.searchParams.get('s') || '');
  const want = Buffer.from(K.sign(billId, file, exp)), got = Buffer.from(sig);
  if (!/^[A-Za-z0-9_-]{1,120}$/.test(billId) || !(exp > Date.now()) || want.length !== got.length || !timingSafeEqual(want, got)) throw new HttpError(403, K.ended);
  const folder = await K.folder(billId);
  // Pictures (7 Dec 2026): &w=600 (the squares on the bill page) or 1600 (the viewer) come as Drive's resized WebP copy, kept
  // here 10 minutes like building photos; &dl=1 (Download) always sends the original file
  const w = WIDTHS.has(Number(u.searchParams.get('w'))) ? Number(u.searchParams.get('w')) : 0, small = w && !u.searchParams.has('dl') && !req.headers.range;
  const hit = small && kept.get(`${file}|${w}|webp`);
  if (hit && Date.now() - hit.at < KEEP_MS && folder && hit.parents.includes(folder)) return sendPhoto(res, hit);
  const metaOf = async tok => (await dg(`${DRIVE_API}/files/${file}?fields=id,name,mimeType,size,parents,thumbnailLink&supportsAllDrives=true`, tok)).json();
  // A payment proof is on the Accounting Drive, or on the company Drive when it was sent before the switch
  let tok = await driveToken(K.finance ? 'finance' : undefined), meta;
  try { meta = await metaOf(tok); }
  catch (e) { if (!K.finance) throw e; tok = await driveToken(); meta = await metaOf(tok); }
  if (!folder || !(meta.parents || []).includes(folder)) throw new HttpError(404, 'Not found.');
  if (small && /^image\//.test(meta.mimeType || '')) {
    const t = await resized(tok, file, meta.thumbnailLink, w, meta.parents, true);
    if (t) return sendPhoto(res, t);
  }
  const r = await dg(`${DRIVE_API}/files/${file}?alt=media&supportsAllDrives=true`, tok, { headers: { 'Accept-Encoding': 'identity', ...(req.headers.range ? { Range: req.headers.range } : {}) } });
  res.status(r.status);
  setFileHeaders(res, meta.mimeType, { name: meta.name || 'file', download: u.searchParams.has('dl') });
  res.setHeader('Cache-Control', 'private, max-age=300');
  res.setHeader('Accept-Ranges', 'bytes');
  for (const h of ['content-length', 'content-range']) if (r.headers.get(h)) res.setHeader(h, r.headers.get(h));
  for await (const chunk of r.body) res.write(chunk);
  res.end();
}

export default async function handler(req, res) {
  try {
    if (req.method !== 'GET') throw new HttpError(405, 'GET only.');
    const u = new URL(req.url, 'http://x');
    const kind = u.searchParams.get('k'), id = u.searchParams.get('id') || '', f = u.searchParams.get('f') || '';
    const w = WIDTHS.has(Number(u.searchParams.get('w'))) ? Number(u.searchParams.get('w')) : PHOTO_WIDTH;
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(f)) throw new HttpError(400, 'Bad request.');
    if (kind === 'checkin') return await guideFile(req, res, u, f);
    if (kind === 'bill' || kind === 'review' || kind === 'proof') return await billFile(req, res, u, id, f, kind);
    const user = await caller(req, u.searchParams.get('t') || '');
    const [owner] = await Promise.all([ownerOf(user), user.check]);   // the account check runs alongside the owner's reads
    const { rows } = await load(owner);
    let tok = await driveToken(), folder = '';
    if (kind === 'ticket') folder = (await ticketOf(rows, id)).driveFolderId || '';
    else if (kind === 'slip') {
      // the slip may be in the Accounting Drive or, from before the switch, the company Drive
      const { s } = await statementOf(rows, id);
      for (const x of await payslipFolders(s)) {
        if ((await fileMeta(x.tok, f).catch(() => null))?.parents?.includes(x.folder)) { tok = x.tok; folder = x.folder; break; }
      }
    }
    else if (kind !== 'property') throw new HttpError(400, 'Bad request.');
    // property: the browser never knows the Drive file ID (it sends f=photo); the server uses the one the PMS set
    const file = kind === 'property' ? (rows.find(r => r.propertyId === id && r.photo)?.photo || '') : f;
    if (kind === 'property' && !/^[A-Za-z0-9_-]{1,80}$/.test(file)) throw new HttpError(404, 'Not found.');
    // A building or repair photo already resized and kept here: sent straight away, without asking Drive anything
    // (a repair photo only when it sits in this repair's folder, the same check as below)
    const small = kind === 'property' || kind === 'ticket';
    const hit = small && !req.headers.range && kept.get(`${file}|${w}`);
    if (hit && Date.now() - hit.at < KEEP_MS && (kind === 'property' || (folder && hit.parents.includes(folder)))) return sendPhoto(res, hit);
    // one Drive request: the file's details and, for a building or repair file, its thumbnail link
    const meta = small
      ? await (await dg(`${DRIVE_API}/files/${file}?fields=id,name,mimeType,size,parents,thumbnailLink&supportsAllDrives=true`, tok)).json()
      : await fileMeta(tok, file);
    if (kind === 'property') { if (!/^image\//.test(meta.mimeType || '')) throw new HttpError(404, 'Not found.'); }
    else if (!folder || !(meta.parents || []).includes(folder)) throw new HttpError(404, 'Not found.');
    if (kind === 'ticket' && !/^(image|video)\//.test(meta.mimeType)) throw new HttpError(404, 'Not found.');
    // Building photos (Dec 2026, speed): Drive's own resized copy, 1600 px wide, instead of the original (often 4000 px and several MB).
    // That is sharp on the cards and the unit page, also on high-resolution screens; the original in Drive is never changed.
    // A small original, or a resized copy Drive cannot give, is sent as it is.
    // Repair files (Dec 2026, speed): photos come resized like building photos; a video asked for with &w= gets a still picture
    // of it for its square (the video itself still plays from the original, with Range requests)
    const image = /^image\//.test(meta.mimeType || ''), still = kind === 'ticket' && /^video\//.test(meta.mimeType || '') && u.searchParams.has('w');
    if (small && !req.headers.range && ((image && Number(meta.size) > PHOTO_SMALL) || still)) {
      const t = await resized(tok, file, meta.thumbnailLink, w, meta.parents);
      if (t) return sendPhoto(res, t);
      if (still) throw new HttpError(404, 'No picture for this video.');
    }
    const r = await dg(`${DRIVE_API}/files/${file}?alt=media&supportsAllDrives=true`, tok, { headers: { 'Accept-Encoding': 'identity', ...(req.headers.range ? { Range: req.headers.range } : {}) } });
    res.status(r.status);
    setFileHeaders(res, meta.mimeType, { name: meta.name || 'file' });
    res.setHeader('Cache-Control', kind === 'property' ? 'private, max-age=3600' : 'private, max-age=300');
    res.setHeader('Accept-Ranges', 'bytes');
    for (const h of ['content-length', 'content-range']) if (r.headers.get(h)) res.setHeader(h, r.headers.get(h));
    for await (const chunk of r.body) res.write(chunk);
    res.end();
  } catch (e) { if (!res.headersSent) fail(res, e); else res.end(); }
}
