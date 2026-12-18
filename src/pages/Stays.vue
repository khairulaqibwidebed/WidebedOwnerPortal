<template>
  <!-- Bookings (was "Check-ins and check-outs"). On a unit page it shows that unit only (unitId). Logic unchanged. -->
  <div class="stack lg">
    <div v-if="!unitId" class="page-head" style="display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; flex-wrap: wrap">
      <div><h1 class="hi">Bookings</h1><p class="soft">Who is coming, when, and the rent for each stay.</p></div>
    </div>
    <Loader :loading="loading" :error="error" @retry="load">
      <div class="stack">
        <!-- One row: Coming up / Past, the unit filter and a normal-size Book button (on a light card over the photo) -->
        <div class="toolbar" :class="{ glass: !unitId }">
          <div class="pills" role="tablist">
            <button type="button" class="pill" role="tab" :aria-selected="tab === 'up'" :class="{ on: tab === 'up' }" @click="tab = 'up'">Coming up · {{ upcoming.length }}</button>
            <button type="button" class="pill" role="tab" :aria-selected="tab === 'past'" :class="{ on: tab === 'past' }" @click="tab = 'past'">Past · {{ past.length }}</button>
          </div>
          <span v-if="!unitId && codes.length > 1" class="tb-sep" aria-hidden="true"></span>
          <UnitFilterBar v-if="!unitId" :units="unitList" :noun="['stay', 'stays']" v-model="pick" />
          <button type="button" class="btn sm tb-book" @click="book"><span v-html="icon('plus', 18)"></span>Book my own unit</button>
        </div>
        <SwipeTabs :model-value="tab" :ids="['up', 'past']" :disabled="!!unitId" @update:model-value="tab = $event">
          <template v-for="id in ['up', 'past']" :key="id" #[id]>
            <div v-if="!listFor(id).length" class="card empty"><span class="bubble" v-html="icon('cal')"></span><b>{{ id === 'up' ? 'No bookings coming up' : 'No past stays' }}</b><span>{{ id === 'up' ? 'New bookings will show here.' : 'Stays from the last 14 months show here.' }}</span></div>
            <div class="grid-cards" :key="id + tab + pick">
              <div v-for="(s, i) in listFor(id)" :key="s.id || i" class="card" style="padding: 16px; display: grid; gap: 12px; align-content: start">
                <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap">
                  <b style="font-size: 16.5px">{{ s.unit }}</b><span v-if="!unitId" class="soft small">{{ s.property }}</span>
                  <span style="margin-left: auto" v-if="s.req" class="tag" :class="{ green: s.status === 'confirmed', amber: s.status === 'pending' }">{{ { pending: 'Waiting for Widebed', confirmed: 'Booked', declined: 'Not booked' }[s.status] }}</span>
                  <span style="margin-left: auto" v-else-if="now(s)" class="tag green">Staying now</span>
                  <span style="margin-left: auto" v-else-if="id === 'up'" class="tag coral">Booked</span>
                </div>
                <div class="soft small" v-if="s.req" style="margin-top: -6px">Your own stay</div>
                <div class="dates">
                  <div class="datepill"><small>Check-in</small><b>{{ dm(s.arrival) }}</b><span>{{ weekday(s.arrival) }} {{ s.arrival.slice(0, 4) }}</span></div>
                  <span class="tag" style="padding: 4px 10px; font-size: 12px; flex: none">{{ s.nights.toLocaleString('en-US') }} {{ s.nights === 1 ? 'night' : 'nights' }}</span>
                  <div class="datepill"><small>Check-out</small><b>{{ dm(s.departure) }}</b><span>{{ weekday(s.departure) }} {{ s.departure.slice(0, 4) }}</span></div>
                </div>
                <div class="soft small" v-if="s.nights >= 60">{{ span(s.nights) }}</div>
                <div class="soft" v-if="s.req && s.note">“{{ s.note }}”</div>
                <div class="err" v-if="s.req && s.status === 'declined'">Widebed could not book these dates{{ s.declineReason ? ': ' + s.declineReason : '.' }}</div>
                <div class="kv" v-if="s.grossRental != null" style="border-top: 1px solid var(--line)"><span>{{ s.grossPer === 'month' ? 'Rent per month' : 'Rent for this stay' }}</span><span class="num">{{ rm(s.grossRental) }}</span></div>
                <button v-if="s.req && s.status === 'pending'" type="button" class="btn line sm block" :disabled="cancelling === s.id" @click="cancelReq(s)">{{ cancelling === s.id ? 'Cancelling…' : 'Cancel my request' }}</button>
              </div>
            </div>
          </template>
        </SwipeTabs>
        <p class="soft small" style="display: flex; gap: 8px; align-items: center"><span v-html="icon('shield', 18)" style="color: var(--ok)"></span>Guest names are kept private.</p>
      </div>
    </Loader>
    <Teleport to="body"><Transition name="sheet"><BookingRequestModal v-if="asking" :units="units" :unit-id="unitId" :preselect="preselect" :taken="busy" :today="today" @close="asking = false" @sent="load(true)" /></Transition></Teleport>
  </div>
