<template>
  <div>
    <!-- 2 Dec 2026: Tenant portal Stage 1, My stay (api/tenant.js action 'stay') -->
    <div class="hero">
      <h1>{{ s && s.firstName ? `Welcome, ${s.firstName}` : 'Welcome' }}</h1>
      <p v-if="s">{{ [s.unit, s.property].filter(Boolean).join(' · ') }}</p>
      <p v-else>Your stay with Widebed.</p>
      <div class="hero-stats" v-if="s">
        <div class="hero-stat"><b>{{ s.nights }}</b><span>{{ s.nights === 1 ? 'Night' : 'Nights' }}</span></div>
        <div class="hero-stat"><b>{{ s.bookingNo }}</b><span>Booking no.</span></div>
      </div>
    </div>
    <Loader :loading="loading" :error="error" :count="3" :rows="3" @retry="load">
      <template v-if="s">
        <div class="card">
          <div class="card-h"><b>Your stay</b><span class="chip" :class="s.status === 'Confirmed' ? 'green' : 'amber'">{{ s.status }}</span></div>
          <div class="row"><span>Check-in</span><span>{{ dmy(s.arrival) }}</span></div>
          <div class="row"><span>Check-out</span><span>{{ dmy(s.departure) }}</span></div>
          <div class="row" v-if="s.endedEarly && s.endedEarly.originalDeparture"><span>Original check-out</span><span>{{ dmy(s.endedEarly.originalDeparture) }}</span></div>
          <div class="row"><span>Nights</span><span>{{ s.nights }}{{ s.longTerm ? ' (monthly stay)' : '' }}</span></div>
          <div class="row"><span>Unit</span><span>{{ s.unit }}</span></div>
          <div class="row" v-if="unitLine"><span>Unit type</span><span>{{ unitLine }}</span></div>
          <div class="row"><span>Property</span><span>{{ s.property }}</span></div>
          <div class="row" v-if="addr"><span>Address</span><span>{{ addr }}</span></div>
        </div>

        <div class="card">
          <div class="card-h"><b>Door passcode</b></div>
          <template v-if="s.door">
            <div class="row"><span>Main door</span><span>
              <b v-if="showCode" class="code">{{ s.door.passcode }}</b><span v-else class="code">••••••</span>
              <button type="button" class="link-btn" style="margin-left:8px" @click="showCode = !showCode">{{ showCode ? 'Hide' : 'Show' }}</button></span></div>
            <div class="row" v-if="s.door.expires"><span>Valid until</span><span>{{ dmy(s.door.expires) }}</span></div>
            <p class="hint">Keep this code to yourself. Please do not share it.</p>
          </template>
          <p v-else-if="s.doorLater" class="hint">Your door passcode shows here on your check-in day ({{ dmy(s.arrival) }}).</p>
          <p v-else-if="s.today > s.departure" class="hint">Your stay has ended, so the door passcode is no longer shown.</p>
          <p v-else class="hint">Your door passcode is not set yet. Widebed will send it to you before check-in.</p>
        </div>

        <div class="card" v-if="s.deposits.security > 0 || s.deposits.utility > 0">
          <div class="card-h"><b>Deposit</b></div>
          <div class="row" v-if="s.deposits.security > 0"><span>Security deposit</span><span>{{ rm(s.deposits.security) }}</span></div>
          <div class="row" v-if="s.deposits.utility > 0"><span>Utility deposit</span><span>{{ rm(s.deposits.utility) }}</span></div>
          <p class="hint">Refunded after check-out, less any charges, as set out in your booking terms.</p>
        </div>

        <p class="hint center">You can use this page until {{ dmy(s.access.until) }}. Only someone with your booking no. and password can see it, so please keep your password private.</p>
      </template>
    </Loader>
    <button class="btn ghost block press" @click="ask = true">Sign out</button>
    <Transition name="sheet"><ConfirmDialog v-if="ask" title="Sign out?" text="You will need your booking no. and password to sign in again." ok-label="Sign out" busy-label="Signing out…" :busy="false" @cancel="ask = false" @confirm="out" /></Transition>
  </div>
</template>

<script>
import Loader from '@/components/Loader.vue';
import ConfirmDialog from '@/components/ConfirmDialog.vue';
import { tcall, tenantSignOut } from '@/lib/tenant.js';
import { dmy, rm, cleanAddress } from '@/lib/format.js';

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
    }
  },
  mounted() { this.load(); },
  methods: {
    async load() {
      this.loading = true; this.error = '';
      try { this.s = (await tcall('stay')).stay; }
      catch (e) {
        // Session no longer works (password reset, access ended): back to sign-in, with the reason shown there
        if (e.signedOut) return this.$router.replace({ path: '/login', query: { tab: 'tenant', note: e.code || 'signin' } });
        this.error = e.message;
      } finally { this.loading = false; }
    },
    out() { tenantSignOut(); this.ask = false; this.$router.replace({ path: '/login', query: { tab: 'tenant' } }); }
  }
};
</script>

<style scoped>
.card-h { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; }
.code { font-variant-numeric: tabular-nums; letter-spacing: .08em; }
</style>
