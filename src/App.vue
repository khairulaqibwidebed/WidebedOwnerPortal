<template>
  <div v-if="!ready" class="boot" aria-busy="true"><div class="card sk-card"><div class="sk sk-title"></div><div class="sk sk-sub"></div><div class="sk-row"><div class="sk sk-l"></div><div class="sk sk-r"></div></div></div></div>
  <template v-else>
    <Transition name="bar"><div v-if="!online" class="bar offline">You're offline. Pages you already opened may be out of date.</div></Transition>
    <Transition name="bar"><div v-if="update" class="bar update">A new version is ready. <button class="link-btn" @click="reload">Reload</button></div></Transition>
    <div v-if="!configured" class="bar offline">This site is not connected to its Firebase project yet (VITE_FIREBASE_* settings are missing).</div>

    <!-- Welcome animation right after signing in (once per visit); kept apart from the v-if chain below -->
    <template v-if="welcome">
      <WelcomeSplash v-if="welcome === 'owner'" :name="me.profile?.name || ''" :line="me.profile?.name ? 'Welcome back,' : 'Welcome back'" photo="/img/header.jpg" @done="welcome = ''" />
      <WelcomeSplash v-else-if="welcome === 'tenant'" :name="tenantName" :line="tenantName ? 'Welcome home,' : 'Welcome home'" photo="/img/header.jpg" @done="welcome = ''" />
    </template>

    <!-- Owner pages: bottom tabs on phones, an icon rail on half-screen windows, a side menu on desktops -->
    <div v-if="inApp" class="shell owner">
      <aside class="sidenav">
        <router-link to="/home" class="brand"><img src="/logo.png" alt="Widebed" /><b>Widebed</b></router-link>
        <nav aria-label="Main">
          <router-link v-for="(t, i) in tabs" :key="t.to" :to="t.to" :class="{ on: i === idx }" :aria-current="i === idx ? 'page' : null"><span v-html="icon(t.icon)"></span><span>{{ t.label }}</span></router-link>
        </nav>
        <router-link to="/profile" class="me" title="My account"><span class="avatar">{{ initials(me.profile?.name) }}</span><div><b>{{ me.profile?.name || 'My account' }}</b><span>Owner</span></div></router-link>
      </aside>
      <div class="main">
        <div class="deco" aria-hidden="true"><img src="/img/header.jpg" alt="" /></div>
        <div class="blob a" aria-hidden="true"></div><div class="blob b" aria-hidden="true"></div>
        <!-- Phones: a header that stays on top (logo or Back, the page name, Updates, My account). Bigger screens: Updates and My account at the top right. -->
        <header class="topbar">
          <button v-if="deep" type="button" class="tb-back" aria-label="Back" @click="goBack"><span v-html="icon('chevl', 20)"></span></button>
          <router-link v-else to="/home"><img src="/logo.png" alt="Widebed home" class="logo" /></router-link>
          <div class="tb-title">{{ $route.meta.title }}</div>
          <div class="tb-right">
            <router-link to="/updates" class="icon-link" aria-label="Updates"><span v-html="icon('bell', 20)"></span><span v-if="updates.fresh" class="dot"></span></router-link>
            <router-link to="/profile" class="avatar" aria-label="My account">{{ initials(me.profile?.name) }}</router-link>
          </div>
        </header>
        <main class="page"><router-view v-slot="{ Component }"><Transition :name="'route-' + dir" mode="out-in"><component :is="Component" /></Transition></router-view></main>
      </div>
      <nav class="tabbar" aria-label="Main">
        <router-link v-for="(t, i) in tabs" :key="t.to" :to="t.to" :class="{ on: i === idx }" :aria-current="i === idx ? 'page' : null"><span class="ic" v-html="icon(t.icon, 23)"></span><span>{{ t.short || t.label }}</span></router-link>
      </nav>
    </div>

    <!-- Tenant pages (/t/...): bottom tabs on phones, a top bar on bigger screens -->
    <div v-else-if="inTenant" class="shell tenant">
      <div class="main">
        <div class="deco" aria-hidden="true"><img src="/img/header.jpg" alt="" /></div>
        <div class="blob a" aria-hidden="true"></div><div class="blob b" aria-hidden="true"></div>
        <header class="ttop">
          <img src="/logo.png" alt="" class="logo" /><b>Widebed</b>
          <nav aria-label="Main"><router-link v-for="t in tenantTabs" :key="t.to" :to="t.to" :class="{ on: $route.path === t.to }"><span v-html="icon(t.icon)"></span>{{ t.label }}</router-link></nav>
          <router-link to="/t/account" class="t-acct" :class="{ on: $route.path === '/t/account' }"><span class="avatar" v-html="tenantLetter || icon('user', 18)"></span>My account</router-link>
        </header>
        <!-- Phones: a header that stays on top; the round letter opens My account -->
        <header class="topbar"><img src="/logo.png" alt="Widebed" class="logo" /><div class="tb-title">{{ $route.meta.title }}</div>
          <div class="tb-right"><router-link to="/t/account" class="avatar" aria-label="My account" v-html="tenantLetter || icon('user', 19)"></router-link></div></header>
        <main class="page tenant-page"><router-view v-slot="{ Component }"><Transition name="route-fade" mode="out-in"><component :is="Component" /></Transition></router-view></main>
      </div>
      <nav class="tabbar" aria-label="Main">
        <router-link v-for="t in tenantTabs" :key="t.to" :to="t.to" :class="{ on: $route.path === t.to }"><span class="ic" v-html="icon(t.icon, 23)"></span><span>{{ t.label }}</span></router-link>
      </nav>
    </div>

    <!-- Sign-in, account set-up and the terms page -->
    <main v-else class="page narrow"><router-view v-slot="{ Component }"><Transition name="route-fade" mode="out-in"><component :is="Component" /></Transition></router-view></main>
  </template>
