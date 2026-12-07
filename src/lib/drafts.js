// Drafts (Dec 2026): what a person was filling in is saved in this browser tab when the page unloads (a reload or an update) and
// put back once. Never saved: passwords, chosen files, the terms tick box. A draft is for the same account only, is used once,
// expires after 30 minutes and is removed on sign-out. Nothing is ever sent by restoring it.
import { auth } from '@/firebase.js';

const KEY = 'wb-draft', LIFE = 30 * 60 * 1000;
const VERSION = 1;   // raise this when a saved form changes shape, so older drafts are ignored
const forms = new Map();   // name -> { save, sending }

// A page or form offers what to keep: save() returns plain data (or null for nothing); sending() is true while it must not be reloaded
export function keepDraft(name, save, sending = () => false) {
  const entry = { save, sending };
  forms.set(name, entry);
  return () => { if (forms.get(name) === entry) forms.delete(name); };
}
// Whose draft: the tenant on /t pages, else the signed-in owner. '' when signed out.
function who() {
  try {
    if (/^\/t(\/|$)/.test(location.pathname)) { const t = JSON.parse(localStorage.getItem('wb-tenant') || 'null'); return t?.bookingNo ? 't:' + t.bookingNo : ''; }
    return auth.currentUser ? 'o:' + auth.currentUser.uid : '';
  } catch { return ''; }
}
function read() {
  try {
    const d = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    return d && d.v === VERSION && d.who === who() && Date.now() - d.at < LIFE ? d : null;
  } catch { return null; }
}
const write = d => { try { if (d && Object.keys(d.items).length) sessionStorage.setItem(KEY, JSON.stringify(d)); else sessionStorage.removeItem(KEY); } catch { /* storage blocked: no drafts */ } };
export function clearDrafts() { write(null); }
// Look at a saved item without using it up
export const peekDraft = name => read()?.items[name] ?? null;
// The saved item, once
export function takeDraft(name) {
  const d = read(), v = d?.items[name];
  if (v == null) return null;
  delete d.items[name]; write(d);
  return v;
}
function saveAll() {
  const me = who();
  if (!me) return;
  const items = { ...(read()?.items || {}) };   // anything not put back yet (still loading) is kept
  for (const [name, f] of forms) { try { const v = f.save(); if (v != null) items[name] = v; } catch { /* that form is skipped */ } }
  if (window.scrollY > 0) items.scroll = { path: location.pathname + location.search, y: Math.round(window.scrollY) };
  write({ v: VERSION, who: me, at: Date.now(), items });
}
// Something is being sent or uploaded right now
export const isSending = () => !!document.querySelector('.is-busy') || [...forms.values()].some(f => f.sending());
// Something is on screen that a draft cannot bring back: a typed password or email, or a screen waiting for a file
export const isUnsavable = () => !!document.querySelector('input[type=file]') ||
  [...document.querySelectorAll('input[type=email], input[autocomplete*=password]')].some(i => i.value);

// Puts the scroll position back once the page is tall enough again; gives up after 8 s or as soon as the person scrolls
export function restoreScroll() {
  const s = peekDraft('scroll');
  if (!s) return;
  if (s.path !== location.pathname + location.search) { takeDraft('scroll'); return; }
  let touched = false;
  const stop = () => { touched = true; };
  ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach(e => window.addEventListener(e, stop, { once: true, passive: true }));
  const until = Date.now() + 8000;
  const step = () => {
    const tall = document.documentElement.scrollHeight - window.innerHeight >= s.y;
    if (!touched && !tall && Date.now() < until) return setTimeout(step, 150);
    takeDraft('scroll');
    if (!touched) window.scrollTo({ top: s.y, behavior: 'instant' });
  };
  setTimeout(step, 150);
}
if (typeof window !== 'undefined') window.addEventListener('pagehide', saveAll);
