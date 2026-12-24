<template>
  <!-- Other bookings on this login (24 Dec 2026): which stay is on screen, and a sheet to change it. "hero" = inside My stay's
       coral card; without it, a white box under a page heading. Nothing shows for a login with one booking. -->
  <template v-if="list.length > 1">
    <button v-if="hero" type="button" class="sw-hero" @click="show">
      <b>{{ name(cur) }}</b><span>Switch stay ({{ list.length }})<i v-html="icon('chev', 18)"></i></span></button>
    <button v-else type="button" class="sw-box" @click="show">
      <span><b>{{ name(cur) }}</b><small>You have {{ list.length }} stays</small></span><i class="btn sm">Switch</i></button>
    <Teleport to="body"><Transition name="sheet">
      <div v-if="open" class="cd stays" role="dialog" aria-modal="true" aria-label="Your stays" @click.self="close" @keydown.esc="close">
        <div class="cd-card">
          <div class="cd-title">Your stays</div>
          <div class="opts">
            <button v-for="b in list" :key="b.id" type="button" class="opt" :class="{ on: b.id === current }" :aria-current="b.id === current ? 'true' : null" @click="choose(b)">
              <span><b>{{ name(b) }}</b><small>{{ dayShort(b.arrival) }} to {{ dayShort(b.departure) }} · {{ b.bookingNo }}</small></span>
              <span class="tag amber" v-if="owes[b.id]">{{ rm(owes[b.id]) }}</span>
              <span class="tag" :class="{ green: b.when === 'now' }" v-else>{{ { now: 'Now', next: 'Upcoming', past: 'Ended' }[b.when] }}</span>
            </button>
          </div>
          <button type="button" class="btn secondary" @click="close">Close</button>
        </div>
      </div>
    </Transition></Teleport>
  </template>
</template>

<script>
import { stay, getStay } from '@/lib/stay.js';
import { tcall, pickBooking } from '@/lib/tenant.js';
import { demoing } from '@/lib/tour.js';
import { icon } from '@/lib/icons.js';
import { dayShort, rm } from '@/lib/format.js';

export default {
  props: { hero: { type: Boolean, default: false } },
  data() { return { open: false, owes: {} }; },
  computed: {
    // Not during a tutorial: its stay is made up
    list() { return demoing() ? [] : stay.s?.linked?.bookings || []; },
    current() { return stay.s?.linked?.current || ''; },
    cur() { return this.list.find(b => b.id === this.current) || {}; }
  },
  created() { getStay().catch(() => {}); },   // the page itself shows any sign-in problem
  unmounted() { document.body.style.overflow = ''; },
  methods: {
    icon, dayShort, rm,
    name(b) { return [b.unit || b.bookingNo, b.property].filter(Boolean).join(' · '); },
    async show() {
      this.open = true; document.body.style.overflow = 'hidden';
      try { this.owes = Object.fromEntries(((await tcall('otherBills')).others || []).map(o => [o.id, o.toPay])); } catch { /* the list still works */ }
    },
    close() { this.open = false; document.body.style.overflow = ''; },
    choose(b) { this.close(); if (b.id !== this.current) pickBooking(b.id, b.bookingNo, this.$route.path); }
  }
};
</script>

<style scoped>
.sw-hero { display: block; width: 100%; border: 0; border-bottom: 1px solid #ffffff40; background: none; padding: 0 0 14px; color: #fff; font: inherit; text-align: left; cursor: pointer; }
.sw-hero b { display: block; font-size: 19px; }
.sw-hero span { display: flex; align-items: center; justify-content: space-between; margin-top: 10px; background: #00000030; border-radius: 12px; padding: 10px 14px; font-size: 14px; font-weight: 700; }
.sw-hero i { display: flex; transform: rotate(90deg); }
.sw-box { display: flex; align-items: center; gap: 10px; width: 100%; border: 0; border-radius: var(--r-btn); background: #fff; box-shadow: var(--shadow); padding: 10px 10px 10px 14px; color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
.sw-box > span { flex: 1; min-width: 0; display: grid; }
.sw-box small, .opt small { color: var(--mute); }
.sw-box i { font-style: normal; }
.opts { display: grid; gap: 10px; max-height: 60vh; overflow-y: auto; padding: 2px; }
.opt { display: flex; align-items: center; gap: 12px; width: 100%; border: 0; border-radius: 14px; background: #fff; box-shadow: 0 0 0 1.5px #eee3dd; padding: 12px 14px; color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
.opt.on { background: var(--tint-2); box-shadow: 0 0 0 2px var(--brand); }
.opt > span:first-child { flex: 1; min-width: 0; display: grid; }
/* Phones: the sheet comes up from the bottom edge and goes back down; wider screens keep the popups' usual small rise */
@media (max-width: 640px) {
  .stays.sheet-enter-active .cd-card { transition: transform .32s var(--ease); }
  .stays.sheet-leave-active .cd-card { transition: transform .2s var(--ease); }
  .stays.sheet-leave-active { transition-duration: .2s; }
  .stays.sheet-enter-from .cd-card, .stays.sheet-leave-to .cd-card { transform: translateY(100%); }
}
@media (prefers-reduced-motion: reduce) { .stays .cd-card { transition: none !important; } }
</style>
