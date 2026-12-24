<template>
  <!-- During the check-in tutorial the stay is made up, and its tiles do not open -->
  <div class="stack lg" @click.capture="holdLinks">
    <!-- Tenant portal, My stay (api/tenant.js action 'stay'). The door passcode stays hidden until "Show my code". -->
    <div class="page-head"><p class="soft">Welcome home,</p><h1 class="hi">{{ s && s.firstName ? s.firstName : 'Welcome' }}</h1></div>
    <Loader :loading="loading && !demo" :error="demo ? '' : error" :count="3" :rows="3" @retry="load">
      <!-- Dec 2026 redesign: booking card and door passcode side by side on desktops, the two tiles below -->
      <div v-if="s" class="stay-grid">
          <section class="hero">
            <StaySwitcher v-if="s.linked && s.linked.bookings.length > 1" hero />
            <div v-if="!s.linked || s.linked.bookings.length < 2 || s.status !== 'Confirmed'" style="display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap">
              <span style="font-weight: 600">{{ [s.unit, s.property].filter(Boolean).join(' · ') }}</span>
              <span class="tag" style="background: #ffffff2e; color: #fff">{{ s.status }}</span>
            </div>
            <div class="hero-dates">
              <div><small>Check-in</small><b>{{ dayShort(s.arrival) }}</b><span>{{ s.arrival.slice(0, 4) }}</span></div>
              <span class="nights">{{ s.nights }} {{ s.nights === 1 ? 'night' : 'nights' }}</span>
              <div style="text-align: right"><small>Check-out</small><b>{{ dayShort(s.departure) }}</b><span>{{ s.departure.slice(0, 4) }}</span></div>
            </div>
            <div v-if="night > 0" style="margin-top: 14px">
              <div style="height: 6px; border-radius: 6px; background: #ffffff33; overflow: hidden"><div class="stay-fill" :style="{ width: (barIn ? progress : 0) + '%' }"></div></div>
              <p style="font-size: 13px; margin-top: 6px">Night {{ night }} of {{ s.nights }}{{ s.longTerm ? ' · monthly stay' : '' }} · booking {{ s.bookingNo }}</p>
            </div>
            <p v-else style="font-size: 13px; margin-top: 12px">Booking {{ s.bookingNo }}{{ s.longTerm ? ' · monthly stay' : '' }}</p>
          </section>

          <!-- Door passcode. Hidden as ****** until "Show my code"; every character has a fixed spot and only Show/Hide changes, so nothing moves -->
          <section class="card pad door">
            <div class="door-head">
              <span class="bubble sm" v-html="icon('key', 21)"></span>
              <div><b>Door passcode</b><span class="soft small" v-if="s.door">Main door{{ s.door.expires ? ` · until ${dmy(s.door.expires)}` : '' }}</span></div>
            </div>
            <template v-if="s.door">
              <div class="code" role="img" :aria-label="showCode ? 'Passcode ' + s.door.passcode.split('').join(' ') : 'Passcode hidden'">
                <span v-for="(c, i) in codeChars" :key="i" :class="{ star: !showCode }" aria-hidden="true">{{ c }}</span>
              </div>
              <button type="button" class="btn line block show" :aria-pressed="showCode" @click="showCode = !showCode"><span class="ic" v-html="icon('eye', 20)"></span><span class="lbl"><span class="verb">{{ showCode ? 'Hide' : 'Show' }}</span>&nbsp;my code</span></button>
              <p class="soft small center">Hides again when you leave. A new code shows here when it changes.</p>
            </template>
            <p v-else-if="s.doorLater" class="soft">Your door passcode shows here on your check-in day ({{ dmy(s.arrival) }}).</p>
            <p v-else-if="s.today > s.departure" class="soft">Your stay has ended, so the door passcode is no longer shown.</p>
            <p v-else class="soft">Your door passcode is not set yet. Widebed will send it to you before check-in.</p>
          </section>

          <div class="tiles wide">
            <router-link to="/t/checkin" class="card tile"><span class="bubble" v-html="icon('key')"></span><b>How to check in</b><span class="soft small">Get in on arrival day</span></router-link>
            <router-link to="/t/cleaning" class="card tile"><span class="bubble" v-html="icon('broom')"></span><b>Book a cleaning</b><span class="soft small">Pick a day and time</span></router-link>
            <router-link to="/t/bills" class="card tile"><span class="bubble amber" v-html="icon('doc')"></span><b>Bills</b><span class="soft small">Rent, utility bills and payments</span></router-link>
            <router-link to="/t/account" class="card tile"><span class="bubble green" v-html="icon('user')"></span><b>My account</b><span class="soft small">Booking, unit and deposit</span></router-link>
          </div>
      </div>
    </Loader>
  </div>
