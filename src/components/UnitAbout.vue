<template>
  <!-- A unit's facts, its details (incl. the Widebed service fee) and the Book button. On desktop it sits in the left column of a unit page. -->
  <div class="stack">
    <div class="fact-grid" v-if="boxes.length"><div v-for="b in boxes" :key="b.label" class="fact"><span v-html="icon(b.icon, 22)"></span><b>{{ b.value }}</b><span>{{ b.label }}</span></div></div>
    <section class="card pad" style="padding-top: 8px; padding-bottom: 8px">
      <h2 class="title" style="padding: 10px 0 8px">About this unit</h2>
<div class="kv-list">
      <div class="kv"><span>Unit</span><span>{{ unit.code }}</span></div>
      <div class="kv"><span>Building</span><span>{{ unit.property }}</span></div>
      <div class="kv" v-if="addr"><span>Address</span><span>{{ addr }}</span></div>
      <div class="kv" v-if="unit.arrangement"><span>Rented as</span><span>{{ unit.arrangement }}</span></div>
      <div class="kv" v-if="unit.feePct != null"><span>Widebed service fee</span><span>{{ pct(unit.feePct) }}</span></div>
      <div class="kv" v-if="unit.owner_since"><span>Yours since</span><span>{{ dmy(unit.owner_since) }}</span></div>
      </div>
    </section>
    <router-link v-if="book" :to="{ path: '/stays', query: { book: 1, unit: unit.id } }" class="btn block"><span v-html="icon('plus', 20)"></span>Book my own unit</router-link>
  </div>
</template>
<script>
import { icon } from '@/lib/icons.js';
import { unitBoxes } from '@/lib/units.js';
import { dmy, pct, cleanAddress } from '@/lib/format.js';
export default {
  props: { unit: { type: Object, required: true }, book: { type: Boolean, default: true } },
  computed: {
    addr() { const u = this.unit; return cleanAddress([u.propertyInfo.address, u.propertyInfo.city, u.propertyInfo.state]); },
    boxes() { return unitBoxes(this.unit); }
  },
  methods: { icon, dmy, pct }
};
</script>
