<template>
  <!-- First open: pages with the menu and photo get a loading screen in the same layout; sign-in pages keep the small card -->
  <div v-if="!ready && bootShell" class="shell" :class="{ 'bg-wait': !cardsIn }" aria-busy="true">
    <aside class="sidenav"></aside>
    <div class="main">
      <div class="deco" aria-hidden="true"><img src="/img/header.webp" alt="" :class="{ in: photoIn }" @load="photoDone" @error="photoDone" /></div>
      <div class="blob b" aria-hidden="true"></div>
      <header class="topbar"></header>
      <main class="page"><div class="stack lg"><div class="boot-head"><h1 class="hi"><i class="sk sk-t"></i></h1></div><div class="card sk-card"><div class="sk sk-title"></div><div class="sk sk-sub"></div><div class="sk-row"><div class="sk sk-l"></div><div class="sk sk-r"></div></div></div></div></main>
    </div>
    <nav class="tabbar"></nav>
  </div>
  <div v-else-if="!ready" class="boot" aria-busy="true"><div class="card sk-card"><div class="sk sk-title"></div><div class="sk sk-sub"></div><div class="sk-row"><div class="sk sk-l"></div><div class="sk sk-r"></div></div></div></div>
  <template v-else>
    <Transition name="bar"><div v-if="!online" class="bar offline">You're offline. Pages you already opened may be out of date.</div></Transition>
    <Transition name="bar"><div v-if="update" class="bar update">A new version is ready. <button class="link-btn" @click="reload">Reload</button></div></Transition>
    <div class="navline" :class="navLine.s" aria-hidden="true"></div>
    <div v-if="!configured" class="bar offline">This site is not connected to its Firebase project yet (VITE_FIREBASE_* settings are missing).</div>

    <!-- Welcome animation right after signing in (once per visit); kept apart from the v-if chain below -->
    <template v-if="welcome">
      <WelcomeSplash v-if="welcome === 'owner'" :name="me.profile?.name || ''" :line="me.profile?.name ? 'Welcome back,' : 'Welcome back'" photo="/img/header.webp" @done="welcome = ''" />
      <WelcomeSplash v-else-if="welcome === 'tenant'" :name="tenantName" :line="tenantName ? 'Welcome home,' : 'Welcome home'" photo="/img/header.webp" @done="welcome = ''" />
    </template>

    <!-- Owner and tenant pages share one layout: bottom tabs on phones, an icon rail on half-screen windows, a side menu on desktops -->
    <div v-if="inApp || inTenant" class="shell" :class="[inTenant ? 'tenant' : 'owner', { 'bg-wait': !cardsIn }]">
      <aside class="sidenav">
        <router-link :to="homePath" class="brand" aria-label="Widebed home"><img class="mark" src="/logo-mark.png" alt="" /><img class="word" src="/logo-wordmark.png" alt="Widebed · Happy home away from home" /></router-link>
        <nav aria-label="Main" :style="{ '--n': navTabs.length, '--i': Math.max(idx, 0) }">
          <span v-if="idx >= 0" class="side-ink" aria-hidden="true"></span>
          <router-link v-for="(t, i) in navTabs" :key="t.to" :to="t.to" :data-tour-nav="t.to" :class="{ on: i === idx }" :aria-current="i === idx ? 'page' : null"><span v-html="icon(t.icon)"></span><span>{{ t.label }}</span></router-link>
        </nav>
        <router-link :to="acctPath" data-tour="account" class="me" :class="{ on: $route.path === acctPath }" title="My account"><span class="avatar" v-html="letter"></span><div><b>{{ whoName }}</b><span>{{ inTenant ? 'Tenant' : 'Owner' }}</span></div><span class="go" v-html="icon('chev', 16)"></span></router-link>
      </aside>
      <div class="main">
        <div class="deco" aria-hidden="true"><img src="/img/header.webp" alt="" fetchpriority="high" decoding="async" :class="{ in: photoIn }" @load="photoDone" @error="photoDone" /></div>
        <div class="blob a" aria-hidden="true"></div><div class="blob b" aria-hidden="true"></div>
        <!-- Phones: a header that stays on top (logo or Back, the page name, Updates, My account). Bigger screens: those buttons at the top right. -->
        <header class="topbar">
          <button v-if="deep" type="button" class="tb-back" aria-label="Back" @click="goBack"><span v-html="icon('chevl', 20)"></span></button>
          <router-link v-else :to="homePath"><img src="/logo-mark.png" alt="Widebed home" class="logo" /></router-link>
          <div class="tb-title">{{ $route.meta.title }}</div>
          <div class="tb-right">
            <UpdatesBell v-if="!inTenant" />
            <router-link :to="acctPath" data-tour="account" class="avatar" aria-label="My account" v-html="letter"></router-link>
          </div>
        </header>
        <main class="page"><router-view v-slot="{ Component }"><component v-if="vt" :is="Component" /><Transition v-else :name="'route-' + dir" mode="out-in"><component :is="Component" /></Transition></router-view></main>
      </div>
      <nav class="tabbar" aria-label="Main" :style="{ '--n': navTabs.length, '--i': Math.max(idx, 0) }">
        <span v-if="idx >= 0" class="tab-ink" aria-hidden="true"></span>
        <router-link v-for="(t, i) in navTabs" :key="t.to" :to="t.to" :data-tour-nav="t.to" :class="{ on: i === idx }" :aria-current="i === idx ? 'page' : null"><span class="ic" v-html="icon(t.icon, 23)"></span><span>{{ t.short || t.label }}</span></router-link>
      </nav>
    </div>

    <!-- Sign-in, account set-up and the terms page -->
    <main v-else class="page narrow"><router-view v-slot="{ Component }"><component v-if="vt" :is="Component" /><Transition v-else name="route-fade" mode="out-in"><component :is="Component" /></Transition></router-view></main>
    <TourOverlay :side="tourSide" :who="tourWho" :home="homePath" :busy="!!welcome" />
  </template>
