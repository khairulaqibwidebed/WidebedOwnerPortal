import { createRouter, createWebHistory } from 'vue-router';
import { session, whenReady } from '@/lib/session.js';
import { call } from '@/lib/api.js';
import { tenantSignedIn } from '@/lib/tenant.js';

const routes = [
  // Owners and tenants sign in on separate pages (Dec 2026 redesign)
  { path: '/login', component: () => import('@/pages/Login.vue'), meta: { public: true } },
  { path: '/register', component: () => import('@/pages/Register.vue'), meta: { public: true } },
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
  // Tenant portal (booking no. + password, lib/tenant.js). Kept apart from the owner pages under /t/...
  { path: '/t/login', component: () => import('@/pages/tenant/Login.vue'), meta: { tenantLogin: true } },
  { path: '/t', redirect: '/t/stay' },
  { path: '/t/stay', component: () => import('@/pages/tenant/Stay.vue'), meta: { tenant: true, title: 'My stay' } },
  { path: '/t/cleaning', component: () => import('@/pages/tenant/Cleaning.vue'), meta: { tenant: true, title: 'Cleaning' } },
  { path: '/t/help', component: () => import('@/pages/tenant/Help.vue'), meta: { tenant: true, title: 'Help' } },
  { path: '/t/account', component: () => import('@/pages/tenant/Account.vue'), meta: { tenant: true, title: 'My account' } },
  { path: '/:rest(.*)', redirect: '/' }
];
// New page opens at the top (after the old page has faded out); Back returns to where you were. Tab changes inside a page keep the scroll.
const scrollBehavior = (to, from, saved) => {
  if (to.path === from.path) return false;
  return new Promise(r => setTimeout(() => r(saved ? { ...saved, behavior: 'instant' } : { top: 0, behavior: 'instant' }), 110));
};
const router = createRouter({ history: createWebHistory(), routes, scrollBehavior });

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
  if (!session.terms) { try { session.terms = (await call('terms')).terms; } catch { /* offline or server problem: do not lock them out; asked again next time */ } }
  if (session.terms && !session.terms.accepted) return to.meta.gate ? true : '/accept-terms';
  if (to.meta.gate) return '/home';
  return true;
});
export default router;
