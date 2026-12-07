<template>
  <!-- Owner home (Dec 2026 redesign): what was paid, four shortcuts and what is happening now. Uses only data the portal already had. -->
  <div class="stack lg">
    <!-- The button sits on the header's bottom row, under the avatar, so it lines up with the cards' right edge (home-head) -->
    <div class="page-head home-head" style="display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; flex-wrap: wrap">
      <div><p class="soft">{{ hello }},</p><h1 class="hi">{{ name }}</h1><LiveMark :style="{ marginTop: '8px', visibility: loading ? 'hidden' : null }" /></div>
      <router-link :to="{ path: '/stays', query: { book: 1 } }" class="btn wide-only"><span v-html="icon('plus', 20)"></span>Book my own unit</router-link>
    </div>
    <Loader :loading="loading" :error="error" @retry="load">
      <template #shapes>
        <div class="stack lg">
          <div class="home-top">
            <div class="card sk-hero">
              <p><i class="sk sk-t" style="width: 55%"></i></p>
              <div class="big"><i class="sk sk-t" style="width: 45%"></i></div>
              <p style="font-size: 14px"><i class="sk sk-t" style="width: 60%"></i></p>
              <div class="sk sk-btn"></div>
            </div>
            <div class="tiles four">
              <div v-for="n in 4" :key="n" class="card tile"><span class="bubble sk"></span><div><b><i class="sk sk-t" style="width: 65%"></i></b><span class="soft"><i class="sk sk-t" style="width: 85%"></i></span><span class="soft" v-if="n < 3"><i class="sk sk-t" style="width: 55%"></i></span></div></div>
            </div>
          </div>
          <div class="home-bottom">
            <div v-for="c in 2" :key="c" class="card" :class="{ 'wide-only': c === 2 }">
              <div class="card-h"><h2 class="title" style="flex: 1"><i class="sk sk-t" style="width: 40%"></i></h2></div>
              <div v-for="n in 3" :key="n" class="item"><span class="bubble sm sk"></span><div style="flex: 1"><b style="display: block"><i class="sk sk-t" style="width: 65%"></i></b><span class="soft small"><i class="sk sk-t" style="width: 40%"></i></span></div></div>
            </div>
          </div>
        </div>
      </template>
      <div class="stack lg">
        <div class="home-top">
          <section class="hero" v-if="paid">
            <p style="font-weight: 600">Paid to you for {{ monthName(paid.month) }}</p>
            <div class="big num">{{ rm(paid.total) }}</div>
            <p style="font-size: 14px">In your bank since {{ dayShort(paid.date, true) }}</p>
            <router-link to="/payments" class="btn white sm"><span v-html="icon('doc', 18)"></span>See my statements</router-link>
          </section>
          <section class="hero" v-else>
            <p style="font-weight: 600">Welcome to Widebed</p>
            <div class="big" style="font-size: 24px">Your payments will show here</div>
            <p style="font-size: 14px">A month appears once Widebed has paid it.</p>
          </section>
          <div class="tiles" :class="{ four: true }">
            <router-link v-for="t in tiles" :key="t.to" :to="t.to" class="card tile"><span class="bubble" v-html="icon(t.icon)"></span><div><b>{{ t.title }}</b><span class="soft">{{ t.sub }}</span><span class="soft" v-if="t.sub2">{{ t.sub2 }}</span></div></router-link>
          </div>
        </div>
        <div class="home-bottom">
          <section class="card" style="overflow: hidden">
            <div class="card-h"><h2 class="title">Happening now</h2></div>
            <router-link v-for="(n, i) in now" :key="i" :to="n.to" class="item"><span class="bubble sm" :class="n.tone" v-html="icon(n.icon, 20)"></span><div style="min-width: 0"><b style="display: block">{{ n.title }}</b><span class="soft small">{{ n.sub }}</span></div><span class="chev" v-html="icon('chev', 20)"></span></router-link>
            <div v-if="!now.length" class="item"><span class="bubble sm green" v-html="icon('check', 20)"></span><div><b style="display: block">All quiet</b><span class="soft small">Nothing needs your attention right now.</span></div></div>
          </section>
          <section class="card wide-only" style="overflow: hidden">
            <div class="card-h"><h2 class="title">My units</h2><router-link to="/units" style="font-weight: 700">See all</router-link></div>
            <router-link v-for="u in units" :key="u.id" :to="`/units/${u.id}`" class="item"><span class="bubble sm" v-html="icon('home', 20)"></span><div style="min-width: 0"><b style="display: block">{{ u.code }}</b><span class="soft small">{{ u.property }}</span></div>
              <span class="tag" :class="u.occupied ? 'green' : ''" style="margin-left: auto">{{ u.occupied ? 'Guest staying' : u.occupied === false ? 'Empty right now' : '' }}</span></router-link>
          </section>
        </div>
        <router-link :to="{ path: '/stays', query: { book: 1 } }" class="btn block phone-only"><span v-html="icon('plus', 20)"></span>Book my own unit</router-link>
      </div>
    </Loader>
  </div>
</template>

