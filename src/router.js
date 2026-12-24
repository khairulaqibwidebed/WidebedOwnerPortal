import { createRouter, createWebHistory } from 'vue-router';
import { nextTick, reactive } from 'vue';
import { session, whenReady, keepTerms, keptTerms } from '@/lib/session.js';
import { getOverview } from '@/lib/overview.js';
import { call } from '@/lib/api.js';
import { tenantSignedIn } from '@/lib/tenant.js';

const routes = [
  // Owners and tenants sign in on separate pages (Dec 2026 redesign)
  { path: '/login', component: () => import('@/pages/Login.vue'), meta: { public: true } },
  { path: '/register', component: () => import('@/pages/Register.vue'), meta: { public: true } },
  // The password email's link (api/register.js): open whether or not someone is signed in on this device
  { path: '/set-password', component: () => import('@/pages/SetPassword.vue'), meta: { public: true, open: true } },
  { path: '/verify', component: () => import('@/pages/Verify.vue'), meta: { verify: true } },
  { path: '/', redirect: '/home' },
  { path: '/home', component: () => import('@/pages/Home.vue'), meta: { title: 'Home' } },
  { path: '/updates', component: () => import('@/pages/Updates.vue'), meta: { title: 'Updates' } },
  { path: '/units', component: () => import('@/pages/Units.vue'), meta: { title: 'My units' } },
  { path: '/units/:id', component: () => import('@/pages/UnitDetail.vue'), meta: { title: 'Unit' } },
  { path: '/stays', component: () => import('@/pages/Stays.vue'), meta: { title: 'Bookings' } },
  { path: '/payments', component: () => import('@/pages/Payments.vue'), meta: { title: 'Payments' } },
  { path: '/maintenance', component: () => import('@/pages/Maintenance.vue'), meta: { title: 'Repairs' } },
  { path: '/maintenance/:id', component: () => import('@/pages/Repair.vue'), meta: { title: 'Repair' } },
  { path: '/terms', component: () => import('@/pages/Terms.vue'), meta: { title: 'Terms and Privacy', open: true } },
  { path: '/accept-terms', component: () => import('@/pages/AcceptTerms.vue'), meta: { gate: true } },
  { path: '/profile', component: () => import('@/pages/Profile.vue'), meta: { title: 'My account' } },
  { path: '/tutorials', component: () => import('@/pages/TutorialGuide.vue'), meta: { title: 'Tutorial guide' } },
  // Tenant portal (booking no. + password, lib/tenant.js). Kept apart from the owner pages under /t/...
  { path: '/t/login', component: () => import('@/pages/tenant/Login.vue'), meta: { tenantLogin: true } },
  { path: '/t', redirect: '/t/stay' },
  { path: '/t/stay', component: () => import('@/pages/tenant/Stay.vue'), meta: { tenant: true, title: 'My stay' } },
  { path: '/t/cleaning', component: () => import('@/pages/tenant/Cleaning.vue'), meta: { tenant: true, title: 'Cleaning' } },
  { path: '/t/checkin', component: () => import('@/pages/tenant/CheckIn.vue'), meta: { tenant: true, title: 'How to check in' } },
  { path: '/t/bills', component: () => import('@/pages/tenant/Bills.vue'), meta: { tenant: true, title: 'Bills' } },
  { path: '/t/bills/:id', component: () => import('@/pages/tenant/BillPage.vue'), meta: { tenant: true, title: 'Bill' } },
  // 15 Dec 2026: one rent month (charges, payments, receipts, invoice)
  { path: '/t/rent/:key', component: () => import('@/pages/tenant/RentPage.vue'), meta: { tenant: true, title: 'Rent' } },
  { path: '/t/issues', component: () => import('@/pages/tenant/Issues.vue'), meta: { tenant: true, title: 'Issues' } },
  { path: '/t/issues/:id', component: () => import('@/pages/tenant/IssueChatPage.vue'), meta: { tenant: true, title: 'Chat' } },
  { path: '/t/help', component: () => import('@/pages/tenant/Help.vue'), meta: { tenant: true, title: 'Help' } },
  { path: '/t/tutorials', component: () => import('@/pages/TutorialGuide.vue'), meta: { tenant: true, title: 'Tutorial guide' } },
  { path: '/t/account', component: () => import('@/pages/tenant/Account.vue'), meta: { tenant: true, title: 'My account' } },
  { path: '/:rest(.*)', redirect: '/' }
];
// Dec 2026: pages change with the browser's View Transitions (Chrome, Edge, Safari 18+): one 180 ms crossfade, and a unit's photo
// grows from its card into the unit page (view-transition-name in PropertyPhoto.vue). Other browsers, and devices set to reduce
// motion, use the quick Vue fade in App.vue (or none).
export const hasVT = typeof document !== 'undefined' && !!document.startViewTransition && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
if (hasVT) document.documentElement.classList.add('has-vt');
const depth = r => r.path.split('/').filter(Boolean).length;
// New page opens at the top; Back returns to where you were. Tab changes inside a page keep the scroll.
// Without View Transitions it waits for the old page to fade out first (80 ms).
const scrollBehavior = (to, from, saved) => {
  if (to.path === from.path) return false;
  const pos = saved ? { ...saved, behavior: 'instant' } : { top: 0, behavior: 'instant' };
  return hasVT ? pos : new Promise(r => setTimeout(() => r(pos), 80));
};
// The terms answer comes with the Home data (one request for the first screen); an older saved Home answer without it asks separately
const termsOf = async () => (await getOverview()).terms || (await call('terms')).terms;
const router = createRouter({ history: createWebHistory(), routes, scrollBehavior });

