<template>
  <!-- Tenant portal, My account: everything about the booking in one place (same data as My stay, api/tenant.js action 'stay'). -->
  <div class="stack lg">
    <div class="page-head acct-head">
      <span class="acct-letter" aria-hidden="true">{{ s && s.firstName ? s.firstName[0].toUpperCase() : '' }}<span v-if="!s || !s.firstName" v-html="icon('user', 26)"></span></span>
      <div><h1 class="hi">{{ s && s.firstName ? s.firstName : 'My account' }}</h1><p class="soft">{{ s ? `Booking ${s.bookingNo} · Tenant` : 'Tenant' }}</p></div>
    </div>
    <Loader :loading="loading" :error="error" :count="3" :rows="3" @retry="load(true)">
      <div v-if="s" class="acct-grid">
        <div class="stack">
          <section class="card pad sec">
            <h2 class="title">Your booking</h2>
            <div class="kv"><span>Booking no.</span><span>{{ s.bookingNo }}</span></div>
            <div class="kv" v-if="s.status"><span>Status</span><span><span class="tag" :class="/confirm|in house|checked in/i.test(s.status) ? 'green' : ''">{{ s.status }}</span></span></div>
            <div class="kv"><span>Check-in</span><span>{{ dayLong(s.arrival) }}</span></div>
            <div class="kv"><span>Check-out</span><span>{{ dayLong(s.departure) }}</span></div>
            <div class="kv"><span>Length</span><span>{{ s.nights }} {{ s.nights === 1 ? 'night' : 'nights' }}{{ s.longTerm ? ' · monthly stay' : '' }}</span></div>
            <div class="kv" v-if="s.endedEarly && s.endedEarly.originalDeparture"><span>Original check-out</span><span>{{ dmy(s.endedEarly.originalDeparture) }}</span></div>
          </section>
          <section class="card pad sec">
            <h2 class="title">Sign-in</h2>
            <div class="kv" v-if="s.access && s.access.until"><span>You can sign in until</span><span>{{ dmy(s.access.until) }}</span></div>
            <p class="soft small note">Only someone with your booking no. and password can see your stay, so please keep your password private. Forgot it? Ask Widebed for a new one.</p>
          </section>
        </div>
        <div class="stack">
          <section class="card pad sec">
            <h2 class="title">Your unit</h2>
            <div class="kv"><span>Unit</span><span>{{ s.unit }}</span></div>
            <div class="kv" v-if="unitLine"><span>Type</span><span>{{ unitLine }}</span></div>
            <div class="kv"><span>Building</span><span>{{ s.property }}</span></div>
            <div class="kv" v-if="addr"><span>Address</span><span>{{ addr }}</span></div>
          </section>
          <section class="card pad sec" v-if="s.deposits && (s.deposits.security > 0 || s.deposits.utility > 0)">
            <h2 class="title">Deposit</h2>
            <div class="kv" v-if="s.deposits.security > 0"><span>Security deposit</span><span class="num">{{ rm(s.deposits.security) }}</span></div>
            <div class="kv" v-if="s.deposits.utility > 0"><span>Utility deposit</span><span class="num">{{ rm(s.deposits.utility) }}</span></div>
            <div class="kv" v-if="s.deposits.security > 0 && s.deposits.utility > 0"><span style="color: var(--ink); font-weight: 700">Total held</span><span class="num">{{ rm(s.deposits.security + s.deposits.utility) }}</span></div>
            <p class="soft small note">Returned after check-out, less any charges, as set out in your booking terms.</p>
          </section>
          <section class="card" style="overflow: hidden">
            <router-link to="/t/help" class="item"><span class="bubble sm green" v-html="icon('help', 19)"></span><b>Help and questions</b><span class="go" v-html="icon('chev', 18)"></span></router-link>
          </section>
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
import { tenantSignOut } from '@/lib/tenant.js';
import { stay, getStay, clearStay } from '@/lib/stay.js';
import { icon } from '@/lib/icons.js';
import { dmy, rm, cleanAddress, dayShort } from '@/lib/format.js';
export default {
  components: { Loader, ConfirmDialog },
  data() { return { loading: !stay.s, error: '', ask: false }; },
  computed: {
    s() { return stay.s; },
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
    icon, dmy, rm,
    dayLong(d) { return d ? `${dayShort(d)} ${d.slice(0, 4)}` : ''; },
    async load(force = false) {
      this.loading = !stay.s; this.error = '';
      try { await getStay(force); }
      catch (e) {
        if (e.signedOut) return this.$router.replace({ path: '/t/login', query: { note: e.code || 'signin' } });
        this.error = e.message;
      } finally { this.loading = false; }
    },
    out() { tenantSignOut(); clearStay(); this.ask = false; this.$router.replace('/t/login'); }
  }
};
</script>
<style scoped>
.acct-head { display: flex; align-items: center; gap: 14px; }
.acct-letter { width: 60px; height: 60px; border-radius: 50%; background: #fff; color: var(--accent-ink); font-size: 24px; font-weight: 800; display: inline-flex; align-items: center; justify-content: center; flex: none; box-shadow: var(--shadow); }
.acct-grid { display: grid; gap: 16px; align-items: start; }
@media (min-width: 900px) { .acct-grid { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 20px; } }
.sec { padding-top: 8px; padding-bottom: 8px; }
.sec .title { padding: 10px 0 8px; }
.note { padding: 6px 0 12px; }
.item b { font-size: 15px; }
.item .go { margin-left: auto; color: #c9b8b0; display: flex; }
</style>
