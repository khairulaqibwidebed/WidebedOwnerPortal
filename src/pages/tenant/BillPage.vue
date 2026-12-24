<template>
  <div class="stack lg">
    <!-- One utility bill on its own page (/t/bills/:id, 7 Dec 2026): the lines, what was paid, and the files Operations attached
         to the bill in the PMS (opened through signed /api/file?k=bill links; api/_bills.js billDetail). -->
    <div class="step-head stack" style="gap: 8px">
      <router-link to="/t/bills" class="back"><span v-html="icon('chevl', 20)"></span>Bills</router-link>
      <div v-if="b"><h1 class="hi">{{ periodOf(b) }}</h1><p class="soft">{{ b.lines.map(l => l.label).join(', ') }}</p></div>
    </div>
    <Loader :loading="loading" :error="error" :count="3" :rows="3" @retry="load">
      <div v-if="b" class="stack">
        <section class="card pad sum">
          <div class="sum-top">
            <div><p class="soft">{{ b.status === 'paid' ? 'Paid in full' : b.status === 'partly' ? 'Left to pay' : 'Total' }}</p>
              <div class="amount num">{{ rm(b.status === 'partly' ? b.left : b.total) }}</div></div>
            <span class="tag" :class="chipOf(b)">{{ statusText(b) }}</span>
          </div>
          <div class="mini">
            <div><small>Bill total</small><b class="num">{{ rm(b.total) }}</b></div>
            <div><small>Paid</small><b class="num">{{ rm(b.paid) }}</b></div>
            <div v-if="issued"><small>Issued</small><b>{{ issued }}</b></div>
            <div><small>Attachments</small><b>{{ b.files.length || 'None' }}</b></div>
          </div>
          <p class="soft small" v-if="b.waiting > 0">We got your receipt for {{ rm(b.waiting) }}. Widebed is checking it; the bill shows Paid once the money is confirmed.</p>
          <p class="err small" v-if="b.rejected">Your receipt for {{ rm(b.rejected.amount) }} was not accepted{{ b.rejected.reason ? ': ' + b.rejected.reason : '.' }}<br>Please pay again or send the correct receipt.</p>
          <button type="button" class="btn block" v-if="b.canPay" @click="$router.push({ path: '/t/bills', query: { pay: b.id } })"><span v-html="icon('pay', 20)"></span>Pay {{ rm(b.left - b.waiting) }}</button>
        </section>

        <section class="card pad">
          <b class="sec">Charges</b>
          <div class="ln" v-for="(l, i) in b.lines" :key="i">
            <span class="bubble sm" :class="kindTone(l.kind)" v-html="icon(kindIcon(l.kind), 20)"></span>
            <div><b>{{ l.label }}</b><span class="soft small">{{ range(l.from, l.to) }}{{ days(l.from, l.to) ? ` · ${days(l.from, l.to)} days` : '' }}</span></div>
            <b class="num">{{ rm(l.amount) }}</b>
          </div>
          <div class="total"><b>Total</b><b class="num">{{ rm(b.total) }}</b></div>
        </section>

        <section class="card pad">
          <b class="sec">Attachments</b>
          <p class="err" v-if="b.filesError">{{ b.filesError }}</p>
          <p class="soft" v-else-if="!b.files.length">No files attached to this bill yet.</p>
          <div class="pics" v-if="pics.length">
            <button type="button" v-for="f in pics" :key="f.id" class="pic" :aria-label="'View ' + f.name" @click="show(f)"><img :src="f.url + '&w=600'" :alt="f.name" loading="lazy" /></button>
          </div>
          <div class="file" v-for="f in docs" :key="f.id">
            <span class="bubble sm" v-html="icon('doc', 20)"></span>
            <div><b>{{ f.name }}</b><span class="soft small">{{ typeOf(f) }}{{ f.size ? ' · ' + sizeOf(f.size) : '' }}</span></div>
            <button type="button" class="btn line sm" v-if="viewable(f)" @click="show(f)">View</button>
            <a class="icon-btn" :href="f.url + '&dl=1'" :aria-label="'Download ' + f.name" title="Download" v-html="icon('download', 18)"></a>
          </div>
        </section>

        <!-- 15 Dec 2026: the RC receipts the PMS made when Accounting checked the payments -->
        <section class="card pad" v-if="b.receipts && b.receipts.length">
          <b class="sec">Receipts</b>
          <div class="file" v-for="r in b.receipts" :key="r.no">
            <span class="bubble sm rc">RC</span>
            <div><b>{{ r.no }}</b><span class="soft small">{{ r.amount }}{{ r.date ? ' · paid ' + r.date : '' }}</span></div>
            <button type="button" class="btn line sm" :disabled="busy === r.no" @click="openReceipt(r.no)">{{ busy === r.no ? 'Opening…' : 'View' }}</button>
          </div>
          <p class="err small" v-if="pdfError">{{ pdfError }}</p>
        </section>

        <section class="card pad" v-if="b.payments.length">
          <b class="sec">Payments</b>
          <template v-for="(p, i) in b.payments" :key="i">
            <div class="kv"><span>{{ dmy(p.date) }}{{ p.mode ? ' · ' + p.mode : '' }}<span class="tag sm" :class="p.status === 'Paid' ? 'green' : p.status === 'Rejected' ? 'coral' : 'amber'">{{ p.status }}</span><small class="pay-why" v-if="p.reason">{{ p.reason }}</small></span><span class="num">{{ rm(p.amount) }}</span></div>
            <div class="rcpt" v-if="p.proof">
              <span class="rc-badge clip" v-html="icon('clip', 15)"></span>
              <span class="rc-t"><b>Your proof of payment</b></span>
              <button type="button" class="link" :disabled="busy === p.proof" @click="openProof(p.proof)">{{ busy === p.proof ? 'Opening…' : 'View' }}</button>
            </div>
          </template>
          <p class="err small" v-if="pdfError && !(b.receipts && b.receipts.length)">{{ pdfError }}</p>
        </section>
      </div>
    </Loader>
    <!-- Pictures and PDFs open on top of this page (components/Viewer.vue), never in a new tab -->
    <Teleport to="body"><Transition name="sheet"><Viewer v-if="view" :items="view.items" :start="view.start" @close="view = null" /></Transition></Teleport>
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

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const isDay = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
const short = (d, withYear) => (isDay(d) ? `${+d.slice(8, 10)} ${MON[+d.slice(5, 7) - 1]}${withYear ? ' ' + d.slice(0, 4) : ''}` : '');

