<template>
  <div class="cd" role="dialog" aria-modal="true" aria-labelledby="brq-t" @click.self="!busy && $emit('close')" @keydown.esc="!busy && $emit('close')">
    <form class="cd-card brq" @submit.prevent="send" novalidate>
      <div id="brq-t" class="cd-title">Book my own unit</div>
      <p class="cd-text">Pick your dates. Widebed will block them for you and confirm.</p>
      <template v-if="!done">
        <div v-if="!unitId">
          <span class="label">Which unit?</span>
          <div class="pills" role="radiogroup" aria-label="Unit">
            <button v-for="u in units" :key="u.id" type="button" class="pill" role="radio" :aria-checked="unit === u.id" :class="{ on: unit === u.id }" @click="unit = u.id">{{ u.code }}</button>
          </div>
        </div>
        <RangeCalendar v-model:arrival="arrival" v-model:departure="departure" :busy="busyFor" :today="today" />
        <p class="soft small">Tap your first night, then your last day. Crossed-out days are already booked.</p>
        <div class="brq-dates">
          <div><small>Check-in</small><b>{{ arrival ? dmy(arrival) : 'Tap a day' }}</b></div>
          <div><small>Check-out</small><b>{{ departure ? dmy(departure) : arrival ? 'Tap a day' : '—' }}</b></div>
        </div>
        <div class="brq-n" v-if="nights > 0">{{ nights }} {{ nights === 1 ? 'night' : 'nights' }}</div>
        <div><label for="brq-note">Note for Widebed (you can skip this)</label>
          <textarea id="brq-note" v-model="note" rows="2" maxlength="300" placeholder="For example: family visit, 4 guests"></textarea></div>
        <div v-if="error" class="err pop" role="alert">{{ error }}</div>
        <div class="cd-act">
          <button type="button" class="btn line" :disabled="busy" @click="$emit('close')">Cancel</button>
          <button class="btn" :class="{ 'is-busy': busy }" :disabled="busy || !ready">{{ busy ? 'Sending…' : 'Send my request' }}</button>
        </div>
      </template>
      <template v-else>
        <div class="ok pop">Request sent. It shows as “Waiting for Widebed” on Bookings until Widebed confirms it.</div>
        <div class="cd-act" style="grid-template-columns: 1fr"><button type="button" class="btn" @click="$emit('close')">Done</button></div>
      </template>
    </form>
  </div>
</template>
<script>
import { call } from '@/lib/api.js';
import { keepDraft, takeDraft } from '@/lib/drafts.js';
import { dmy } from '@/lib/format.js';
import RangeCalendar from '@/components/RangeCalendar.vue';
export default {
  props: { taken: { type: Array, default: () => [] }, units: { type: Array, default: () => [] }, unitId: { type: String, default: '' }, preselect: { type: String, default: '' }, today: { type: String, required: true } },
  components: { RangeCalendar },
  emits: ['close', 'sent'],
  data() { return { dmy, unit: this.unitId || (this.units.some(u => u.id === this.preselect) ? this.preselect : this.units.length === 1 ? this.units[0].id : ''), arrival: '', departure: '', note: '', busy: false, error: '', done: false }; },
  computed: {
    busyFor() { const u = this.units.find(x => x.id === this.unit)?.code; return this.taken.filter(b => !u || !b.unit || b.unit === u || this.unitId); },
    nights() { return this.arrival && this.departure ? Math.round((Date.parse(this.departure) - Date.parse(this.arrival)) / 864e5) : 0; },
    ready() { return !!(this.unit && this.arrival && this.departure && this.nights > 0 && this.arrival >= this.today); }
  },
  watch: { unit() { this.arrival = ''; this.departure = ''; } },
  mounted() {
    document.body.style.overflow = 'hidden';
    this.putBack(takeDraft('booking'));
    // Kept over a reload (lib/drafts.js). Not once sent, or while sending.
    this.dropDraft = keepDraft('booking', () => (this.done || this.busy ? null : { scope: this.unitId, unit: this.unit, arrival: this.arrival, departure: this.departure, note: this.note }), () => this.busy);
  },
  unmounted() { document.body.style.overflow = ''; this.dropDraft?.(); },
  methods: {
    async putBack(d) {
      if (!d || d.scope !== this.unitId) return;
      if (this.units.some(u => u.id === d.unit) || (this.unitId && d.unit === this.unitId)) this.unit = d.unit;
      await this.$nextTick();   // choosing the unit clears the dates, so they go in after
      this.note = String(d.note || '');
      if (!d.arrival) return;
      // The dates are checked again: they may have passed or been booked meanwhile
      const taken = d.departure && this.busyFor.some(b => d.arrival < b.departure && d.departure > b.arrival);
      if (d.arrival < this.today || taken) { this.error = 'The dates you picked are no longer free. Please pick them again.'; return; }
      this.arrival = d.arrival; this.departure = d.departure || '';
    },
    async send() {
      if (!this.ready || this.busy) return;
      this.busy = true; this.error = '';
      try { await call('requestBooking', { unitId: this.unit, arrival: this.arrival, departure: this.departure, note: this.note }); this.done = true; this.$emit('sent'); }
      catch (e) { this.error = e.message; } finally { this.busy = false; }
    }
  }
};
</script>
