<template>
  <div class="stack lg" @click.capture="holdLinks">
    <!-- One rent month on its own page (/t/rent/:key, 15 Dec 2026, Khairul; mockup G). Same layout as a utility bill's page:
         what is due, the charges, the payments, the RC receipts (made by the PMS when Accounting set a payment to Checked) and,
         for this month (and next month once its bill shows), the invoice (api/_rent.js; the PDF is drawn here, lib/invoice-pdf.js). -->
    <div class="step-head stack" style="gap: 8px">
      <router-link to="/t/bills" class="back"><span v-html="icon('chevl', 20)"></span>Bills</router-link>
      <div v-if="m"><span class="bl-k">Rental</span><h1 class="hi">{{ m.label }}<span class="of" v-if="last"> of {{ last }}</span></h1><p class="soft">{{ range(m.from, m.to) }} · {{ term }}</p></div>
    </div>
    <Loader :loading="loading && !demo" :error="demo ? '' : error" :count="3" :rows="3" @retry="load">
      <div v-if="m" class="stack">
        <section class="card pad sum">
          <div class="sum-top">
            <div><p class="soft">{{ m.state === 'paid' ? 'Paid in full' : m.paid > 0 ? 'Left to pay' : 'To pay' }}</p>
              <div class="amount num" :class="{ paid: m.state === 'paid' }">{{ rm(m.state === 'paid' ? m.due : m.left) }}</div></div>
            <span class="tag" :class="chip">{{ stateText }}</span>
          </div>
          <div class="mini">
            <div><small>Month total</small><b class="num">{{ rm(m.due) }}</b></div>
            <div><small>Paid</small><b class="num">{{ rm(m.paid) }}</b></div>
            <div><small>Due by</small><b>{{ long(m.from) }}</b></div>
          </div>
          <p class="soft small" v-if="m.carryIn > 0">{{ rm(m.carryIn) }} paid over an earlier month counts towards this month.</p>
          <p class="soft small" v-if="m.waiting > 0">We got your receipt for {{ rm(m.waiting) }}. Widebed is checking it; this month shows Paid once the money is confirmed.</p>
          <p class="err small" v-if="m.rejected">Your receipt for {{ rm(m.rejected.amount) }} was not accepted{{ m.rejected.reason ? ': ' + m.rejected.reason : '.' }}<br>Please pay again or send the correct receipt.</p>
          <!-- 15 Dec 2026 (mockup H): Pay and the invoice side by side in this card -->
          <div class="acts" v-if="m.canPay || m.invoice">
            <button type="button" class="btn" v-if="m.canPay" @click="!demo && $router.push({ path: '/t/bills', query: { payRent: m.key } })">Pay {{ rm(m.toPay) }}</button>
            <button type="button" class="btn line" data-tour="invoice" v-if="m.invoice" :disabled="busy === 'inv'" @click="openInvoice"><span v-html="icon('doc', 18)"></span>{{ busy === 'inv' ? 'Making…' : 'Invoice' }}</button>
          </div>
        </section>

        <section class="card pad">
          <b class="sec">Charges</b>
          <div class="ln" v-for="(l, i) in m.lines" :key="i">
            <span class="bubble sm" :class="l.kind" v-html="icon(lineIcon(l.kind), 20)"></span>
            <div><b>{{ l.label }}</b><span class="soft small">{{ l.kind === 'rent' ? range(m.from, m.to) : l.kind === 'deposit' ? 'Paid once' : m.label }}</span></div>
            <b class="num">{{ rm(l.amount) }}</b>
          </div>
          <div class="total"><b>Total</b><b class="num">{{ rm(m.due) }}</b></div>
        </section>

        <!-- 15 Dec 2026 (mockup H): each payment with its RC receipt inside it (no separate Receipts card) -->
        <section class="card pad" v-if="m.payments.length">
          <b class="sec">Payments</b>
          <div class="pay" v-for="(p, i) in m.payments" :key="i">
            <div class="p1"><b class="num">{{ rm(p.amount) }}</b><span class="tag sm" :class="p.status === 'Paid' ? 'green' : p.status === 'Rejected' ? 'coral' : 'amber'">{{ p.status }}</span></div>
            <div class="p2">{{ dmy(p.date) }}{{ p.mode ? ' · ' + p.mode : '' }}</div>
            <small class="pay-why" v-if="p.reason">{{ p.reason }}</small>
            <div class="rcpt" v-if="p.receipt">
              <span class="rc-badge">RC</span>
              <span class="rc-t"><b>{{ p.receipt.no }}</b> · {{ p.receipt.amount }}{{ p.months > 1 ? ` for ${p.months} months` : '' }}</span>
              <button type="button" class="link" :disabled="busy === p.receipt.no" @click="openReceipt(p.receipt.no)">{{ busy === p.receipt.no ? 'Opening…' : 'View' }}</button>
            </div>
            <div class="rcpt" v-if="p.proof">
              <span class="rc-badge clip" v-html="icon('clip', 15)"></span>
              <span class="rc-t"><b>Your proof of payment</b></span>
              <button type="button" class="link" :disabled="busy === p.proof" @click="openProof(p.proof)">{{ busy === p.proof ? 'Opening…' : 'View' }}</button>
            </div>
          </div>
        </section>
        <p class="soft small none" v-else>No payments yet.</p>
        <p class="err" v-if="pdfError" role="alert">{{ pdfError }}</p>
      </div>
    </Loader>
    <Teleport to="body"><Transition name="sheet"><Viewer v-if="view" :items="view.items" @close="closeView" /></Transition></Teleport>
  </div>
