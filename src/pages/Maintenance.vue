<template>
  <!-- Repairs (was "Maintenance"). On a unit page it shows that unit only. Logic unchanged. -->
  <div class="stack lg">
    <div v-if="!unitId" class="page-head"><h1 class="hi">Repairs</h1><p class="soft">How each repair in your units is going.</p></div>
    <Loader :loading="loading" :error="error" @retry="load">
      <div class="stack">
        <!-- Every repair shows at first (open ones on top); All / Open / Finished and the unit filter narrow it. One row on a light card, like Bookings. -->
        <div v-if="tickets.length" class="toolbar" :class="{ glass: !unitId }">
          <div class="pills" role="group" aria-label="Filter by status">
            <button v-for="f in filters" :key="f.id" type="button" class="pill" :aria-pressed="tab === f.id" :class="{ on: tab === f.id }" @click="tab = f.id">{{ f.label }} · {{ f.n }}</button>
          </div>
          <span v-if="!unitId && codes.length > 1" class="tb-sep" aria-hidden="true"></span>
          <UnitFilterBar v-if="!unitId" :units="unitList" :noun="['repair', 'repairs']" v-model="pick" />
        </div>
        <div v-if="!list.length" class="card empty"><span class="bubble green" v-html="icon('check')"></span><b>{{ { all: 'No repairs yet', open: 'Nothing to fix right now', done: 'No finished repairs yet' }[tab] }}</b><span>Repairs in your units show here with their photos.</span></div>
        <div class="grid-cards" :key="pick + tab"><RepairCard v-for="t in list" :key="t.id" :t="t" :from-unit="unitId" /></div>
      </div>
    </Loader>
  </div>
</template>
<script>
import { live } from '@/lib/live.js';
import Loader from '@/components/Loader.vue';
import RepairCard from '@/components/RepairCard.vue';
import UnitFilterBar from '@/components/UnitFilterBar.vue';
import { call } from '@/lib/api.js';
import { icon } from '@/lib/icons.js';
export default {
  props: { unitId: { type: String, default: '' } },
  components: { Loader, RepairCard, UnitFilterBar },
  data() { return { loading: true, error: '', tickets: [], pick: '', tab: 'all' }; },
  computed: {
    codes() { return [...new Set(this.tickets.map(t => t.unit))].sort(); },
    // For the unit filter: building and how many repairs each unit has
    unitList() { const m = new Map(); for (const t of this.tickets) { const u = m.get(t.unit) || m.set(t.unit, { code: t.unit, property: t.property || '', count: 0 }).get(t.unit); u.count++; } return [...m.values()]; },
    shown() { return this.pick && this.codes.includes(this.pick) ? this.tickets.filter(t => t.unit === this.pick) : this.tickets; },
    openList() { return this.shown.filter(t => t.status !== 'Completed' && t.status !== 'Cancelled'); },
    doneList() { return this.shown.filter(t => t.status === 'Completed' || t.status === 'Cancelled'); },
    filters() { return [{ id: 'all', label: 'All', n: this.shown.length }, { id: 'open', label: 'Open', n: this.openList.length }, { id: 'done', label: 'Finished', n: this.doneList.length }]; },
    list() { return this.tab === 'open' ? this.openList : this.tab === 'done' ? this.doneList : [...this.openList, ...this.doneList]; }
  },
  mounted() {
    this.$watch(() => live.v, () => this.load(true));   // live data: redraw quietly when the PMS changed (lib/live.js)
    this.load(); },
  methods: {
    icon,
    async load(quiet = false) {
      if (!quiet) this.loading = true; this.error = '';
      try { this.tickets = (await call('tickets', { unitId: this.unitId })).tickets; }
      catch (e) { if (!quiet) this.error = e.message; } finally { this.loading = false; }
    }
  }
};
</script>