export default {
  components: { Loader, Viewer },
  data() { return { loading: true, error: '', b: null, view: null, busy: '', pdfError: '', rm, dmy }; },
  computed: {
    pics() { return (this.b?.files || []).filter(f => /^image\//.test(f.mimeType)); },
    docs() { return (this.b?.files || []).filter(f => !/^image\//.test(f.mimeType)); },
    issued() { const t = this.b?.lodgedAt; return t ? dmy(String(t).slice(0, 10)) : ''; }
  },
  mounted() {
    this.load();
    this.$watch(() => live.at, () => this.quiet());
  },
  methods: {
    icon,
    range(a, b) { if (!isDay(a) || !isDay(b)) return short(a || b, true) || 'No dates'; return `${short(a, a.slice(0, 4) !== b.slice(0, 4))} – ${short(b, true)}`; },
    days(a, b) { return isDay(a) && isDay(b) ? Math.round((Date.parse(b) - Date.parse(a)) / 864e5) + 1 : 0; },
    periodOf(b) { const f = b.lines.map(l => l.from).filter(isDay).sort()[0], t = b.lines.map(l => l.to).filter(isDay).sort().slice(-1)[0]; return f && t ? this.range(f, t) : 'Utility bill'; },
    statusText(b) { return b.status === 'paid' ? 'Paid' : b.waiting > 0 && !b.canPay ? 'Being checked' : b.status === 'partly' ? 'Partly paid' : 'Unpaid'; },
    chipOf(b) { return b.status === 'paid' ? 'green' : b.waiting > 0 && !b.canPay ? 'amber' : 'coral'; },
    kindIcon(k) { return { electricity: 'bolt', water: 'drop', sewerage: 'drop', internet: 'wifi' }[k] || 'doc'; },
    kindTone(k) { return { electricity: 'amber', internet: 'green' }[k] || ''; },
    // Pictures come as a 1600 px WebP copy (api/file.js), Download gives the original; PDFs show as they are
    viewable(f) { return /^image\//.test(f.mimeType) || f.mimeType === 'application/pdf'; },
    show(f) {
      const list = this.b.files.filter(this.viewable);
      const items = list.map(x => ({ name: x.name, mimeType: x.mimeType, url: /^image\//.test(x.mimeType) ? x.url + '&w=1600' : x.url, download: x.url + '&dl=1' }));
      this.view = { items, start: Math.max(0, list.findIndex(x => x.id === f.id)) };
    },
    // 15 Dec 2026: an RC receipt, drawn here from the values the PMS printed (lib/receipt-pdf.js), in the Viewer
    async openReceipt(no) {
      this.busy = no; this.pdfError = '';
      try {
        const [r, pdf] = await Promise.all([tcall('receipt', { no }), import('@/lib/receipt-pdf.js')]);
        const url = URL.createObjectURL(new Blob([await pdf.buildReceiptPdf(r.values)], { type: 'application/pdf' }));
        this.view = { items: [{ name: `Receipt ${no}.pdf`, mimeType: 'application/pdf', url }], start: 0 };
      } catch (e) {
        if (e.signedOut) return this.$router.replace({ path: '/t/login', query: { note: e.code || 'signin' } });
        this.pdfError = `The receipt could not be opened just now: ${e.message || e}`;
      } finally { this.busy = ''; }
    },
    async openProof(payId) {
      if (this.demo) return;
      this.busy = payId; this.pdfError = '';
      try { const items = proofItems((await tcall('proof', { payId })).files); this.view = { items, start: 0 }; }
      catch (e) {
        if (e.signedOut) return this.$router.replace({ path: '/t/login', query: { note: e.code || 'signin' } });
        this.pdfError = `Your file could not be opened just now: ${e.message || e}`;
      } finally { this.busy = ''; }
    },
    typeOf(f) { return f.mimeType === 'application/pdf' ? 'PDF' : /^video\//.test(f.mimeType) ? 'Video' : (f.name.split('.').pop() || 'File').toUpperCase(); },
    sizeOf(n) { return n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`; },
    async load() {
      this.loading = true; this.error = '';
      try { this.b = (await tcall('bill', { billId: this.$route.params.id })).bill; }
      catch (e) { if (e.signedOut) return this.$router.replace({ path: '/t/login', query: { note: e.code || 'signin' } }); this.error = e.message; }
      finally { this.loading = false; }
    },
    // A quiet refresh keeps the same file links unless the bill changed (new links every time would reload the pictures)
    async quiet() {
      if (this.loading || !this.b) return;
      try {
        const n = (await tcall('bill', { billId: this.$route.params.id })).bill;
        const key = x => JSON.stringify({ ...x, files: x.files.map(f => f.id) });
        if (this.busy) return;
        if (key(n) !== key(this.b)) this.b = n;
      } catch { /* signed out, removed or offline: the next full load handles it */ }
    }
  }
};
</script>

<style scoped>
.bubble.rc { font-size: 12px; font-weight: 800; }
.pay-why { display: block; margin-top: 2px; color: var(--bad); font-size: 12.5px; }
.sum { display: grid; gap: 14px; }
.sum-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.sum .amount { line-height: 1.15; }
.sec { display: block; font-size: 16px; margin-bottom: 6px; }
.ln, .file { display: flex; align-items: center; gap: 12px; padding: 11px 0; border-top: 1px solid var(--line); }
.sec + .ln, .sec + .file, .sec + .pics, .pics + .file { border-top: 0; }
.ln > div, .file > div { flex: 1; min-width: 0; display: grid; gap: 1px; }
.file b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14.5px; }
.pics { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 8px; padding: 4px 0 10px; }
.pic { display: block; width: 100%; padding: 0; border: 0; cursor: zoom-in; aspect-ratio: 1; border-radius: 12px; overflow: hidden; background: var(--bg); box-shadow: 0 0 0 1px var(--line); }
.pic img { width: 100%; height: 100%; object-fit: cover; display: block; }
.icon-btn { display: inline-grid; place-items: center; width: 36px; height: 36px; border-radius: 10px; color: var(--accent-ink); }
.icon-btn:hover { background: var(--tint-2); }
.tag.sm { padding: 2px 8px; font-size: 11.5px; margin-left: 8px; vertical-align: 1px; }
.back { justify-self: start; }
.rcpt { display: flex; align-items: center; gap: 10px; margin: 4px 0 8px; padding: 9px 12px; border-radius: 12px; background: var(--bg); }
.rc-badge { display: inline-flex; color: var(--accent-ink); background: var(--tint); border-radius: 8px; padding: 3px 5px; }
.rc-t { flex: 1; min-width: 0; font-size: 13.5px; }
.link { border: 0; background: none; padding: 4px; color: var(--accent-ink); font: 700 14px var(--font); cursor: pointer; }
</style>