</template>

<script>
import { session, takeWelcome } from '@/lib/session.js';
import router, { hasVT, navLine } from '@/router.js';
import { configured } from '@/firebase.js';
import { icon } from '@/lib/icons.js';
import { me, getOverview, initials } from '@/lib/overview.js';
import { call, refreshCalls } from '@/lib/api.js';
import { startLive, stopLive } from '@/lib/live.js';
import WelcomeSplash from '@/components/WelcomeSplash.vue';
import UpdatesBell from '@/components/UpdatesBell.vue';
import TourOverlay from '@/components/tour/TourOverlay.vue';
import { tenant } from '@/lib/tenant.js';
import { watchBand } from '@/lib/band.js';
import { stay, getStay, refreshStay } from '@/lib/stay.js';

// After sign-in, load the code of the other pages while the phone is idle, so the first tap on a tab opens at once
function prefetch(tenant) {
  const run = () => router.getRoutes().forEach(r => {
    const c = r.components?.default;
    if (typeof c === 'function' && r.path.startsWith('/t/') === tenant && !r.meta.public && !r.meta.tenantLogin) c().catch?.(() => {});
  });
  (window.requestIdleCallback || (f => setTimeout(f, 1200)))(run);
}

export default {
  components: { WelcomeSplash, UpdatesBell, TourOverlay },
  data() {
    return { welcome: '', photoIn: false, cardsIn: false, vt: hasVT, configured, online: navigator.onLine, update: null, dir: 'fade', me, navLine,
      tenantTabs: [
        { to: '/t/stay', label: 'My stay', icon: 'home' },
        { to: '/t/cleaning', label: 'Cleaning', icon: 'broom' },
        { to: '/t/bills', label: 'Bills', icon: 'doc' },
        { to: '/t/issues', label: 'Issues', icon: 'wrench' },
        { to: '/t/help', label: 'Help', icon: 'help' }
      ],
      tabs: [
        { to: '/home', label: 'Home', icon: 'home' },
        { to: '/units', label: 'My units', short: 'Units', icon: 'building' },
        { to: '/stays', label: 'Bookings', icon: 'cal' },
        { to: '/payments', label: 'Payments', icon: 'pay' },
        { to: '/maintenance', label: 'Repairs', icon: 'wrench' }
      ] };
  },
  computed: {
    // The address is read directly: the router has not settled yet while the sign-in is being checked
    bootShell() { return !/^\/(login|register|set-password|verify|terms|accept-terms|t\/login)\b/.test(window.location.pathname); },
    ready() { return session.ready; },
    inApp() { return !!session.user && session.verified && !this.$route.meta.gate && !this.$route.meta.tenant && !this.$route.meta.public && !this.$route.meta.bare; },
    inTenant() { return !!this.$route.meta.tenant; },
    // Which main tab the page belongs to (a unit or a repair counts as its tab), -1 for pages like Updates or My account
    // A unit or a repair: the phone header shows Back instead of the logo
    tenantName() { return stay.s?.firstName || ''; },
    tenantLetter() { const n = stay.s?.firstName || ''; return n ? n[0].toUpperCase() : ''; },
    deep() { return !this.inTenant && this.$route.path.split('/').filter(Boolean).length > 1; },
    // The same layout for owners and tenants; only the menu, home page and account page differ
    navTabs() { return this.inTenant ? this.tenantTabs : this.tabs; },
    homePath() { return this.inTenant ? '/t/stay' : '/home'; },
    acctPath() { return this.inTenant ? '/t/account' : '/profile'; },
    whoName() { return this.inTenant ? (this.tenantName || 'My account') : (me.profile?.name || 'My account'); },
    letter() { return this.inTenant ? (this.tenantLetter || icon('user', 18)) : initials(me.profile?.name); },
    // Tutorial guide: whose progress (a booking no. or an owner account)
    tourSide() { return this.inTenant && tenant.s ? 'tenant' : this.inApp ? 'owner' : ''; },
    tourWho() { return this.tourSide === 'tenant' ? `t:${tenant.s.bookingNo}` : this.tourSide === 'owner' ? `o:${session.user.uid}` : ''; },
    // The tenant's Tutorial guide sits under Help
    idx() { const p = this.$route.path === '/t/tutorials' ? '/t/help' : this.$route.path; return this.navTabs.findIndex(t => p === t.to || p.startsWith(t.to + '/')); }
  },
  watch: {
    // Going deeper (a unit, a repair) slides in from the right; coming back slides from the left; tab to tab just fades
    $route(to, from) { const d = r => r.path.split('/').filter(Boolean).length; this.dir = d(to) > d(from) ? 'push' : d(to) < d(from) ? 'pop' : 'fade'; },
    // Name for the avatar and side menu
    inApp: { immediate: true, handler(v) {
      if (v && !me.profile) getOverview().catch(() => {});
      // Load the other lists in the background, so the next page opens straight away (lib/api.js keeps them; live data asks again every 10 seconds)
      if (v) setTimeout(() => ['stays', 'payments', 'tickets', 'bookingRequests'].forEach(a => call(a).catch(() => {})), 300);
      if (v) prefetch(false);
      // Live data: owner pages ask the server again every 10 s while on screen, and on coming back (lib/live.js)
      if (v) startLive(refreshCalls); else stopLive(refreshCalls);
      if (v && takeWelcome('owner')) this.welcome = 'owner';
    } },
    inTenant: { immediate: true, handler(v) {
      if (v && !stay.s) getStay().catch(() => {});
      if (v) prefetch(true);
      if (v) startLive(refreshStay); else stopLive(refreshStay);
      if (v && takeWelcome('tenant')) this.welcome = 'tenant';
    } }
  },
  mounted() {
    // A very slow background photo never holds the page back for more than 3 seconds
    this.photoLimit = setTimeout(() => this.photoDone(), 3000);
    window.addEventListener('online', () => (this.online = true));
    window.addEventListener('offline', () => (this.online = false));
    window.addEventListener('wb-update', e => (this.update = e.detail));
    this.unwatchBand = watchBand(document.getElementById('app') || document.body);
  },
  unmounted() { this.unwatchBand?.(); clearTimeout(this.photoLimit); clearTimeout(this.cardsTimer); },
  methods: {
    icon, initials,
    // Background first: the header photo fades in, then (350 ms later) the cards come in front of it. Once per page load.
    photoDone() {
      if (this.photoIn) return;
      this.photoIn = true; clearTimeout(this.photoLimit);
      this.cardsTimer = setTimeout(() => (this.cardsIn = true), 350);
    },
    // Back from a unit or a repair: the previous page if there is one, else the list it belongs to
    goBack() { if (window.history.state?.back) this.$router.back(); else this.$router.push('/' + this.$route.path.split('/')[1]); },
    reload() { window.dispatchEvent(new Event('wb-reload')); this.update?.postMessage('skipWaiting'); }
  }
};
</script>
