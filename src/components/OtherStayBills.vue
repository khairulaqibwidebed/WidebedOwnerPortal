<template>
  <!-- Other bookings on this login (24 Dec 2026): what they owe. Each is paid on its own booking. -->
  <section class="card pad others" v-if="others.length">
    <b>Also to pay on your other stays</b>
    <div class="row" v-for="o in others" :key="o.id">
      <div><b>{{ o.unit || o.bookingNo }}</b><span class="soft small">{{ [o.property, o.bookingNo].filter(Boolean).join(' · ') }}</span></div>
      <b class="num">{{ rm(o.toPay) }}</b>
      <button type="button" class="btn light sm" @click="open(o)">View</button>
    </div>
  </section>
</template>

<script>
import { tcall, tenant, pickBooking } from '@/lib/tenant.js';
import { live } from '@/lib/live.js';
import { rm } from '@/lib/format.js';

export default {
  data() { return { others: [] }; },
  watch: { 'live.v'() { this.load(); } },
  computed: { live: () => live },
  created() { this.load(); },
  // The pick is only known once the stay has loaded
  mounted() { this.$watch(() => tenant.s?.pick, () => this.load()); },
  methods: {
    rm,
    async load() {
      if (!tenant.s?.pick) return;
      try { this.others = (await tcall('otherBills')).others || []; } catch (e) { if (e.signedOut) this.$router.replace('/t/login'); }
    },
    open(o) { pickBooking(o.id, o.bookingNo, '/t/bills'); }
  }
};
</script>

<style scoped>
.others { display: grid; gap: 10px; }
.row { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; border-top: 1px solid var(--line); padding-top: 10px; }
.row > div { flex: 1; min-width: 10rem; display: grid; }
</style>
