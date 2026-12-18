<template>
  <!-- Tutorial guide (18 Dec 2026): /t/tutorials (tenant) and /tutorials (owner). Each tutorial plays on the real page. -->
  <div class="stack lg">
    <div class="step-head stack" style="gap: 8px">
      <router-link :to="tenantSide ? '/t/help' : '/profile'" class="back"><span v-html="icon('chevl', 20)"></span>{{ tenantSide ? 'Help' : 'My account' }}</router-link>
      <div><h1 class="hi">{{ UI.title }}</h1><p class="soft">{{ UI.intro }}</p></div>
    </div>
    <section class="card pad sum">
      <svg width="60" height="60" viewBox="0 0 64 64" role="img" :aria-label="`${done} of ${cards.length} tutorials done`">
        <circle cx="32" cy="32" r="26" fill="none" stroke="#f1e9e4" stroke-width="7" />
        <circle v-if="done" cx="32" cy="32" r="26" fill="none" stroke="var(--brand)" stroke-width="7" stroke-linecap="round" :stroke-dasharray="`${163.4 * done / cards.length} 200`" transform="rotate(-90 32 32)" />
        <text x="32" y="37" text-anchor="middle" font-size="14" font-weight="700">{{ done }}/{{ cards.length }}</text>
      </svg>
      <div><b>{{ done }} of {{ cards.length }} tutorials done</b><div class="soft small">{{ going ? going + ' in progress' : done === cards.length ? 'All done' : done ? 'Carry on any time' : 'Start with “Find your way around”' }}</div></div>
    </section>
    <div class="grid-cards">
      <article v-for="c in cards" :key="c.t.id" class="card tc">
        <div class="row1"><span class="bubble sm" v-html="icon(c.t.icon, 20)"></span><div><b>{{ c.t.title }}</b><div class="soft small">{{ c.t.minutes }} min · {{ c.s.total }} steps</div></div></div>
        <div class="row2">
          <span class="tag" :class="{ green: c.s.status === 'done', coral: c.s.status === 'progress' }">{{ c.s.status === 'done' ? 'Done' : c.s.status === 'progress' ? `Step ${c.s.step + 1} of ${c.s.total}` : 'Not started' }}</span>
          <button type="button" class="btn sm" :class="{ line: c.s.status === 'done' }" @click="startTour(c.t.id)">{{ c.s.status === 'done' ? 'Repeat' : c.s.status === 'progress' ? 'Continue' : 'Start' }}</button>
        </div>
      </article>
    </div>
  </div>
</template>
<script>
import { TUTORIALS, UI } from '@/data/tutorials.js';
import { statusOf } from '@/lib/tutorials.js';
import { tour, startTour } from '@/lib/tour.js';
import { icon } from '@/lib/icons.js';
export default {
  data: () => ({ UI, tour }),
  computed: {
    tenantSide() { return !!this.$route.meta.tenant; },
    cards() { const side = this.tenantSide ? 'tenant' : 'owner'; return TUTORIALS.filter(t => t.side === side).map(t => ({ t, s: statusOf(this.tour.progress[t.id], t) })); },
    done() { return this.cards.filter(c => c.s.status === 'done').length; },
    going() { return this.cards.filter(c => c.s.status === 'progress').length; }
  },
  methods: { icon, startTour }
};
</script>
<style scoped>
.sum { display: flex; gap: 14px; align-items: center; }
.tc { padding: 14px; display: grid; gap: 12px; align-content: space-between; }
.row1 { display: flex; gap: 12px; }
.row2 { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
.back { justify-self: start; }
</style>
