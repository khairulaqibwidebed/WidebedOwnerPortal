<template>
  <div class="stack lg">
    <!-- Tenant portal, My stay (api/tenant.js action 'stay'). The door passcode stays hidden until "Tap to show my code". -->
    <div class="page-head"><p class="soft">Welcome home,</p><h1 class="hi">{{ s && s.firstName ? s.firstName : 'Welcome' }}</h1></div>
    <Loader :loading="loading" :error="error" :count="3" :rows="3" @retry="load">
      <div v-if="s" class="stay-grid">
        <div class="stack">
          <section class="hero">
            <div style="display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap">
              <span style="font-weight: 600">{{ [s.unit, s.property].filter(Boolean).join(' · ') }}</span>
              <span class="tag" style="background: #ffffff2e; color: #fff">{{ s.status }}</span>
            </div>
            <div class="hero-dates">
              <div><small>Check-in</small><b>{{ dayShort(s.arrival) }}</b><span>{{ s.arrival.slice(0, 4) }}</span></div>
              <span class="nights">{{ s.nights }} {{ s.nights === 1 ? 'night' : 'nights' }}</span>
              <div style="text-align: right"><small>Check-out</small><b>{{ dayShort(s.departure) }}</b><span>{{ s.departure.slice(0, 4) }}</span></div>
            </div>
            <div v-if="night > 0" style="margin-top: 14px">
              <div style="height: 6px; border-radius: 6px; background: #ffffff33"><div :style="{ width: progress + '%', height: '100%', borderRadius: '6px', background: '#fff' }"></div></div>
              <p style="font-size: 13px; margin-top: 6px">Night {{ night }} of {{ s.nights }}{{ s.longTerm ? ' · monthly stay' : '' }} · booking {{ s.bookingNo }}</p>
            </div>
            <p v-else style="font-size: 13px; margin-top: 12px">Booking {{ s.bookingNo }}{{ s.longTerm ? ' · monthly stay' : '' }}</p>
          </section>

          <section class="card pad" style="display: grid; gap: 14px; justify-items: center; text-align: center">
            <span class="bubble lg" v-html="icon('key', 26)"></span>
            <div><b style="font-size: 18px">Door passcode</b><p class="soft small" v-if="s.door">Main door{{ s.door.expires ? ` · works until ${dmy(s.door.expires)}` : '' }}</p></div>
            <template v-if="s.door">
              <div class="code" :class="{ shown: showCode }" :aria-label="showCode ? 'Passcode ' + s.door.passcode.split('').join(' ') : 'Passcode hidden'">{{ showCode ? s.door.passcode : '••••••' }}</div>
              <button type="button" class="btn block" :class="{ line: showCode }" @click="showCode = !showCode"><span v-html="icon('eye', 20)"></span>{{ showCode ? 'Hide my code' : 'Tap to show my code' }}</button>
              <p class="soft small">It hides again when you leave this page. Please keep it to yourself.</p>
            </template>
            <p v-else-if="s.doorLater" class="soft">Your door passcode shows here on your check-in day ({{ dmy(s.arrival) }}).</p>
            <p v-else-if="s.today > s.departure" class="soft">Your stay has ended, so the door passcode is no longer shown.</p>
            <p v-else class="soft">Your door passcode is not set yet. Widebed will send it to you before check-in.</p>
          </section>
        </div>

        <div class="stack">
          <div class="tiles">
            <router-link to="/t/cleaning" class="card tile"><span class="bubble" v-html="icon('broom')"></span><b>Book a cleaning</b></router-link>
            <router-link to="/t/help" class="card tile"><span class="bubble green" v-html="icon('help')"></span><b>Help and questions</b></router-link>
          </div>
          <section class="card pad" style="padding-top: 8px; padding-bottom: 8px">
            <h2 class="title" style="padding: 10px 0 8px">Your unit</h2>
            <div class="kv"><span>Unit</span><span>{{ s.unit }}</span></div>
            <div class="kv" v-if="unitLine"><span>Type</span><span>{{ unitLine }}</span></div>
            <div class="kv"><span>Building</span><span>{{ s.property }}</span></div>
            <div class="kv" v-if="addr"><span>Address</span><span>{{ addr }}</span></div>
            <div class="kv" v-if="s.endedEarly && s.endedEarly.originalDeparture"><span>Original check-out</span><span>{{ dmy(s.endedEarly.originalDeparture) }}</span></div>
          </section>
          <section class="card pad" style="padding-top: 8px; padding-bottom: 8px" v-if="s.deposits.security > 0 || s.deposits.utility > 0">
            <h2 class="title" style="padding: 10px 0 8px">Deposit</h2>
            <div class="kv" v-if="s.deposits.security > 0"><span>Security deposit</span><span class="num">{{ rm(s.deposits.security) }}</span></div>
            <div class="kv" v-if="s.deposits.utility > 0"><span>Utility deposit</span><span class="num">{{ rm(s.deposits.utility) }}</span></div>
            <div class="kv" v-if="s.deposits.security > 0 && s.deposits.utility > 0"><span style="color: var(--ink); font-weight: 700">Total held</span><span class="num">{{ rm(s.deposits.security + s.deposits.utility) }}</span></div>
            <p class="soft small" style="padding: 6px 0 12px">Returned after check-out, less any charges, as set out in your booking terms.</p>
          </section>
          <p class="soft small center">You can use this page until {{ dmy(s.access.until) }}. Only someone with your booking no. and password can see it, so please keep your password private.</p>
          <button class="btn line block" @click="ask = true"><span v-html="icon('logout', 20)"></span>Sign out</button>
        </div>
      </div>
    </Loader>
    <Teleport to="body"><Transition name="sheet"><ConfirmDialog v-if="ask" title="Sign out?" text="You will need your booking no. and password to come back in." ok-label="Yes, sign out" cancel-label="Stay signed in" busy-label="Signing out…" :busy="false" @cancel="ask = false" @confirm="out" /></Transition></Teleport>
  </div>