</template>

<script>
import Loader from '@/components/Loader.vue';
import Viewer from '@/components/Viewer.vue';
import { proofItems } from '@/lib/proof.js';
import { tcall } from '@/lib/tenant.js';
import { live } from '@/lib/live.js';
import { rm, dmy } from '@/lib/format.js';
import { icon } from '@/lib/icons.js';
import { demoing } from '@/lib/tour.js';
import { sampleBills, SAMPLE_RENT_PATH } from '@/data/sample-bills.js';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const isDay = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
const short = (d, withYear) => (isDay(d) ? `${+d.slice(8, 10)} ${MON[+d.slice(5, 7) - 1]}${withYear ? ' ' + d.slice(0, 4) : ''}` : '');

export default {
  components: { Loader, Viewer },
  data() { return { loading: true, error: '', real: null, realTerm: '', realLast: 0, view: null, busy: '', pdfError: '', rm, dmy }; },
  computed: {
    demo: () => demoing(),
    // The tutorial's sample month (/t/rent/sample) instead of a real one
    sample() { return this.demo ? sampleBills().rent : null; },
    m() { return this.sample ? this.sample.months[0] : this.real; },
    term() { return this.sample ? this.sample.term : this.realTerm; },
    last() { return this.sample ? 0 : this.realLast; },
    stateText() { const m = this.m; return { paid: 'Paid', checking: 'Being checked', late: 'Late', due: 'Due', upcoming: 'Not due yet' }[m.state] || ''; },
    chip() { return { paid: 'green', checking: 'amber', late: 'red' }[this.m.state] || 'coral'; }
  },
  watch: {
    // The tutorial ended on the sample month: there is nothing real to show here
    demo(on) { if (!on && this.$route.path === SAMPLE_RENT_PATH) this.$router.replace('/t/bills'); }
  },
  mounted() {
    this.load();
    this.$watch(() => live.at, () => this.quiet());
  },
  unmounted() { this.closeView(); },
  methods: {
    icon,
    range(a, b) { if (!isDay(a) || !isDay(b)) return short(a || b, true); return `${short(a, a.slice(0, 4) !== b.slice(0, 4))} – ${short(b, true)}`; },
    long(d) { return short(d, true); },
    lineIcon(k) { return { rent: 'door', deposit: 'shield', commission: 'user' }[k] || 'doc'; },
    apply(r) { this.real = r.month; this.realTerm = r.term; this.realLast = r.last; },
    holdLinks(e) { if (this.demo && e.target.closest('a')) e.preventDefault(); },
    async load() {
      if (this.$route.path === SAMPLE_RENT_PATH) {       // never asked of the server
        if (!this.demo) this.$router.replace('/t/bills');
        return;
      }
      this.loading = true; this.error = '';
      try { this.apply(await tcall('rentMonth', { key: this.$route.params.key })); }
      catch (e) { if (e.signedOut) return this.$router.replace({ path: '/t/login', query: { note: e.code || 'signin' } }); this.error = e.message; }
      finally { this.loading = false; }
    },
    async quiet() {
      if (this.loading || !this.real || this.busy) return;
      try { const r = await tcall('rentMonth', { key: this.$route.params.key }); if (JSON.stringify(r.month) !== JSON.stringify(this.real)) this.apply(r); }
      catch { /* signed out or offline: the next full load handles it */ }
    },
    // A PDF made here opens in the Viewer (Download saves it with its name)
    show(bytes, name) {
      this.closeView();
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      this.view = { url, items: [{ name, mimeType: 'application/pdf', url }] };
    },
    closeView() { if (this.view?.url) URL.revokeObjectURL(this.view.url); this.view = null; },
    async openProof(payId) {
      if (this.demo) return;
      this.busy = payId; this.pdfError = '';
      try { const items = proofItems((await tcall('proof', { payId })).files); this.closeView(); this.view = { items }; }
      catch (e) {
        if (e.signedOut) return this.$router.replace({ path: '/t/login', query: { note: e.code || 'signin' } });
        this.pdfError = `Your file could not be opened just now: ${e.message || e}`;
      } finally { this.busy = ''; }
    },
    async openInvoice() {
      if (this.demo) return;
      this.busy = 'inv'; this.pdfError = '';
      try {
        const [r, pdf] = await Promise.all([tcall('rentInvoice', { key: this.m.key }), import('@/lib/invoice-pdf.js')]);
        const bytes = await pdf.buildInvoicePdf(r.inv, { header: r.header, terms: r.terms, bank: r.bank, folio: r.folio, only: r.only });
        this.show(bytes, pdf.invoiceFileName(r.inv, r.folio, r.only));
      } catch (e) {
        if (e.signedOut) return this.$router.replace({ path: '/t/login', query: { note: e.code || 'signin' } });
        this.pdfError = `The invoice could not be made just now: ${e.message || e}`;
      } finally { this.busy = ''; }
    },
    async openReceipt(no) {
      if (this.demo) return;
      this.busy = no; this.pdfError = '';
      try {
        const [r, pdf] = await Promise.all([tcall('receipt', { no }), import('@/lib/receipt-pdf.js')]);
        this.show(await pdf.buildReceiptPdf(r.values), `Receipt ${no}.pdf`);
      } catch (e) {
        if (e.signedOut) return this.$router.replace({ path: '/t/login', query: { note: e.code || 'signin' } });
        this.pdfError = `The receipt could not be opened just now: ${e.message || e}`;
      } finally { this.busy = ''; }
    }
  }
};
</script>

