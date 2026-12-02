import { createRouter, createWebHistory } from 'vue-router';
import { session, whenReady } from '@/lib/session.js';
import { call } from '@/lib/api.js';
import { tenantSignedIn } from '@/lib/tenant.js';

const routes = [
  { path: '/login', component: () => import('@/pages/Login.vue'), meta: { public: true } },
  { path: '/register', component: () => import('@/pages/Register.vue'), meta: { public: true } },
  { path: '/verify', component: () => import('@/pages/Verify.vue'), meta: { verify: true } },
  { path: '/', redirect: '/units' },
  { path: '/units', component: () => import('@/pages/Units.vue'), meta: { title: 'Property and Units' } },
  { path: '/units/:id', component: () => import('@/pages/UnitDetail.vue'), meta: { title: 'Unit' } },
  { path: '/stays', component: () => import('@/pages/Stays.vue'), meta: { title: 'Check-ins and check-outs' } },
  { path: '/payments', component: () => import('@/pages/Payments.vue'), meta: { title: 'Payments' } },
  { path: '/maintenance', component: () => import('@/pages/Maintenance.vue'), meta: { title: 'Maintenance' } },
  { path: '/maintenance/:id', component: () => import('@/pages/Repair.vue'), meta: { title: 'Repair' } },
  { path: '/terms', component: () => import('@/pages/Terms.vue'), meta: { title: 'Terms and Privacy', open: true } },
  { path: '/accept-terms', component: () => import('@/pages/AcceptTerms.vue'), meta: { gate: true } },
  { path: '/profile', component: () => import('@/pages/Profile.vue'), meta: { title: 'Profile' } },
  // 2 Dec 2026: Tenant portal (booking no. + password, lib/tenant.js). Kept apart from the owner pages under /t/...
  { path: '/t', redirect: '/t/stay' },
  { path: '/t/stay', component: () => import('@/pages/tenant/Stay.vue'), meta: { tenant: true, title: 'My stay' } },
  { path: '/t/cleaning', component: () => import('@/pages/tenant/Cleaning.vue'), meta: { tenant: true, title: 'Cleaning' } },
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
  if (to.meta.open) return true;
  // Tenant pages need a tenant session (no Firebase account); owner pages never accept one
  if (to.meta.tenant) return tenantSignedIn() ? true : { path: '/login', query: { tab: 'tenant' } };
  if (to.path === '/login' && to.query.tab === 'tenant') return true;   // the Tenant tab opens even when an owner is signed in on this phone
  const signedIn = !!session.user;
  if (!signedIn) return to.meta.public ? true : tenantSignedIn() ? '/t/stay' : '/login';
  if (!session.verified) return to.meta.verify ? true : '/verify';
  if (to.meta.public || to.meta.verify) return '/units';
  // First time in (or the terms changed): they must agree before anything else
  if (!session.terms) { try { session.terms = (await call('terms')).terms; } catch { /* offline or server problem: do not lock them out; asked again next time */ } }
  if (session.terms && !session.terms.accepted) return to.meta.gate ? true : '/accept-terms';
  if (to.meta.gate) return '/units';
  return true;
});
export default router;