</template>

<script>
import Loader from '@/components/Loader.vue';
import StaySwitcher from '@/components/StaySwitcher.vue';
import { stay, getStay } from '@/lib/stay.js';
import { icon } from '@/lib/icons.js';
import { demoing } from '@/lib/tour.js';
import { sampleStay } from '@/data/sample-checkin.js';
import { dmy, rm, dayShort } from '@/lib/format.js';

export default {
  components: { Loader, StaySwitcher },
  data() { return { loading: !stay.s || !!stay.s._restored, error: '', showCode: false, barIn: false, dmy, rm }; },
  computed: {
    demo: () => demoing(),
    s() { return this.demo ? sampleStay() : stay.s; },
    // Which night of the stay it is today (0 before check-in or after check-out)
    night() { const s = this.s; if (!s?.today || s.today < s.arrival || s.today >= s.departure) return 0; return Math.round((Date.parse(s.today) - Date.parse(s.arrival)) / 864e5) + 1; },
    // The passcode as single characters, or one * per character while hidden (same count, so the box never changes)
    codeChars() { const c = String(this.s?.door?.passcode || ''); return this.showCode ? c.split('') : c.split('').map(() => '*'); },
    progress() { return this.s?.nights ? Math.max(3, Math.min(100, Math.round(this.night / this.s.nights * 100))) : 0; }
  },
  // Hidden again on the way in and out, so the real code never appears because the sample one was shown
  watch: { demo(on) { this.showCode = false; if (!on) this.load(); } },
  mounted() { this.load(); },
  methods: {
    icon, dayShort,
    holdLinks(e) { if (this.demo && e.target.closest('a')) e.preventDefault(); },
    async load() {
      if (this.demo) { this.barIn = true; return; }
      this.loading = !stay.s || !!stay.s._restored; this.error = ''; this.barIn = false;
      try { await getStay(true); }
      catch (e) {
        // Session no longer works (password reset, access ended): back to sign-in, with the reason shown there
        if (e.signedOut) return this.$router.replace({ path: '/t/login', query: { note: e.code || 'signin' } });
        this.error = e.message;
      } finally {
        this.loading = false;
        // Starts at 0% and fills to the real night count (a frame apart, so the browser paints the empty bar first)
        requestAnimationFrame(() => requestAnimationFrame(() => (this.barIn = true)));
      }
    },
  }
};
</script>

<style scoped>
.stay-grid { display: grid; gap: 16px; align-items: stretch; }
.stay-grid .tiles.wide { grid-column: 1 / -1; }
@media (min-width: 900px) { .stay-grid { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 20px; } }
.hero-dates { display: grid; grid-template-columns: 1fr auto 1fr; gap: 10px; align-items: center; margin-top: 16px; }
.hero-dates small { display: block; font-size: 12.5px; opacity: .85; } .hero-dates b { display: block; font-size: 18px; font-weight: 800; } .hero-dates span { font-size: 12.5px; opacity: .85; }
.nights { background: #ffffff26; border-radius: 999px; padding: 5px 12px; font-size: 13px; font-weight: 700; }
/* The stay bar fills in from 0 on load instead of appearing already at its mark */
.stay-fill { height: 100%; border-radius: 6px; background: #fff; transition: width 1.1s cubic-bezier(.16, 1, .3, 1); }
@media (prefers-reduced-motion: reduce) { .stay-fill { transition: none; } }
.door { display: flex; flex-direction: column; gap: 12px; }
.door-head { display: flex; align-items: center; gap: 12px; }
.door-head div { display: grid; min-width: 0; }
.door-head b { font-size: 16px; }
.code { display: flex; align-items: center; justify-content: center; gap: 6px; height: 56px; border-radius: 14px; background: #fff8f5; box-shadow: inset 0 0 0 1px var(--tint-line); }
.code span { width: 30px; height: 36px; display: flex; align-items: center; justify-content: center; overflow: hidden; font-size: 28px; line-height: 1; font-weight: 800; color: var(--ink); font-variant-numeric: tabular-nums; }
.code span.star { font-size: 30px; padding-top: 10px; box-sizing: border-box; }
.show { min-height: 48px; font-size: 15px; }
.show .ic { display: flex; flex: none; }
.show .lbl { display: inline-flex; white-space: nowrap; }
.show .verb { width: 2.9em; text-align: right; }
@media (min-width: 900px) { .door { justify-content: center; } }
/* Loading shapes in the same places as the cards that come (booking | passcode, tiles below), so nothing jumps */
@media (min-width: 900px) { .sk-wait { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 20px; } .sk-wait > :nth-child(3) { grid-column: 1 / -1; } .sk-wait > * { margin: 0; } }
</style>
