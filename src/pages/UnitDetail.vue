<template>
  <div class="stack" style="max-width: 900px">
    <router-link to="/units" class="back"><span v-html="icon('chevl', 20)"></span>My units</router-link>
    <Loader :loading="loading" :error="error" :count="1" :rows="4" @retry="load">
      <div v-if="unit" class="stack">
        <section class="card" style="overflow: hidden">
          <PropertyPhoto :unit="unit" large />
          <div style="padding: 16px 20px 18px; display: grid; gap: 10px">
            <div><h1 style="font-size: 26px; font-weight: 800; letter-spacing: -0.02em">{{ unit.code }}</h1><p class="soft small">{{ [unit.property, unit.details.type].filter(Boolean).join(' · ') }}</p></div>
            <div v-if="unit.occupied != null" style="display: flex; gap: 10px; align-items: center; flex-wrap: wrap"><span class="tag" :class="unit.occupied ? 'green' : ''">{{ unit.occupied ? 'Guest staying' : 'Empty right now' }}</span></div>
          </div>
        </section>
        <div class="seg" role="tablist" aria-label="Unit sections">
          <button v-for="t in tabs" :key="t.id" role="tab" :aria-selected="tab === t.id" :class="{ on: tab === t.id }" @click="go(t.id)">{{ t.label }}</button>
        </div>
        <SwipeTabs :model-value="tab" :ids="tabs.map(t => t.id)" @update:model-value="go">
          <template #details>
            <div class="stack">
              <div class="fact-grid" v-if="boxes.length"><div v-for="b in boxes" :key="b.label" class="fact"><span v-html="icon(b.icon, 22)"></span><b>{{ b.value }}</b><span>{{ b.label }}</span></div></div>
              <section class="card pad" style="padding-top: 8px; padding-bottom: 8px">
                <h2 class="title" style="padding: 10px 0 8px">About this unit</h2>
                <div class="kv"><span>Unit</span><span>{{ unit.code }}</span></div>
                <div class="kv"><span>Building</span><span>{{ unit.property }}</span></div>
                <div class="kv" v-if="addr"><span>Address</span><span>{{ addr }}</span></div>
                <div class="kv" v-if="unit.arrangement"><span>Rented as</span><span>{{ unit.arrangement }}</span></div>
                <div class="kv" v-if="unit.feePct != null"><span>Widebed service fee</span><span>{{ pct(unit.feePct) }}</span></div>
                <div class="kv" v-if="unit.owner_since"><span>Yours since</span><span>{{ dmy(unit.owner_since) }}</span></div>
              </section>
              <router-link :to="{ path: '/stays', query: { book: 1, unit: unit.id } }" class="btn block"><span v-html="icon('plus', 20)"></span>Book my own unit</router-link>
            </div>
          </template>
          <template #stays><Stays :unit-id="unit.id" /></template>
          <template #payments><Payments :unit-id="unit.id" /></template>
          <template #maintenance><Maintenance :unit-id="unit.id" /></template>
        </SwipeTabs>
      </div>
    </Loader>
  </div>
</template>
<script>
import Loader from '@/components/Loader.vue';
import PropertyPhoto from '@/components/PropertyPhoto.vue';
import Stays from '@/pages/Stays.vue';
import Payments from '@/pages/Payments.vue';
import Maintenance from '@/pages/Maintenance.vue';
import SwipeTabs from '@/components/SwipeTabs.vue';
import { getOverview } from '@/lib/overview.js';
import { icon } from '@/lib/icons.js';
import { unitBoxes } from '@/lib/units.js';
import { dmy, pct, cleanAddress } from '@/lib/format.js';
export default {
  components: { SwipeTabs, Loader, Stays, Payments, Maintenance, PropertyPhoto },
  data() { return { loading: true, error: '', unit: null,
    tabs: [{ id: 'details', label: 'Details' }, { id: 'stays', label: 'Bookings' }, { id: 'payments', label: 'Payments' }, { id: 'maintenance', label: 'Repairs' }] }; },
  computed: {
    tab() { return this.tabs.some(t => t.id === this.$route.query.tab) ? this.$route.query.tab : 'details'; },
    addr() { const u = this.unit; return u ? cleanAddress([u.propertyInfo.address, u.propertyInfo.city, u.propertyInfo.state]) : ''; },
    boxes() { return unitBoxes(this.unit); }
  },
  mounted() { this.load(); },
  methods: {
    icon, dmy, pct,
    go(id) { this.$router.replace({ query: id === 'details' ? {} : { tab: id } }); },
    async load() {
      this.loading = true; this.error = '';
      try { this.unit = (await getOverview()).units.find(u => u.id === this.$route.params.id) || null; if (!this.unit) this.error = 'This unit was not found.'; }
      catch (e) { this.error = e.message; } finally { this.loading = false; }
    }
  }
};
</script>
