<template>
  <!-- One unit. Phones and half-screen: photo, then tabs (Details, Bookings, Payments, Repairs).
       Desktop: two columns, the unit and its details on the left, Bookings / Payments / Repairs on the right, so nothing needs scrolling. -->
  <div class="stack" :style="wide ? '' : 'max-width: 900px'">
    <router-link to="/units" class="back"><span v-html="icon('chevl', 20)"></span>My units</router-link>
    <Loader :loading="loading" :error="error" :count="1" :rows="4" photo @retry="load">
      <div v-if="unit" class="unit-layout">
        <section class="card unit-card" style="overflow: hidden">
          <PropertyPhoto :unit="unit" large />
          <div style="padding: 16px 20px 18px; display: grid; gap: 10px">
            <div><h1 class="unit-code">{{ unit.code }}</h1><p class="soft small">{{ [unit.property, unit.details.type].filter(Boolean).join(' · ') }}</p></div>
            <div v-if="unit.occupied != null" style="display: flex; gap: 10px; align-items: center; flex-wrap: wrap"><span class="tag" :class="unit.occupied ? 'green' : ''">{{ unit.occupied ? 'Guest staying' : 'Empty right now' }}</span></div>
          </div>
        </section>
        <!-- Desktop: the unit's details on the right of its card (the Bookings tab has the Book button) -->
        <UnitAbout v-if="wide" class="unit-about" :unit="unit" :book="false" />
        <div class="stack unit-main">
          <div class="seg slide" role="tablist" aria-label="Unit sections" :style="{ '--n': shown.length, '--i': Math.max(0, shown.findIndex(t => t.id === cur)) }">
            <button v-for="t in shown" :key="t.id" role="tab" :aria-selected="cur === t.id" :class="{ on: cur === t.id }" @click="go(t.id)">{{ t.label }}</button>
          </div>
          <SwipeTabs :model-value="cur" :ids="shown.map(t => t.id)" @update:model-value="go">
            <template v-if="!wide" #details><UnitAbout :unit="unit" /></template>
            <template #stays><Stays :unit-id="unit.id" /></template>
            <template #payments><Payments :unit-id="unit.id" /></template>
            <template #maintenance><Maintenance :unit-id="unit.id" /></template>
          </SwipeTabs>
        </div>
      </div>
    </Loader>
  </div>
</template>
<script>
import { live } from '@/lib/live.js';
import Loader from '@/components/Loader.vue';
import PropertyPhoto from '@/components/PropertyPhoto.vue';
import UnitAbout from '@/components/UnitAbout.vue';
import Stays from '@/pages/Stays.vue';
import Payments from '@/pages/Payments.vue';
import Maintenance from '@/pages/Maintenance.vue';
import SwipeTabs from '@/components/SwipeTabs.vue';
import { getOverview } from '@/lib/overview.js';
import { preloadPhotos } from '@/lib/photos.js';
import { icon } from '@/lib/icons.js';

const WIDE = '(min-width: 1024px)';
export default {
  components: { SwipeTabs, Loader, Stays, Payments, Maintenance, PropertyPhoto, UnitAbout },
  data() { return { loading: true, error: '', unit: null, wide: !!window.matchMedia?.(WIDE).matches, mq: null,
    tabs: [{ id: 'details', label: 'Details' }, { id: 'stays', label: 'Bookings' }, { id: 'payments', label: 'Payments' }, { id: 'maintenance', label: 'Repairs' }] }; },
  computed: {
    // On desktop the details are always shown on the left, so the tabs start at Bookings
    shown() { return this.wide ? this.tabs.filter(t => t.id !== 'details') : this.tabs; },
    tab() { return this.tabs.some(t => t.id === this.$route.query.tab) ? this.$route.query.tab : 'details'; },
    cur() { return this.wide && this.tab === 'details' ? 'stays' : this.tab; }
  },
  mounted() {
    this.$watch(() => live.v, () => this.load(true));   // live data: redraw quietly when the PMS changed (lib/live.js)
   
    this.load();
    this.mq = window.matchMedia?.(WIDE);
    this.mq?.addEventListener?.('change', this.onWide);
  },
  unmounted() { this.mq?.removeEventListener?.('change', this.onWide); },
  methods: {
    icon,
    onWide(e) { this.wide = e.matches; },
    go(id) { this.$router.replace({ query: id === 'details' || (this.wide && id === 'stays') ? {} : { tab: id } }); },
    async load(quiet = false) {
      if (!quiet) this.loading = true; this.error = '';
      try {
        const unit = (await getOverview()).units.find(u => u.id === this.$route.params.id) || null;
        if (unit && !quiet) await preloadPhotos([unit]);   // the page and its photo appear together
        this.unit = unit; if (!unit) this.error = 'This unit was not found.';
      }
      catch (e) { if (!quiet) this.error = e.message; } finally { this.loading = false; }
    }
  }
};
</script>
<style scoped>
.unit-layout { display: grid; gap: 16px; align-items: start; }
.unit-code { font-size: 26px; font-weight: 800; letter-spacing: -0.02em; }
/* Desktop: the unit card and its details side by side on top; Bookings / Payments / Repairs below, full width */
@media (min-width: 1024px) {
  .unit-layout { grid-template-columns: 380px minmax(0, 1fr); gap: 20px 20px; }
  .unit-main { grid-column: 1 / -1; }
  .seg { max-width: 520px; }
  .unit-code { font-size: 22px; }
  .unit-card :deep(.photo.lg) { height: 190px; }
  .unit-about { gap: 12px; }
  .unit-about :deep(.fact-grid) { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
  .unit-about :deep(.fact) { grid-template-columns: auto minmax(0, 1fr); column-gap: 10px; row-gap: 0; align-items: center; padding: 10px 12px; }
  .unit-about :deep(.fact > span:first-child) { grid-row: span 2; display: flex; }
  .unit-about :deep(.kv-list) { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); column-gap: 28px; }
}
</style>
