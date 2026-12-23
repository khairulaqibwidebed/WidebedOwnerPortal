// POST /api/register   { email, forgot? }
// Sign-up and "Forgot password" for owners: emails a link to choose the password, only to an email that belongs to an owner
// (or co-owner) in the PMS. Nobody picks a password here (23 Dec 2026): before this, anyone could make an account for an
// owner's email with their own password and get in once the owner clicked the verification email.
// The account is made with the portal's admin key, so client sign-up can be, and must be, turned off in the portal's
// Firebase console (SETUP.md). It starts with a random password nobody sees; using the link also verifies the email.
// The link goes to the portal's own page (/set-password) and the email is our own (api/_mail.js).
// forgot: true answers the same for any email, so it does not say who is an owner.
// Vercel variable (optional): PORTAL_SITE_URL, the address put in the link (default: the address the request came to).
import { createHash, randomBytes } from 'node:crypto';
import { HttpError, lower, matchEmail, portal, googleToken, getDoc, setDoc, send, fail } from './_lib.js';
import { passwordMail, sendPortalMail } from './_mail.js';

const TOOLKIT = 'https://identitytoolkit.googleapis.com/v1';
const MAX_MAILS = 5, WINDOW_MS = 60 * 60e3;   // per email address

async function admin(path, body) {
  const key = portal(), tok = await googleToken(key, 'https://www.googleapis.com/auth/identitytoolkit');
  const r = await fetch(`${TOOLKIT}/projects/${key.project_id}/${path}`, { method: 'POST',
    headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, j, code: j.error?.message || '' };
}

async function createAccount(email) {
  const r = await admin('accounts', { email, password: `${randomBytes(32).toString('base64url')}aA1!` });
  if (r.ok || /^(DUPLICATE_EMAIL|EMAIL_EXISTS)/.test(r.code)) return;
  console.error('[register] create', r.status, r.code);
  throw new HttpError(502, 'Could not create the account. Please try again.');
}

// Firebase's one-time code, without Firebase sending anything
async function resetCode(email) {
  const r = await admin('accounts:sendOobCode', { requestType: 'PASSWORD_RESET', email, returnOobLink: true });
  const code = r.ok && r.j.oobLink ? new URL(r.j.oobLink).searchParams.get('oobCode') : '';
  if (code) return code;
  if (/TOO_MANY_ATTEMPTS|EXCEED_LIMIT/.test(r.code)) throw new HttpError(429, 'Too many emails sent. Please wait a while and try again.');
  console.error('[register] code', r.status, r.code);
  throw new HttpError(502, 'Could not send the email. Please try again.');
}

async function countMail(email) {
  const path = `loginGuard/m_${createHash('sha256').update(email).digest('hex').slice(0, 40)}`, now = Date.now();
  const d = (await getDoc(portal(), path)) || {};
  const fresh = !d.firstAt || now - d.firstAt > WINDOW_MS, count = (fresh ? 0 : d.count || 0) + 1;
  if (count > MAX_MAILS) throw new HttpError(429, 'Too many emails sent. Please wait an hour and try again.');
  await setDoc(portal(), path, { count, firstAt: fresh ? now : d.firstAt });
}

// Never x-forwarded-host: the link carries the code, so it must only ever point at this site
function siteOf(req) {
  if (process.env.PORTAL_SITE_URL) return process.env.PORTAL_SITE_URL.replace(/\/$/, '');
  const host = String(req.headers.host || '');
  if (!host) throw new HttpError(500, 'PORTAL_SITE_URL is not set on the server.');
  const local = /^(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+)(:|$)/.test(host);
  return `${local ? 'http' : 'https'}://${host}`;
}

export default async function handler(req, res) {
  try {
    if (req.method !== 'POST') throw new HttpError(405, 'POST only.');
    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const email = lower(b.email);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 200) throw new HttpError(400, 'Type a valid email address.');
    const owner = await matchEmail(email);
    if (!owner) {
      if (b.forgot) return send(res, 200, { ok: true });
      throw new HttpError(403, 'This email is not registered as an owner with Widebed. Please contact us, or use the email address Widebed has for you.');
    }
    await countMail(email);
    await createAccount(email);
    const link = `${siteOf(req)}/set-password?oobCode=${encodeURIComponent(await resetCode(email))}`;
    await sendPortalMail(email, passwordMail(owner.name, link));
    send(res, 200, { ok: true });
  } catch (e) { fail(res, e); }
}