<script>
import { live } from '@/lib/live.js';
import Loader from '@/components/Loader.vue';
import LiveMark from '@/components/LiveMark.vue';
import { call } from '@/lib/api.js';
import { getOverview } from '@/lib/overview.js';
import { buildUpdates, noteUpdates } from '@/lib/updates.js';
import { icon } from '@/lib/icons.js';
import { rm, monthName, dayShort, greeting } from '@/lib/format.js';

const ok = p => p.catch(() => null);   // one missing part does not stop the page
export default {
  components: { Loader, LiveMark },
  data() { return { loading: true, error: '', profile: null, units: [], stays: [], today: '', payments: [], tickets: [], requests: [], hello: greeting() }; },
  computed: {
    name() { return this.profile?.name || 'Welcome'; },
    paid() {
      if (!this.payments.length) return null;
      const month = [...this.payments].sort((a, b) => b.month.localeCompare(a.month))[0].month;
      const items = this.payments.filter(p => p.month === month);
      return { month, total: items.reduce((s, p) => s + (+p.amount || 0), 0), date: items.map(p => p.paidDate || '').sort().pop() };
    },
    upcoming() { return this.stays.filter(s => s.arrival > this.today).sort((a, b) => a.arrival.localeCompare(b.arrival)); },
    staying() { return this.stays.filter(s => s.arrival <= this.today && s.departure > this.today); },
    open() { return this.tickets.filter(t => t.status !== 'Completed' && t.status !== 'Cancelled'); },
    tiles() {
      const n = this.units.length, guests = this.units.filter(u => u.occupied).length, next = this.upcoming[0];
      return [
        { to: '/units', icon: 'building', title: 'My units', sub: `${n} ${n === 1 ? 'unit' : 'units'}`, sub2: guests ? `${guests} with ${guests === 1 ? 'a guest' : 'guests'}` : '' },
        { to: '/stays', icon: 'cal', title: 'Bookings', sub: next ? 'Next guest arrives' : 'No new bookings yet', sub2: next ? dayShort(next.arrival, true) : '' },
        { to: '/payments', icon: 'pay', title: 'Payments', sub: this.paid ? `${monthName(this.paid.month)} is paid` : 'No payments yet' },
        { to: '/maintenance', icon: 'wrench', title: 'Repairs', sub: this.open.length ? `${this.open.length} being looked after` : 'Nothing to fix' }
      ];
    },
    now() {
      // Repairs being worked on and a waiting stay request come first, so a full list of guests never pushes them out (5 rows at most)
      const out = [];
      const fixing = [...this.open].sort((a, b) => (b.status === 'In progress') - (a.status === 'In progress'));
      for (const t of fixing.slice(0, 2)) out.push({ icon: 'wrench', tone: 'amber', title: t.status === 'In progress' ? `We are fixing: ${t.title}` : `Repair reported: ${t.title}`, sub: t.date ? `${t.unit} · reported ${dayShort(t.date, true)}` : t.unit, to: `/maintenance/${t.id}` });
      for (const r of this.requests.filter(x => x.status === 'pending').slice(0, 1)) out.push({ icon: 'clock', tone: 'amber', title: 'Your stay request is being checked', sub: `${r.unit} · ${dayShort(r.arrival)} to ${dayShort(r.departure)}`, to: '/stays' });
      for (const s of this.staying) out.push({ icon: 'bed', tone: 'green', title: `A guest is staying in ${s.unit}`, sub: `Leaves on ${dayShort(s.departure, true)}`, to: '/stays' });
      const next = this.upcoming[0];
      if (next) out.push({ icon: 'cal', tone: '', title: `Next guest arrives ${dayShort(next.arrival, true)}`, sub: `${next.unit} · ${next.nights} ${next.nights === 1 ? 'night' : 'nights'}`, to: '/stays' });
      return out.slice(0, 5);
    }
  },
  mounted() {
    this.$watch(() => live.v, () => this.load(true));   // live data: redraw quietly when the PMS changed (lib/live.js)
    this.load(); },
  methods: {
    icon, rm, monthName, dayShort,
    async load(quiet = false) {
      if (!quiet) this.loading = true; this.error = '';
      try {
        const [o, st, pa, tk, rq] = await Promise.all([getOverview(), ok(call('stays')), ok(call('payments')), ok(call('tickets')), ok(call('bookingRequests'))]);
        this.profile = o.profile; this.units = o.units;
        this.stays = st?.stays || []; this.today = st?.today || new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
        this.payments = pa?.payments || []; this.tickets = tk?.tickets || []; this.requests = rq?.requests || [];
        noteUpdates(buildUpdates({ payments: this.payments, tickets: this.tickets, requests: this.requests }));
      } catch (e) { if (!quiet) this.error = e.message; } finally { this.loading = false; }
    }
  }
};
</script>

<style scoped>
.home-top { display: grid; gap: 16px; }
@media (min-width: 1024px) { .home-top { grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); gap: 20px; align-items: stretch; } }
.home-bottom { display: grid; gap: 16px; align-items: start; }
@media (min-width: 1024px) { .home-bottom { grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); gap: 20px; } }
.wide-only { display: none; }
@media (min-width: 1024px) { .wide-only { display: inline-flex; } section.wide-only, div.wide-only { display: block; } .phone-only { display: none; } }
.shell .page > .stack > .page-head.home-head { padding-right: 0; }
</style>
