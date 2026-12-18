<template>
  <!-- Payments: grouped by month, a Statement and a Pay slip button for each unit. On a unit page it shows that unit only. Logic unchanged. -->
  <div class="stack lg">
    <div v-if="!unitId" class="page-head"><h1 class="hi">Payments</h1><p class="soft">Money Widebed has paid to you. A month shows here once it is paid.</p><LiveMark :style="{ marginTop: '8px', visibility: loading ? 'hidden' : null }" /></div>
    <Loader :loading="loading" :error="error" @retry="load">
      <template v-if="!unitId" #shapes>
        <div class="stack lg">
          <div class="card sk-hero" style="padding: 22px 24px">
            <p><i class="sk sk-t" style="width: 50%"></i></p>
            <div class="big"><i class="sk sk-t" style="width: 40%"></i></div>
            <p style="font-size: 14px"><i class="sk sk-t" style="width: 60%"></i></p>
          </div>
          <div v-for="n in 2" :key="n" class="card" style="overflow: hidden">
            <div style="padding: 16px 18px; display: flex; align-items: center; gap: 12px; background: var(--tint-2)"><span class="bubble sm sk"></span><div style="flex: 1"><b style="display: block; font-size: 16.5px"><i class="sk sk-t" style="width: 35%"></i></b><div class="soft small"><i class="sk sk-t" style="width: 55%"></i></div></div></div>
            <div class="pay-row"><div><b style="display: block"><i class="sk sk-t" style="width: 30%"></i></b><div class="soft small"><i class="sk sk-t" style="width: 50%"></i></div></div><div class="soft small"><i class="sk sk-t" style="width: 45%"></i></div><div class="btn-row"><div class="sk sk-btn"></div><div class="sk sk-btn"></div></div></div>
          </div>
        </div>
      </template>
      <div class="stack lg">
        <section v-if="!unitId && payments.length" class="hero" style="padding: 22px 24px">
          <p style="font-weight: 600">Paid to you in {{ year }} so far</p>
          <div class="big num">{{ rm(yearTotal) }}</div>
          <p style="font-size: 14px">{{ yearCount }} {{ yearCount === 1 ? 'payment' : 'payments' }}{{ lastPaid ? ` · last one on ${dmy(lastPaid)}` : '' }}</p>
        </section>
        <div v-if="!payments.length" class="card empty"><span class="bubble" v-html="icon('pay')"></span><b>No payments yet</b><span>A month shows here once Widebed has paid it.</span></div>
        <UnitFilterBar v-if="!unitId" :units="unitList" :noun="['payment', 'payments']" v-model="pick" />
        <section v-for="g in groups" :key="g.month + pick" class="card" style="overflow: hidden">
          <div style="padding: 16px 18px; display: flex; align-items: center; gap: 12px; background: var(--tint-2)">
            <span class="bubble sm green" v-html="icon('check', 20, 2.4)"></span>
            <div><b style="font-size: 16.5px">{{ monthName(g.month) }}</b><div class="soft small">{{ g.items.length }} {{ g.items.length === 1 ? 'payment' : 'payments' }}{{ g.date ? ` · paid on ${dmy(g.date)}` : '' }}</div></div>
            <b class="num" style="margin-left: auto; font-size: 19px">{{ rm(g.total) }}</b>
          </div>
          <div v-for="p in g.items" :key="p.id" class="pay-row">
            <div style="display: flex; align-items: center; gap: 10px">
              <div style="min-width: 0"><b>{{ p.unit }}</b><div class="soft small">{{ p.property }}<template v-if="p.arrangement"> · {{ p.arrangement }}</template></div></div>
              <b class="num" style="margin-left: auto; font-size: 16px">{{ rm(p.amount) }}</b>
            </div>
            <div class="soft small" v-if="p.ref || p.paidDate">{{ p.paidDate ? `Paid ${dmy(p.paidDate)}` : '' }}{{ p.ref && p.paidDate ? ' · ' : '' }}{{ p.ref ? `Bank ref. ${p.ref}` : '' }}</div>
            <div class="btn-row">
              <button v-if="p.hasPdf" class="btn light sm" :class="{ 'is-busy': busy[p.id] === 'pdf' }" :disabled="busy[p.id]" @click="statement(p)"><span v-if="busy[p.id] !== 'pdf'" v-html="icon('doc', 17)"></span>{{ busy[p.id] === 'pdf' ? 'Preparing…' : 'Statement' }}</button>
              <button class="btn line sm" :class="{ 'is-busy': busy[p.id] === 'slip' }" :disabled="busy[p.id]" @click="slips(p)"><span v-if="busy[p.id] !== 'slip'" v-html="icon('image', 17)"></span>{{ busy[p.id] === 'slip' ? 'Opening…' : 'Pay slip' }}</button>
            </div>
            <div v-if="p.files && p.files.length > 1" class="pills">
              <button v-for="(f, n) in p.files" :key="f.id" class="pill sm" type="button" :title="f.name" @click="view = { items: p.files, start: n }">{{ f.name }}</button>
            </div>
            <p v-if="p.files && !p.files.length" class="soft small">No pay slip file found.</p>
            <div v-if="p.err" class="err pop">{{ p.err }}</div>
          </div>
        </section>
      </div>
    </Loader>
    <Teleport to="body"><Transition name="sheet"><Viewer v-if="view" :items="view.items" :start="view.start" @close="view = null" /></Transition></Teleport>
  </div>