</template>

<script>
import Loader from '@/components/Loader.vue';
import ConfirmDialog from '@/components/ConfirmDialog.vue';
import { tcall, tenantSignOut } from '@/lib/tenant.js';
import { icon } from '@/lib/icons.js';
import { dmy, rm, cleanAddress, dayShort } from '@/lib/format.js';

export default {
  components: { Loader, ConfirmDialog },
  data() { return { loading: true, error: '', s: null, showCode: false, ask: false, dmy, rm }; },
  computed: {
    addr() { const a = this.s?.address || {}; return cleanAddress([a.address, a.city, a.state]); },
    unitLine() {
      const u = this.s?.unitInfo || {}, out = [];
      if (u.type) out.push(u.type);
      if (u.bedrooms != null) out.push(`${u.bedrooms} ${+u.bedrooms === 1 ? 'bedroom' : 'bedrooms'}`);
      if (u.bathrooms != null) out.push(`${u.bathrooms} ${+u.bathrooms === 1 ? 'bathroom' : 'bathrooms'}`);
      return out.join(' · ');
    },
    // Which night of the stay it is today (0 before check-in or after check-out)
    night() { const s = this.s; if (!s?.today || s.today < s.arrival || s.today >= s.departure) return 0; return Math.round((Date.parse(s.today) - Date.parse(s.arrival)) / 864e5) + 1; },
    progress() { return this.s?.nights ? Math.max(3, Math.min(100, Math.round(this.night / this.s.nights * 100))) : 0; }
  },
  mounted() { this.load(); },
  methods: {
    icon, dayShort,
    async load() {
      this.loading = true; this.error = '';
      try { this.s = (await tcall('stay')).stay; }
      catch (e) {
        // Session no longer works (password reset, access ended): back to sign-in, with the reason shown there
        if (e.signedOut) return this.$router.replace({ path: '/t/login', query: { note: e.code || 'signin' } });
        this.error = e.message;
      } finally { this.loading = false; }
    },
    out() { tenantSignOut(); this.ask = false; this.$router.replace('/t/login'); }
  }
};
</script>

<style scoped>
.stay-grid { display: grid; gap: 16px; align-items: start; }
@media (min-width: 900px) { .stay-grid { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 20px; } }
.hero-dates { display: grid; grid-template-columns: 1fr auto 1fr; gap: 10px; align-items: center; margin-top: 16px; }
.hero-dates small { display: block; font-size: 12.5px; opacity: .85; } .hero-dates b { display: block; font-size: 18px; font-weight: 800; } .hero-dates span { font-size: 12.5px; opacity: .85; }
.nights { background: #ffffff26; border-radius: 999px; padding: 5px 12px; font-size: 13px; font-weight: 700; }
.code { font-size: 32px; font-weight: 800; letter-spacing: .4em; padding-left: .4em; color: #c9bdb6; font-variant-numeric: tabular-nums; }
.code.shown { color: var(--ink); }
</style>