</template>
<script>
import { live } from '@/lib/live.js';
import Loader from '@/components/Loader.vue';
import UnitFilterBar from '@/components/UnitFilterBar.vue';
import { call } from '@/lib/api.js';
import { keepDraft, takeDraft, peekDraft } from '@/lib/drafts.js';
import { getOverview } from '@/lib/overview.js';
import { ownerDemo } from '@/lib/tour.js';
import SwipeTabs from '@/components/SwipeTabs.vue';
import BookingRequestModal from '@/components/BookingRequestModal.vue';
import { icon } from '@/lib/icons.js';
import { dmy, rm, weekday } from '@/lib/format.js';
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export default {
  props: { unitId: { type: String, default: '' } },
  components: { SwipeTabs, BookingRequestModal, Loader, UnitFilterBar },
  data() { return { loading: true, error: '', stays: [], units: [], today: '', tab: 'up', pick: '', asking: false, cancelling: '', preselect: '', dmy, rm }; },
  computed: {
    // Nights already taken (stays, and requests that are waiting or confirmed) for the calendar
    busy() { return this.stays.filter(s => !s.req || ['pending', 'confirmed'].includes(s.status)).map(s => ({ unit: s.unit, arrival: s.arrival, departure: s.departure })); },
    codes() { const q = this.tab === 'up' ? s => s.departure >= this.today : s => s.departure < this.today; return [...new Set(this.stays.filter(q).map(s => s.unit))].sort(); },
    // For the unit filter: building and how many stays each unit has on this tab (Coming up / Past)
    unitList() { const q = this.tab === 'up' ? s => s.departure >= this.today : s => s.departure < this.today, m = new Map(); for (const s of this.stays.filter(q)) { const u = m.get(s.unit) || m.set(s.unit, { code: s.unit, property: s.property || '', count: 0 }).get(s.unit); u.count++; } return [...m.values()]; },
    shown() { return this.pick && this.codes.includes(this.pick) ? this.stays.filter(s => s.unit === this.pick) : this.stays; },
    upcoming() { return this.shown.filter(s => s.departure >= this.today).sort((a, b) => a.arrival.localeCompare(b.arrival)); },
    past() { return this.shown.filter(s => s.departure < this.today); }
  },
  mounted() {
    this.$watch(() => live.v, () => this.load(true));   // live data: redraw quietly when the PMS changed (lib/live.js)
   
    // /stays?book=1 (Home's "Book my own unit") opens the request form; &unit=<id> picks the unit
    if (!this.unitId && this.$route.query.book) { this.preselect = typeof this.$route.query.unit === 'string' ? this.$route.query.unit : ''; this.$router.replace({ query: {} }); this.openAfterLoad = true; }
    // Coming up / Past and the unit filter are kept over a reload (lib/drafts.js)
    const name = 'stays:' + this.unitId, d = takeDraft(name);
    if (d) { this.tab = d.tab === 'past' ? 'past' : 'up'; this.pick = String(d.pick || ''); }
    this.dropDraft = keepDraft(name, () => ({ tab: this.tab, pick: this.pick }));
    if (peekDraft('booking')?.scope === this.unitId) this.openAfterLoad = true;
    this.load();
  },
  unmounted() { this.dropDraft?.(); },
  methods: {
    icon, weekday,
    dm(iso) { return iso ? `${+iso.slice(8, 10)} ${MON[+iso.slice(5, 7) - 1]}` : ''; },
    listFor(id) { return id === 'up' ? this.upcoming : this.past; },
    span(n) { const y = Math.floor(n / 365), m = Math.round((n % 365) / 30.4); const t = []; if (y) t.push(y + (y === 1 ? ' year' : ' years')); if (m) t.push(m + (m === 1 ? ' month' : ' months')); return 'About ' + (t.join(' ') || '12 months'); },
    now(s) { return !s.req && s.arrival <= this.today && s.departure >= this.today; },
    book() { if (!ownerDemo()) this.asking = true; },
    async load(quiet) {
      if (!quiet) this.loading = true; this.error = '';
      try {
        // Stays, this owner's booking requests and (whole page only) the unit list for the request form
        const [r, q, o] = await Promise.all([call('stays', { unitId: this.unitId }), call('bookingRequests', { unitId: this.unitId }), this.unitId ? null : getOverview()]);
        const asStay = x => ({ ...x, req: true, nights: x.nights || 0 });
        this.stays = [...r.stays, ...q.requests.filter(x => x.status !== 'declined' || x.arrival >= r.today).map(asStay)]; this.today = r.today;
        this.units = o ? o.units.map(u => ({ id: u.id, code: u.code, property: u.property })) : [];
        if (this.openAfterLoad) { this.openAfterLoad = false; this.asking = true; }
      } catch (e) { if (!quiet) this.error = e.message; } finally { this.loading = false; }
    },
    async cancelReq(s) {
      this.cancelling = s.id;
      try { await call('cancelBookingRequest', { id: s.id }); await this.load(true); } catch (e) { this.error = e.message; } finally { this.cancelling = ''; }
    }
  }
};
</script>
