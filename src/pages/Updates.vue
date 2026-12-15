<template>
  <!-- Updates (the bell): payments, repairs and your stay requests, newest first. Built from data the portal already loads. -->
  <div class="stack lg" style="max-width: 760px">
    <div class="page-head"><h1 class="hi">Updates</h1><p class="soft">News about your units, newest first.</p></div>
    <Loader :loading="loading" :error="error" :count="2" :rows="3" @retry="load">
      <div v-if="!items.length" class="card empty"><span class="bubble green" v-html="icon('check')"></span><b>No updates yet</b><span>Payments, repairs and your stay requests will show here.</span></div>
      <div v-for="g in groups" :key="g.label" class="up-group">
        <section class="card" style="overflow: hidden">
          <b class="up-when">{{ g.label }}</b>
          <router-link v-for="(n, i) in g.items" :key="i" :to="n.to" class="item" :style="n.isNew ? 'background: #fffaf8' : ''">
            <span class="bubble sm" :class="n.tone" v-html="icon(n.icon, 20)"></span>
            <div style="flex: 1; min-width: 0"><b style="display: block">{{ n.title }}</b><span class="soft small">{{ n.sub }}</span></div>
            <div style="display: grid; justify-items: end; gap: 6px"><span class="soft small" style="white-space: nowrap">{{ dmy(n.date) }}</span><i v-if="n.isNew" style="width: 9px; height: 9px; border-radius: 50%; background: var(--brand)" aria-label="New"></i></div>
          </router-link>
        </section>
      </div>
    </Loader>
  </div>
</template>

<script>
import { live } from '@/lib/live.js';
import Loader from '@/components/Loader.vue';
import { call } from '@/lib/api.js';
import { buildUpdates, markSeen, lastSeen } from '@/lib/updates.js';
import { icon } from '@/lib/icons.js';
import { dmy } from '@/lib/format.js';

const ok = p => p.catch(() => null);
export default {
  components: { Loader },
  data() { return { loading: true, error: '', items: [], today: '' }; },
  computed: {
    groups() {
      const week = new Date(Date.parse(this.today + 'T00:00:00Z') - 7 * 864e5).toISOString().slice(0, 10);
      const g = [{ label: 'Today', items: [] }, { label: 'This week', items: [] }, { label: 'Earlier', items: [] }];
      for (const x of this.items) (x.date >= this.today ? g[0] : x.date >= week ? g[1] : g[2]).items.push(x);
      return g.filter(x => x.items.length);
    }
  },
  mounted() {
    this.$watch(() => live.v, () => this.load(true));   // live data: redraw quietly when the PMS changed (lib/live.js)
    this.load(); },
  methods: {
    icon, dmy,
    async load(quiet = false) {
      if (!quiet) this.loading = true; this.error = '';
      this.today = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
      try {
        const [pa, tk, rq] = await Promise.all([call('payments'), ok(call('tickets')), ok(call('bookingRequests'))]);
        const seen = lastSeen();
        const items = buildUpdates({ payments: pa.payments, tickets: tk?.tickets || [], requests: rq?.requests || [] });
        this.items = items.map(x => ({ ...x, isNew: x.date > seen }));
        markSeen(items);
      } catch (e) { if (!quiet) this.error = e.message; } finally { this.loading = false; }
    }
  }
};
</script>

<style scoped>
.up-group + .up-group { margin-top: 18px; }
/* The date group label sits at the top of its card: dark orange on white reads well, wherever the card is over the photo */
.up-when { display: block; padding: 14px 16px 4px; font-size: 13.5px; font-weight: 800; color: #c8431f; }
</style>
