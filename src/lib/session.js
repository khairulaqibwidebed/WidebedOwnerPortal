import { reactive } from 'vue';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/firebase.js';

// user: the Firebase user (null when signed out); ready: false until Firebase has said who is signed in
export const session = reactive({ ready: false, user: null, verified: false, terms: null });
export const whenReady = new Promise(resolve => {
  onAuthStateChanged(auth, u => { if (session.user?.uid !== u?.uid) session.terms = null; session.user = u; session.verified = !!u?.emailVerified; session.ready = true; resolve(); });
});

// Dec 2026 (speed): terms the owner agreed to are remembered in this browser (per account), so the first page does not wait
// for the server to ask again. The server still checks them, and the router asks again quietly in the background.
const termsKey = () => 'wb-terms:' + (session.user?.uid || '');
export function keepTerms(t) {
  session.terms = t || null;
  try { if (t?.accepted) localStorage.setItem(termsKey(), JSON.stringify(t)); else localStorage.removeItem(termsKey()); } catch { /* storage blocked: asked each visit */ }
}
export function keptTerms() { try { const t = JSON.parse(localStorage.getItem(termsKey()) || 'null'); return t?.accepted ? t : null; } catch { return null; } }

// The welcome animation plays right after a real sign-in only (not on every new tab), and never when the device asks for less motion
export function markSignedIn(kind) { try { sessionStorage.setItem('wb-welcome', kind); } catch { /* no welcome */ } }
export function takeWelcome(kind) {
  try {
    if (sessionStorage.getItem('wb-welcome') !== kind) return false;
    sessionStorage.removeItem('wb-welcome');
    return !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  } catch { return false; }
}
