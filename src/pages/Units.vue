<template>
  <div class="stack lg">
    <div class="page-head"><h1 class="hi">My units</h1>
      <!-- The line keeps its place while loading, so nothing below is pushed down -->
      <p class="soft" v-if="loading || units.length"><template v-if="units.length">{{ units.length }} {{ units.length === 1 ? 'unit' : 'units' }} in {{ groups.length }} {{ groups.length === 1 ? 'building' : 'buildings' }}. Tap one to see more.</template><template v-else>&nbsp;</template></p></div>
    <Loader :loading="loading" :error="error" @retry="load">
      <template #shapes>
        <div class="stack">
          <div class="glass-head"><span class="bubble sk"></span><div style="flex: 1"><h2 style="font-size: 20px"><i class="sk sk-t" style="width: 45%"></i></h2><p class="soft small"><i class="sk sk-t" style="width: 65%"></i></p></div></div>
          <div class="grid-cards">
            <div v-for="n in 2" :key="n" class="card" style="overflow: hidden">
              <div class="sk sk-ph"></div>
              <div style="padding: 16px 18px 0"><b style="display: block; font-size: 19px"><i class="sk sk-t" style="width: 40%"></i></b><div class="soft small"><i class="sk sk-t" style="width: 30%"></i></div></div>
              <div style="padding: 8px 18px 0"><div v-for="r in 3" :key="r" class="kv"><span style="flex: 1"><i class="sk sk-t" style="width: 55%"></i></span><span style="flex: 1; text-align: right"><i class="sk sk-t" style="width: 40%"></i></span></div></div>
              <div style="margin: 6px 18px 0; padding: 13px 0 16px; border-top: 1px solid var(--line); font-size: 14.5px"><i class="sk sk-t" style="width: 60%"></i></div>
            </div>
          </div>
        </div>
      </template>
      <div v-if="!units.length" class="card empty"><span class="bubble" v-html="icon('building')"></span><b>No units yet</b><span>No units are linked to your account yet. Please contact Widebed.</span></div>
      <section v-for="g in groups" :key="g.key" class="stack">
        <div class="glass-head">
          <span class="bubble" v-html="icon('building', 24)"></span>
          <div style="min-width: 0"><h2 style="font-size: 20px; font-weight: 800">{{ g.property || 'Building' }}</h2>
            <p class="soft small" v-if="g.addr" style="display: flex; gap: 6px; align-items: center"><span v-html="icon('pin', 16)"></span>{{ g.addr }}</p></div>
        </div>
        <div class="grid-cards">
          <router-link v-for="u in g.units" :key="u.id" :to="`/units/${u.id}`" class="card hov" style="overflow: hidden; display: flex; flex-direction: column; color: var(--ink)">
            <PropertyPhoto :unit="u"><span class="tag" :class="u.occupied ? 'green' : ''" v-if="u.occupied != null">{{ u.occupied ? 'Guest staying' : 'Empty right now' }}</span></PropertyPhoto>
            <div style="padding: 16px 18px 0"><b style="font-size: 19px">{{ u.code }}</b><div class="soft small">{{ u.details.type || u.property }}</div></div>
            <div class="facts" style="padding: 12px 18px 0" v-if="facts(u).length"><span v-for="f in facts(u)" :key="f">{{ f }}</span></div>
            <div style="padding: 8px 18px 6px">
              <div class="kv" v-if="u.feePct != null"><span>Service fee</span><span>{{ pct(u.feePct) }}</span></div>
              <div class="kv" v-if="u.arrangement"><span>Rented as</span><span>{{ u.arrangement }}</span></div>
              <div class="kv" v-if="u.owner_since"><span>Yours since</span><span>{{ dmy(u.owner_since) }}</span></div>
            </div>
            <!-- margin-top auto: the date line stays at the bottom, so cards with fewer details still line up -->
            <div style="margin: auto 18px 0; padding: 13px 0 16px; border-top: 1px solid var(--line); display: flex; gap: 10px; align-items: center; font-size: 14.5px">
              <span v-html="icon('cal', 19)" style="color: var(--brand)"></span><span>{{ nextLine(u) }}</span><span v-html="icon('chev', 18)" style="margin-left: auto; color: var(--accent)"></span>
            </div>
          </router-link>
        </div>
      </section>
    </Loader>
  </div>
</template>
<script>
import { live } from '@/lib/live.js';
import Loader from '@/components/Loader.vue';
import PropertyPhoto from '@/components/PropertyPhoto.vue';
import { call } from '@/lib/api.js';
import { getOverview } from '@/lib/overview.js';
import { preloadPhotos } from '@/lib/photos.js';
import { icon } from '@/lib/icons.js';
import { dmy, pct, cleanAddress, dayShort } from '@/lib/format.js';
import { unitFacts } from '@/lib/units.js';
export default {
  components: { Loader, PropertyPhoto },
  data() { return { loading: true, error: '', units: [], stays: [], today: '' }; },
  computed: {
    // One heading per building (name + address shown once), its units underneath
    groups() {
      const m = new Map();
      for (const u of this.units) { const addr = cleanAddress([u.propertyInfo.address, u.propertyInfo.city, u.propertyInfo.state]), key = u.property + '|' + addr; if (!m.has(key)) m.set(key, { key, property: u.property, addr, units: [] }); m.get(key).units.push(u); }
      return [...m.values()];
    }
  },
  mounted() {
    this.$watch(() => live.v, () => this.load(true));   // live data: redraw quietly when the PMS changed (lib/live.js)
    this.load(); },
  methods: {
    icon, dmy, pct, facts: unitFacts,
    nextLine(u) {
      const mine = this.stays.filter(s => s.unit === u.code);
      const now = mine.find(s => s.arrival <= this.today && s.departure > this.today);
      if (now) return now.nights >= 60 ? `Rented until ${dmy(now.departure)}` : `Guest leaves ${dayShort(now.departure, true)}`;
      const next = mine.filter(s => s.arrival > this.today).sort((a, b) => a.arrival.localeCompare(b.arrival))[0];
      return next ? `Next guest arrives ${dayShort(next.arrival)}` : 'No upcoming bookings yet';
    },
    async load(quiet = false) {
      if (!quiet) this.loading = true; this.error = '';
      try {
        const [o, st] = await Promise.all([getOverview(), call('stays').catch(() => null)]);
        if (!quiet) await preloadPhotos(o.units);   // cards and photos appear together
        this.units = o.units; this.stays = st?.stays || []; this.today = st?.today || '';
      } catch (e) { if (!quiet) this.error = e.message; } finally { this.loading = false; }
    }
  }
};
</script>