</template>
<script>
import { live } from '@/lib/live.js';
import Loader from '@/components/Loader.vue';
import LiveMark from '@/components/LiveMark.vue';
import UnitFilterBar from '@/components/UnitFilterBar.vue';
import Viewer from '@/components/Viewer.vue';
import { call, fileUrl } from '@/lib/api.js';
import { ownerDemo } from '@/lib/tour.js';
import { icon } from '@/lib/icons.js';
import { dmy, monthName, rm } from '@/lib/format.js';
import { buildStatementPdf, loadPdfKit } from '@/lib/statement-pdf.js';
export default {
  props: { unitId: { type: String, default: '' } },
  components: { Loader, LiveMark, Viewer, UnitFilterBar },
  data() { return { loading: true, error: '', payments: [], pick: '', view: null, busy: {}, dmy, monthName, rm }; },
  computed: {
    codes() { return [...new Set(this.payments.map(p => p.unit))].sort(); },
    // For the unit filter: building and how many payments each unit has
    unitList() { const m = new Map(); for (const p of this.payments) { const u = m.get(p.unit) || m.set(p.unit, { code: p.unit, property: p.property || '', count: 0 }).get(p.unit); u.count++; } return [...m.values()]; },
    shown() { return this.pick && this.codes.includes(this.pick) ? this.payments.filter(p => p.unit === this.pick) : this.payments; },
    groups() { const m = new Map(); for (const p of this.shown) { if (!m.has(p.month)) m.set(p.month, []); m.get(p.month).push(p); } return [...m].map(([month, items]) => ({ month, items, total: items.reduce((s, p) => s + (+p.amount || 0), 0), date: items.map(p => p.paidDate || '').sort().pop() })); },
    year() { return new Date(Date.now() + 8 * 3600e3).getUTCFullYear(); },
    thisYear() { return this.shown.filter(p => String(p.month).startsWith(String(this.year))); },
    yearTotal() { return this.thisYear.reduce((s, p) => s + (+p.amount || 0), 0); },
    yearCount() { return this.thisYear.length; },
    lastPaid() { return this.shown.map(p => p.paidDate || '').sort().pop(); }
  },
  mounted() {
    this.$watch(() => live.v, () => this.load(true));   // live data: redraw quietly when the PMS changed (lib/live.js)
    this.load(); },
  methods: {
    icon,
    async load(quiet = false) { if (!quiet) this.loading = true; this.error = ''; try { this.payments = (await call('payments', { unitId: this.unitId })).payments; } catch (e) { if (!quiet) this.error = e.message; } finally { this.loading = false; } },
    async statement(p) {
      if (ownerDemo()) return;
      p.err = ''; this.busy = { ...this.busy, [p.id]: 'pdf' };
      try {
        const { pdf } = await call('statement', { id: p.id });
        const X = await loadPdfKit();
        const bytes = await buildStatementPdf(X.lib, X.fontkit, X.fonts, pdf);
        const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
        this.view = { items: [{ name: `${p.unit} ${p.month} Owner Statement.pdf`, mimeType: 'application/pdf', url }], start: 0 };
      } catch (e) { p.err = e.message; }
      finally { this.busy = { ...this.busy, [p.id]: '' }; }
    },
    async slips(p) {
      if (ownerDemo()) return;
      p.err = ''; this.busy = { ...this.busy, [p.id]: 'slip' };
      try {
        const { files } = await call('slips', { id: p.id });
        p.files = await Promise.all(files.map(async f => ({ ...f, url: await fileUrl('slip', p.id, f.id) })));
        if (p.files.length) this.view = { items: p.files, start: 0 };   // open the first slip straight away
      } catch (e) { p.err = e.message; }
      finally { this.busy = { ...this.busy, [p.id]: '' }; }
    }
  }
};
</script>
<style scoped>
.pay-row { padding: 14px 18px 16px; display: grid; gap: 10px; border-top: 1px solid var(--line); }
@media (min-width: 900px) { .btn-row { grid-template-columns: max-content max-content; } }
</style>