// Top line (Dec 2026): a page change still waiting after half a second (slow connection, a page's code still on its way)
// shows a thin coral line across the top (App.vue .navline); it finishes and fades once the new page is in. Not on first open,
// which has its own loading shapes.
export const navLine = reactive({ s: '' });
let lineTimer = 0;
router.beforeEach((to, from) => {
  clearTimeout(lineTimer);
  if (from.matched.length) lineTimer = setTimeout(() => { navLine.s = 'run'; }, 500);
});
function endLine() {
  clearTimeout(lineTimer);
  if (navLine.s !== 'run') return;
  navLine.s = 'end';
  setTimeout(() => { if (navLine.s === 'end') navLine.s = ''; }, 450);
}
router.afterEach(endLine);
router.onError(endLine);
router.beforeEach(async to => {
  await whenReady;
  // Old tenant links (/login?tab=tenant&b=DM-015&note=...) from emails and WhatsApp keep working
  if (to.path === '/login' && to.query.tab === 'tenant') return { path: '/t/login', query: { b: to.query.b, note: to.query.note } };
  if (to.meta.open) return true;
  // Tenant sign-in page: open to anyone (it works even when an owner is signed in on this phone); a signed-in tenant goes to My stay
  if (to.meta.tenantLogin) return tenantSignedIn() && !to.query.note ? '/t/stay' : true;
  // Tenant pages need a tenant session (no Firebase account); owner pages never accept one
  if (to.meta.tenant) return tenantSignedIn() ? true : '/t/login';
  const signedIn = !!session.user;
  if (!signedIn) return to.meta.public ? true : tenantSignedIn() ? '/t/stay' : '/login';
  if (!session.verified) return to.meta.verify ? true : '/verify';
  if (to.meta.public || to.meta.verify) return '/home';
  // First time in (or the terms changed): they must agree before anything else
  if (!session.terms) {
    const kept = keptTerms();
    if (kept) {
      // Agreed before in this browser: open the page now and confirm with the Home answer in the background (a newer version asks again)
      session.terms = kept;
      termsOf().then(t => { keepTerms(t); if (!t.accepted && session.user && !router.currentRoute.value.meta.gate) router.replace('/accept-terms'); }).catch(() => {});
    } else {
      try { keepTerms(await termsOf()); } catch { /* offline or server problem: do not lock them out; asked again next time */ }
    }
  }
  if (session.terms && !session.terms.accepted) return to.meta.gate ? true : '/accept-terms';
  if (to.meta.gate) return '/home';
  return true;
});
// View Transitions: the browser keeps a picture of the old page, the router swaps the page, and once Vue has put the new one
// in place (and scrolled) the two crossfade. If that takes longer than 400 ms the crossfade starts anyway.
// Dec 2026 fix: the new page is handed over after Vue's update and one task, never after requestAnimationFrame: the browser
// pauses frames while a transition waits, so a frame wait always ran into the old 600 ms timeout and every tap froze.
// A hidden tab skips the transition (the browser would not take the picture), and if the picture is not taken within
// 300 ms the page changes without it, so a page change can never get stuck.
let drawn = null;
if (hasVT) {
  router.beforeResolve((to, from) => {
    if (!from.matched.length || to.path === from.path || document.visibilityState !== 'visible') return;
    return new Promise(go => {
      const html = document.documentElement;
      html.dataset.nav = depth(to) > depth(from) ? 'push' : depth(to) < depth(from) ? 'pop' : 'fade';
      let started = false, vt;
      const late = setTimeout(() => { if (!started) { vt?.skipTransition(); go(); } }, 300);
      vt = document.startViewTransition(() => new Promise(done => { started = true; clearTimeout(late); drawn = done; go(); setTimeout(done, 400); }));
      vt.finished.catch(() => {}).finally(() => { if (html.dataset.nav) delete html.dataset.nav; });
      vt.ready.catch(() => {}); vt.updateCallbackDone?.catch(() => {});
    });
  });
  router.afterEach(() => { const d = drawn; drawn = null; if (d) nextTick(() => setTimeout(d, 0)); });
}
export default router;