<style scoped>
.of { font-weight: 600; color: var(--mute); font-size: .6em; }
.bl-k { font-size: 12px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: #6a45c2; }
.pay-why { display: block; margin-top: 2px; color: var(--bad); font-size: 12.5px; }
.sum { display: grid; gap: 14px; }
.sum-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.sum .amount { line-height: 1.15; color: var(--accent-ink); }
.sum .amount.paid { color: var(--ok); }
.sec { display: block; font-size: 16px; margin-bottom: 6px; }
.ln, .file { display: flex; align-items: center; gap: 12px; padding: 11px 0; border-top: 1px solid var(--line); }
.sec + .ln, .sec + .file { border-top: 0; }
.ln > div, .file > div { flex: 1; min-width: 0; display: grid; gap: 1px; }
.bubble.rent { background: #efe9fb; color: #6a45c2; }
.acts { display: flex; gap: 8px; }
.acts .btn { flex: 1; justify-content: center; }
.pay { padding: 12px 0; } .pay + .pay { border-top: 1px solid var(--line); }
.p1 { display: flex; justify-content: space-between; align-items: center; gap: 8px; } .p1 b { font-size: 15px; }
.p2 { margin-top: 3px; color: var(--mute); font-size: 13.5px; }
.rcpt { display: flex; align-items: center; gap: 10px; margin-top: 10px; padding: 9px 12px; border-radius: 12px; background: var(--bg); }
.rc-badge { font-size: 11px; font-weight: 800; color: var(--accent-ink); background: var(--tint); border-radius: 8px; padding: 4px 6px; }
.rc-badge.clip { display: inline-flex; padding: 3px 5px; }
.rc-t { flex: 1; min-width: 0; font-size: 13.5px; }
.link { border: 0; background: none; padding: 4px; color: var(--accent-ink); font: 700 14px var(--font); cursor: pointer; }
.none { text-align: center; margin: 0; }
.tag.red { background: var(--bad-bg); color: var(--bad); }
.tag.sm { padding: 2px 8px; font-size: 11.5px; }
.back { justify-self: start; }
</style>
