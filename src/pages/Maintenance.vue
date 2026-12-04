<template>
  <!-- Repairs (was "Maintenance"). On a unit page it shows that unit only. Logic unchanged. -->
  <div class="stack lg">
    <div v-if="!unitId" class="page-head"><h1 class="hi">Repairs</h1><p class="soft">How each repair in your units is going.</p></div>
    <Loader :loading="loading" :error="error" @retry="load">
      <div class="stack">
        <div class="pills" role="tablist" v-if="tickets.length">
          <button type="button" class="pill" role="tab" :aria-selected="tab === 'open'" :class="{ on: tab === 'open' }" @click="tab = 'open'">Open · {{ openList.length }}</button>
          <button type="button" class="pill" role="tab" :aria-selected="tab === 'done'" :class="{ on: tab === 'done' }" @click="tab = 'done'">Finished · {{ doneList.length }}</button>
        </div>
        <UnitFilterBar v-if="!unitId" :units="codes" v-model="pick" />
        <div v-if="!list.length" class="card empty"><span class="bubble green" v-html="icon('check')"></span><b>{{ tab === 'open' ? 'Nothing to fix right now' : 'No finished repairs yet' }}</b><span>Repairs in your units show here with their photos.</span></div>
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
  data() { return { loading: true, error: '', tickets: [], pick: '', tab: 'open' }; },
  computed: {
    codes() { return [...new Set(this.tickets.map(t => t.unit))].sort(); },
    shown() { return this.pick && this.codes.includes(this.pick) ? this.tickets.filter(t => t.unit === this.pick) : this.tickets; },
    openList() { return this.shown.filter(t => t.status !== 'Completed' && t.status !== 'Cancelled'); },
    doneList() { return this.shown.filter(t => t.status === 'Completed' || t.status === 'Cancelled'); },
    list() { return this.tab === 'open' ? this.openList : this.doneList; }
  },
  mounted() {
    this.$watch(() => live.v, () => this.load(true));   // live data: redraw quietly when the PMS changed (lib/live.js)
    this.load(); },
  methods: {
    icon,
    async load(quiet = false) {
      if (!quiet) this.loading = true; this.error = '';
      try { this.tickets = (await call('tickets', { unitId: this.unitId })).tickets; if (!this.openList.length && this.doneList.length) this.tab = 'done'; }
      catch (e) { if (!quiet) this.error = e.message; } finally { this.loading = false; }
    }
  }
};
</script>
