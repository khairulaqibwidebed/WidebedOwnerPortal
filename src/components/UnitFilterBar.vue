<template>
  <!-- One unit filter for every list (Bookings, Repairs, Payments).
       Up to 5 units: a row of pills, "All units" fixed at the start, an edge fades where more pills are hidden.
       More than 5 (some owners have 100+): a search bar with a filter button inside it, on the right (Dec 2026).
         Typing shows the matching units in a dropdown under the bar. The filter button opens every unit, grouped by building:
         a dropdown on bigger screens, a full page on phones. -->
  <div v-if="list.length > 1 && list.length <= max" class="ufb">
    <div class="ufb-row" role="group" aria-label="Filter by unit">
      <div class="chips ufb-all"><button type="button" :class="{ on: modelValue === '' }" :aria-pressed="modelValue === ''" @click="choose('')">All units</button></div>
      <div class="chips ufb-units" :class="{ 'fade-l': moreLeft, 'fade-r': moreRight }" ref="row" @scroll.passive="edges">
        <button v-for="u in list" :key="u.code" type="button" :class="{ on: modelValue === u.code }" :aria-pressed="modelValue === u.code" @click="choose(u.code)">{{ u.code }}</button>
      </div>
    </div>
  </div>

  <div v-else-if="list.length > max" class="ufb ufs" ref="box">
    <div class="ufs-bar" :class="{ picked: !!modelValue && !typing }" @keydown="key">
      <span class="ufs-ic" v-html="icon('search', 18)"></span>
      <input ref="input" type="search" class="ufs-in" :value="typing ? query : modelValue" :placeholder="`Search ${list.length} units`" aria-label="Search units"
        role="combobox" aria-autocomplete="list" :aria-expanded="open && !page" :aria-controls="uid" autocomplete="off" enterkeyhint="search"
        @focus="startTyping" @blur="left" @input="type($event.target.value)" />
      <button v-if="modelValue" type="button" class="ufs-btn" aria-label="Show all units" title="Show all units" @click="choose('')"><span v-html="icon('x', 18)"></span></button>
      <button type="button" class="ufs-btn ufs-filter" :class="{ on: open && !typing }" aria-label="Choose a unit" title="Choose a unit" :aria-expanded="open && !typing" @click="toggleList"><span v-html="icon('filter', 20)"></span></button>
    </div>

    <!-- The list: under the bar, or (phones, from the filter button) a full page on top of everything -->
    <Teleport to="body" :disabled="!page">
      <div v-if="open" :id="uid" :class="page ? 'ufs-page' : 'ufs-pop'" role="dialog" :aria-modal="page ? 'true' : null" aria-label="Choose a unit" @keydown="key">
        <template v-if="page">
          <div class="ufs-head">
            <button type="button" class="ufs-back" aria-label="Back" @click="close"><span v-html="icon('chevl', 20)"></span></button>
            <b>Choose a unit</b>
          </div>
          <div class="ufs-bar ufs-page-bar">
            <span class="ufs-ic" v-html="icon('search', 18)"></span>
            <input ref="pageInput" type="search" class="ufs-in" :value="query" :placeholder="`Search ${list.length} units`" aria-label="Search units" autocomplete="off" enterkeyhint="search" @input="type($event.target.value)" />
            <button v-if="query" type="button" class="ufs-btn" aria-label="Clear search" @click="type('')"><span v-html="icon('x', 18)"></span></button>
          </div>
        </template>
        <div class="ufs-list" role="listbox" aria-label="Units">
          <button v-if="!query" type="button" role="option" class="ufs-opt" :class="{ on: modelValue === '', act: active === 0 }" :aria-selected="modelValue === ''" @click="choose('')">
            <span class="ufs-code">All units</span><span class="ufs-n">{{ list.length }} units</span><span class="ufs-tick" v-html="modelValue === '' ? icon('check', 18, 2.4) : ''"></span>
          </button>
          <template v-for="g in groups" :key="g.name">
            <div class="ufs-group">{{ g.name || 'Other units' }} <span>· {{ g.units.length }}</span></div>
            <button v-for="u in g.units" :key="u.code" type="button" role="option" class="ufs-opt" :class="{ on: modelValue === u.code, act: active === u.i }" :aria-selected="modelValue === u.code" :data-i="u.i" @click="choose(u.code)">
              <span class="ufs-code">{{ u.code }}</span><span class="ufs-n" v-if="u.count != null">{{ u.count }} {{ u.count === 1 ? noun[0] : noun[1] }}</span><span class="ufs-tick" v-html="modelValue === u.code ? icon('check', 18, 2.4) : ''"></span>
            </button>
          </template>
          <div v-if="!flat.length" class="ufs-none">No unit matches “{{ query }}”.</div>
        </div>
      </div>
    </Teleport>
  </div>
</template>
<script>
import { icon } from '@/lib/icons.js';

let seq = 0;
const norm = s => String(s || '').toLowerCase().replace(/[\s\-_.]+/g, '');

