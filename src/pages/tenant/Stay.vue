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
            <router-link to="/t/cleaning" class="card tile"><span class="bubble" v-html="icon('broom')"></span><b>Book a cleaning</b><span class="soft small">Pick a day and time</span></router-link>
            <router-link to="/t/account" class="card tile"><span class="bubble green" v-html="icon('user')"></span><b>My account</b><span class="soft small">Booking, unit and deposit</span></router-link>
          </div>
        </div>
      </div>
    </Loader>
  </div>
</template>

<script>
import Loader from '@/components/Loader.vue';
import { stay, getStay } from '@/lib/stay.js';
import { icon } from '@/lib/icons.js';
import { dmy, rm, dayShort } from '@/lib/format.js';

export default {
  components: { Loader },
  data() { return { loading: !stay.s || !!stay.s._restored, error: '', showCode: false, dmy, rm }; },
  computed: {
    s() { return stay.s; },
    // Which night of the stay it is today (0 before check-in or after check-out)
    night() { const s = this.s; if (!s?.today || s.today < s.arrival || s.today >= s.departure) return 0; return Math.round((Date.parse(s.today) - Date.parse(s.arrival)) / 864e5) + 1; },
    progress() { return this.s?.nights ? Math.max(3, Math.min(100, Math.round(this.night / this.s.nights * 100))) : 0; }
  },
  mounted() { this.load(); },
  methods: {
    icon, dayShort,
    async load() {
      this.loading = !stay.s || !!stay.s._restored; this.error = '';
      try { await getStay(true); }
      catch (e) {
        // Session no longer works (password reset, access ended): back to sign-in, with the reason shown there
        if (e.signedOut) return this.$router.replace({ path: '/t/login', query: { note: e.code || 'signin' } });
        this.error = e.message;
      } finally { this.loading = false; }
    },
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