</template>

<script>
import { session } from '@/lib/session.js';
import { configured } from '@/firebase.js';
import { icon } from '@/lib/icons.js';
import { me, getOverview, initials } from '@/lib/overview.js';
import { updates } from '@/lib/updates.js';
import WelcomeSplash from '@/components/WelcomeSplash.vue';
import { watchBand } from '@/lib/band.js';
import { stay, getStay } from '@/lib/stay.js';

// The welcome animation plays once per visit (per browser tab), and never when the device asks for less motion
function firstVisit(key) {
  try {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || sessionStorage.getItem(key)) return false;
    sessionStorage.setItem(key, '1'); return true;
  } catch { return false; }
}

export default {
  components: { WelcomeSplash },
  data() {
    return { welcome: '', configured, online: navigator.onLine, update: null, dir: 'fade', me, updates,
      tenantTabs: [
        { to: '/t/stay', label: 'My stay', icon: 'home' },
        { to: '/t/cleaning', label: 'Cleaning', icon: 'broom' },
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
    ready() { return session.ready; },
    inApp() { return !!session.user && session.verified && !this.$route.meta.gate && !this.$route.meta.tenant && !this.$route.meta.public && !this.$route.meta.bare; },
    inTenant() { return !!this.$route.meta.tenant; },
    // Which main tab the page belongs to (a unit or a repair counts as its tab), -1 for pages like Updates or My account
    // A unit or a repair: the phone header shows Back instead of the logo
    tenantName() { return stay.s?.firstName || ''; },
    tenantLetter() { const n = stay.s?.firstName || ''; return n ? n[0].toUpperCase() : ''; },
    deep() { return this.$route.path.split('/').filter(Boolean).length > 1; },
    idx() { const p = this.$route.path; return this.tabs.findIndex(t => p === t.to || p.startsWith(t.to + '/')); }
  },
  watch: {
    // Going deeper (a unit, a repair) slides in from the right; coming back slides from the left; tab to tab just fades
    $route(to, from) { const d = r => r.path.split('/').filter(Boolean).length; this.dir = d(to) > d(from) ? 'push' : d(to) < d(from) ? 'pop' : 'fade'; },
    // Name for the avatar and side menu
    inApp: { immediate: true, handler(v) {
      if (v && !me.profile) getOverview().catch(() => {});
      if (v && firstVisit('wb-welcomed')) this.welcome = 'owner';
    } },
    inTenant: { immediate: true, handler(v) {
      if (v && !stay.s) getStay().catch(() => {});
      if (v && firstVisit('wb-welcomed-t')) this.welcome = 'tenant';
    } }
  },
  mounted() {
    window.addEventListener('online', () => (this.online = true));
    window.addEventListener('offline', () => (this.online = false));
    window.addEventListener('wb-update', e => (this.update = e.detail));
    this.unwatchBand = watchBand(document.getElementById('app') || document.body);
  },
  unmounted() { this.unwatchBand?.(); },
  methods: {
    icon, initials,
    // Back from a unit or a repair: the previous page if there is one, else the list it belongs to
    goBack() { if (window.history.state?.back) this.$router.back(); else this.$router.push('/' + this.$route.path.split('/')[1]); },
    reload() { this.update?.postMessage('skipWaiting'); }
  }
};
</script>