export default {
  // units: unit codes, or { code, property, count } (property groups them, count shows beside each unit)
  props: { units: { type: Array, default: () => [] }, modelValue: { type: String, default: '' }, max: { type: Number, default: 5 },
    noun: { type: Array, default: () => ['item', 'items'] } },
  emits: ['update:modelValue'],
  data() { return { moreLeft: false, moreRight: false, query: '', typing: false, open: false, page: false, active: -1, uid: 'ufs-' + (++seq) }; },
  computed: {
    list() {
      const seen = new Map();
      for (const x of this.units) {
        const u = typeof x === 'string' ? { code: x } : x;
        if (u?.code && !seen.has(u.code)) seen.set(u.code, { code: String(u.code), property: u.property || '', count: u.count ?? null });
      }
      return [...seen.values()].sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
    },
    // Matching units, grouped by building (buildings A to Z). i = the unit's place for the arrow keys (0 = "All units" when shown)
    groups() {
      const q = norm(this.query), m = new Map();
      for (const u of this.list) {
        if (q && !norm(u.code).includes(q) && !norm(u.property).includes(q)) continue;
        if (!m.has(u.property)) m.set(u.property, []);
        m.get(u.property).push({ ...u });
      }
      const out = [...m].map(([name, units]) => ({ name, units })).sort((a, b) => (!a.name) - (!b.name) || a.name.localeCompare(b.name));
      let i = this.query ? 0 : 1;
      for (const g of out) for (const u of g.units) u.i = i++;
      return out;
    },
    flat() { return [...(this.query ? [] : ['']), ...this.groups.flatMap(g => g.units.map(u => u.code))]; }
  },
  watch: {
    modelValue() { this.$nextTick(() => { const b = this.$refs.row?.querySelector('button.on'); b?.scrollIntoView?.({ inline: 'center', block: 'nearest', behavior: 'smooth' }); }); },
    units() { this.$nextTick(this.edges); },
    page(v) { document.documentElement.classList.toggle('ufs-lock', v); }
  },
  mounted() {
    this.$nextTick(this.edges);
    if (window.ResizeObserver) { this.ro = new ResizeObserver(() => this.edges()); if (this.$refs.row) this.ro.observe(this.$refs.row); }
    this.outside = e => { if (this.open && !this.page && !this.$refs.box?.contains(e.target)) this.close(); else if (this.typing && !this.open && !this.$refs.box?.contains(e.target)) this.typing = false; };
    document.addEventListener('pointerdown', this.outside);
  },
  beforeUnmount() { this.ro?.disconnect(); document.removeEventListener('pointerdown', this.outside); document.documentElement.classList.remove('ufs-lock'); },
  methods: {
    icon,
    // Pills: which sides still have hidden pills (the fade shows only there)
    edges() {
      const r = this.$refs.row;
      if (!r) { this.moreLeft = this.moreRight = false; return; }
      this.moreLeft = r.scrollLeft > 2;
      this.moreRight = r.scrollLeft + r.clientWidth < r.scrollWidth - 2;
    },
    choose(code) { this.$emit('update:modelValue', code); this.close(); this.$refs.input?.blur(); },
    close() { this.open = false; this.page = false; this.typing = false; this.query = ''; this.active = -1; },
    startTyping() { if (!this.typing) { this.typing = true; this.query = ''; } },
    // Tabbing away from the bar without picking: show the picked unit again
    left() { setTimeout(() => { if (!this.open && !this.$refs.box?.contains(document.activeElement)) { this.typing = false; this.query = ''; } }, 150); },
    type(v) { this.query = v; this.typing = true; this.open = this.page || !!v.trim(); this.active = this.open && v.trim() ? 0 : -1; },
    // The filter button: every unit, grouped by building. Phones get a full page with its own search box.
    toggleList() {
      if (this.open && !this.typing) return this.close();
      this.query = ''; this.typing = false; this.active = -1;
      this.page = window.matchMedia('(max-width: 640px)').matches;
      this.open = true;
      this.$nextTick(() => { if (this.page) this.$refs.pageInput?.focus(); else this.$refs.box?.querySelector('.ufs-opt.on')?.scrollIntoView({ block: 'nearest' }); });
    },
    key(e) {
      if (e.key === 'Escape') { if (this.open || this.typing) { e.preventDefault(); this.close(); this.$refs.input?.blur(); } return; }
      if (!this.open || !this.flat.length || (e.key === 'Enter' && e.target.tagName === 'BUTTON')) return;   // Enter on a button presses that button
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const n = this.flat.length;
        this.active = this.active < 0 ? (e.key === 'ArrowDown' ? 0 : n - 1) : (this.active + (e.key === 'ArrowDown' ? 1 : n - 1)) % n;
        this.$nextTick(() => document.querySelector(`#${this.uid} .ufs-opt.act`)?.scrollIntoView({ block: 'nearest' }));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        this.choose(this.flat[Math.max(0, this.active)]);
      }
    }
  }
};
</script>
