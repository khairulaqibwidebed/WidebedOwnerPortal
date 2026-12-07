<template>
  <!-- Tenant portal, My account (Dec 2026 redesign): a profile card on top, then booking and unit on the left and
       deposit, sign-in, help and sign out on the right (one column on phones). Same data as My stay, api/tenant.js action 'stay'. -->
  <div class="stack lg acct-page">
    <div class="page-head"><h1 class="hi">My account</h1><p class="soft">Your booking, unit and deposit.</p></div>
    <Loader :loading="loading" :error="error" :count="3" :rows="3" @retry="load(true)">
      <div v-if="s" class="stack">
        <section class="card pad prof">
          <span class="avatar big" v-html="s.firstName ? s.firstName[0].toUpperCase() : icon('user', 26)"></span>
          <div class="who">
            <div class="name"><b>{{ s.firstName || 'Tenant' }}</b><span v-if="s.status" class="tag" :class="ok ? 'green' : ''">{{ s.status }}</span></div>
            <span class="soft small">Tenant · booking {{ s.bookingNo }}</span>
            <span class="soft small">{{ [s.unit, s.property].filter(Boolean).join(', ') }}</span>
          </div>
          <div class="dates">
            <div><span>Check-in</span><b>{{ dmy(s.arrival) }}</b></div>
            <div><span>Check-out</span><b>{{ dmy(s.departure) }}</b></div>
          </div>
        </section>

        <div class="acct-grid">
          <div class="stack">
            <section class="card pad sec">
              <h2 class="title">Your booking</h2>
              <div class="kv"><span>Booking no.</span><span>{{ s.bookingNo }}</span></div>
              <div class="kv" v-if="s.status"><span>Status</span><span>{{ s.status }}</span></div>
              <div class="kv"><span>Check-in</span><span>{{ dayLong(s.arrival) }}</span></div>
              <div class="kv"><span>Check-out</span><span>{{ dayLong(s.departure) }}</span></div>
              <div class="kv"><span>Length</span><span>{{ s.nights }} {{ s.nights === 1 ? 'night' : 'nights' }}{{ s.longTerm ? ' · monthly stay' : '' }}</span></div>
              <div class="kv" v-if="s.endedEarly && s.endedEarly.originalDeparture"><span>Original check-out</span><span>{{ dmy(s.endedEarly.originalDeparture) }}</span></div>
            </section>
            <section class="card pad sec">
              <h2 class="title">Your unit</h2>
              <div class="kv"><span>Unit</span><span>{{ s.unit }}</span></div>
              <div class="kv" v-if="unitLine"><span>Type</span><span>{{ unitLine }}</span></div>
              <div class="kv"><span>Building</span><span>{{ s.property }}</span></div>
              <div class="kv" v-if="addr"><span>Address</span><span>{{ addr }}</span></div>
            </section>
          </div>
          <div class="stack">
            <section class="card pad sec" v-if="s.deposits && (s.deposits.security > 0 || s.deposits.utility > 0)">
              <h2 class="title">Deposit</h2>
              <div class="kv" v-if="s.deposits.security > 0"><span>Security deposit</span><span class="num">{{ rm(s.deposits.security) }}</span></div>
              <div class="kv" v-if="s.deposits.utility > 0"><span>Utility deposit</span><span class="num">{{ rm(s.deposits.utility) }}</span></div>
              <div class="total" v-if="s.deposits.security > 0 && s.deposits.utility > 0"><b>Total held</b><b class="num">{{ rm(s.deposits.security + s.deposits.utility) }}</b></div>
              <p class="soft small note">Returned after check-out, less any charges, as set out in your booking terms.</p>
            </section>
            <section class="card pad sec">
              <h2 class="title">Sign-in</h2>
              <div class="kv" v-if="s.access && s.access.until"><span>You can sign in until</span><span>{{ dmy(s.access.until) }}</span></div>
              <p class="soft small note">Only someone with your booking no. and password can see your stay, so please keep your password private. Forgot it? Ask Widebed for a new one.</p>
            </section>
            <section class="card" style="overflow: hidden">
              <router-link to="/t/help" class="item"><span class="bubble sm green" v-html="icon('help', 19)"></span><b>Help and questions</b><span class="go" v-html="icon('chev', 18)"></span></router-link>
            </section>
            <button class="btn line block out" @click="ask = true"><span v-html="icon('logout', 18)"></span>Sign out</button>
          </div>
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
    ok() { return /confirm|in house|checked in/i.test(this.s?.status || ''); },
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
.acct-page { max-width: 1100px; margin: 0 auto; width: 100%; }
.prof { display: flex; align-items: center; gap: 18px; flex-wrap: wrap; box-shadow: 0 10px 28px rgba(31,35,40,.12); }
.avatar.big { width: 68px; height: 68px; font-size: 28px; background: var(--accent); color: #fff; }
.who { display: grid; gap: 2px; flex: 1 1 200px; min-width: 0; }
.name { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.name b { font-size: 21px; letter-spacing: -0.01em; }
.dates { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; flex: 0 1 320px; }
.dates div { display: grid; padding: 10px 12px; border-radius: 14px; background: #fff8f5; box-shadow: inset 0 0 0 1px var(--tint-line); }
.dates span { font-size: 12px; color: var(--mute); }
.dates b { font-size: 15px; }
.acct-grid { display: grid; gap: 16px; align-items: start; }
@media (min-width: 900px) { .acct-grid { grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); gap: 20px; } }
@media (max-width: 640px) {
  .prof { flex-direction: column; text-align: center; gap: 8px; }
  .who { justify-items: center; flex: none; }
  .name { justify-content: center; }
  .dates { align-self: stretch; flex: none; margin-top: 6px; text-align: left; }
}
.sec { padding-top: 8px; padding-bottom: 8px; }
.sec .title { padding: 10px 0 8px; }
.total { display: flex; justify-content: space-between; align-items: center; margin: 4px 0 2px; padding: 12px 14px; border-radius: 14px; background: #fff8f5; box-shadow: inset 0 0 0 1px var(--tint-line); }
.total b:last-child { font-size: 16.5px; }
.note { padding: 6px 0 12px; }
.item b { font-size: 15px; }
.item .go { margin-left: auto; color: #c9b8b0; display: flex; }
.out { color: var(--bad, #a11a22); min-height: 50px; font-size: 15px; }
/* Loading shapes in the same places as the cards that come (profile on top, two columns below), so nothing jumps */
@media (min-width: 900px) { .sk-wait { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); gap: 16px 20px; } .sk-wait > :first-child { grid-column: 1 / -1; } .sk-wait > * { margin: 0; } }
</style>
