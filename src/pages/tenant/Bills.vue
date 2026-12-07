<template>
  <div class="stack lg">
    <!-- Tenant portal, Utility bills (api/tenant.js -> api/_bills.js, 7 Dec 2026). The bills Operations save on this booking in the
         PMS show here at once. The tenant pays by QR or bank transfer (no payment gateway) and uploads the receipt: it goes to
         Accounting as a Pending offline payment, and the bill turns Paid only when Accounting set that payment to Checked. -->
    <div class="page-head" v-if="!paying"><h1 class="hi">Bills</h1><p class="soft">Your electricity, water, sewerage and internet bills.</p></div>
    <Loader :loading="loading" :error="error" :count="2" :rows="3" @retry="load">
      <div v-if="info" class="stack">
        <div v-if="msg" class="ok pop" role="status">✓ {{ msg }}</div>

        <!-- The list -->
        <template v-if="!paying">
          <section class="card pad due" v-if="info.toPay > 0">
            <div><p class="soft">To pay</p><div class="amount num">{{ rm(info.toPay) }}</div>
              <p class="soft small">{{ payable.length === 1 ? '1 bill' : payable.length + ' bills' }} not paid yet</p></div>
            <button type="button" class="btn" @click="startPay"><span v-html="icon('pay', 20)"></span>Pay bills</button>
          </section>

          <div class="card empty" v-if="!info.bills.length">
            <span class="bubble" v-html="icon('doc')"></span>
            <b>No bills yet</b>
            <span>When Widebed issues a utility bill for your unit, it shows here.</span>
          </div>

          <!-- 7 Dec 2026: a bill opens its own page (all details and the attached files) -->
          <router-link :to="'/t/bills/' + b.id" class="card bl" v-for="b in info.bills" :key="b.id" :aria-label="'Open the bill for ' + periodOf(b)">
            <!-- 7 Dec 2026: what to pay first, then each charge (name over its dates), then the way into the details -->
            <div class="bl-top">
              <div class="bl-id"><span class="bl-k">Utility bill</span><b>{{ periodOf(b) }}</b></div>
              <span class="tag" :class="chipOf(b)">{{ statusText(b) }}</span>
            </div>
            <div class="bl-amt">
              <span class="num" :class="{ paid: b.status === 'paid' }">{{ rm(b.status === 'partly' ? b.left : b.total) }}</span>
              <span class="soft small">{{ b.status === 'partly' ? `left of ${rm(b.total)}` : b.status === 'paid' ? 'paid in full' : 'total' }} · {{ b.lines.length === 1 ? '1 charge' : b.lines.length + ' charges' }}</span>
            </div>
            <ul class="bl-lines">
              <li v-for="(l, i) in b.lines" :key="i">
                <span class="bl-ic" :class="l.kind" v-html="icon(kindIcon(l.kind), 17)"></span>
                <span class="bl-what"><b>{{ l.label }}</b><small>{{ shortRange(l.from, l.to) }}</small></span>
                <span class="num">{{ rm(l.amount) }}</span>
              </li>
            </ul>
            <p class="bl-wait" v-if="b.waiting > 0"><span v-html="icon('clock', 16)"></span>Receipt for {{ rm(b.waiting) }} sent. Widebed is checking it.</p>
            <span class="bl-foot"><span v-html="icon('doc', 17)"></span>View details and attachments<span class="chev" v-html="icon('chev', 18)"></span></span>
          </router-link>
        </template>

        <!-- Pay: pick bills, pay by QR or bank transfer, then add the receipt -->
        <template v-else>
          <!-- step-head: white while it sits on the dark photo (lib/band.js) -->
          <div class="step-head stack" style="gap: 8px">
            <button type="button" class="back" @click="stopPay"><span v-html="icon('chevl', 20)"></span>Bills</button>
            <div><h1 class="hi">Pay your bills</h1><p class="soft">Tick the bills you are paying.</p></div>
          </div>

          <div class="stack" style="gap: 10px">
            <button v-for="b in payable" :key="b.id" type="button" class="choice" :class="{ on: pick[b.id] }" :aria-pressed="String(!!pick[b.id])" :disabled="up.busy" @click="pick[b.id] = !pick[b.id]">
              <span class="bubble sm" v-html="icon('doc', 20)"></span>
              <span style="flex: 1"><b>{{ periodOf(b) }}</b><span class="soft small">{{ b.lines.map(l => l.label).join(', ') }}</span></span>
              <b class="num">{{ rm(b.left - b.waiting) }}</b>
              <span class="tick" v-html="pick[b.id] ? icon('check', 16, 3) : ''"></span>
            </button>
          </div>

          <div class="stack" style="gap: 10px" v-if="info.pay">
            <span class="label" style="margin: 0">How are you paying?</span>
            <button type="button" class="choice" :class="{ on: method === 'qr' }" :disabled="!info.pay.qr || up.busy" :aria-pressed="String(method === 'qr')" @click="method = 'qr'" style="padding: 14px">
              <span class="bubble sm" v-html="icon('qr', 20)"></span><span><b>QR{{ info.pay.qr ? '' : ' (not available)' }}</b><span class="soft small">Scan with your bank or e-wallet app</span></span>
              <span class="tick" v-html="method === 'qr' ? icon('check', 16, 3) : ''"></span></button>
            <button type="button" class="choice" :class="{ on: method === 'bank' }" :disabled="!info.pay.bank || up.busy" :aria-pressed="String(method === 'bank')" @click="method = 'bank'" style="padding: 14px">
              <span class="bubble sm" v-html="icon('pay', 20)"></span><span><b>Bank transfer{{ info.pay.bank ? '' : ' (not available)' }}</b><span class="soft small">Transfer to Widebed's bank account</span></span>
              <span class="tick" v-html="method === 'bank' ? icon('check', 16, 3) : ''"></span></button>
          </div>
          <div class="card pad" v-if="!info.pay || (!info.pay.qr && !info.pay.bank)"><p class="soft">Paying here is not set up for your unit yet. Please contact Widebed.</p></div>

          <section class="card pad paybox" v-if="method && total > 0">
            <div><p class="soft">Please pay</p><div class="amount num">{{ rm(total) }}</div><p class="soft small" v-if="info.pay.accountName">to {{ info.pay.accountName }}</p></div>
            <template v-if="method === 'qr'">
              <div class="qr-box"><img :src="info.pay.qr" alt="Widebed payment QR code" /></div>
              <a class="btn line sm" :href="info.pay.qr" :download="'Widebed-QR' + qrExt"><span v-html="icon('download', 18)"></span>Save QR to my phone</a>
            </template>
            <div class="bank" v-else>
              <div class="kv" v-if="info.pay.bankName"><span>Bank</span><span>{{ info.pay.bankName }}</span></div>
              <div class="kv" v-if="info.pay.accountName"><span>Account name</span><span>{{ info.pay.accountName }}</span></div>
              <div class="kv"><span>Account no.</span><span class="acct"><b class="num">{{ info.pay.accountNo }}</b><button type="button" class="cp" :class="{ done: copied === 'acct' }" :aria-label="copied === 'acct' ? 'Copied' : 'Copy account no.'" :title="copied === 'acct' ? 'Copied' : 'Copy'" @click="copy(info.pay.accountNo, 'acct')" v-html="icon(copied === 'acct' ? 'check' : 'copy', 18, copied === 'acct' ? 2.6 : 1.9)"></button></span></div>
              <div class="kv"><span>Amount</span><span class="acct"><b class="num">{{ total.toFixed(2) }}</b><button type="button" class="cp" :class="{ done: copied === 'amt' }" :aria-label="copied === 'amt' ? 'Copied' : 'Copy amount'" :title="copied === 'amt' ? 'Copied' : 'Copy'" @click="copy(total.toFixed(2), 'amt')" v-html="icon(copied === 'amt' ? 'check' : 'copy', 18, copied === 'amt' ? 2.6 : 1.9)"></button></span></div>
              <div class="kv" v-if="ref"><span>Reference</span><span class="acct"><b>{{ ref }}</b><button type="button" class="cp" :class="{ done: copied === 'ref' }" :aria-label="copied === 'ref' ? 'Copied' : 'Copy reference'" :title="copied === 'ref' ? 'Copied' : 'Copy'" @click="copy(ref, 'ref')" v-html="icon(copied === 'ref' ? 'check' : 'copy', 18, copied === 'ref' ? 2.6 : 1.9)"></button></span></div>
            </div>
            <ol class="qr-steps">
              <li v-if="method === 'qr'">Scan it with your bank app, or pick the saved QR from your gallery.</li>
              <li v-else>Transfer from your bank app{{ ref ? `, with ${ref} as the reference` : '' }}.</li>
              <li>Pay exactly {{ rm(total) }}.</li>
              <li>Add the receipt or screenshot below, then tap Send receipt.</li>
            </ol>
            <label class="upload" :class="{ disabled: up.busy }" for="blSlip" style="width: 100%"><span v-html="icon('upload', 24)"></span><b>{{ up.file ? 'Choose a different receipt' : 'Add receipt' }}</b><span class="soft small">Picture or PDF, up to 10 MB</span></label>
            <input id="blSlip" type="file" accept="image/*,application/pdf" hidden :disabled="up.busy" @change="pickSlip" />
            <div class="slip-preview" v-if="up.file"><img v-if="up.preview" :src="up.preview" alt="Your receipt" /><span>{{ up.file.name }}</span></div>
            <button type="button" class="btn block" :class="{ 'is-busy': up.busy }" :disabled="!up.file || up.busy" @click="sendReceipt">{{ up.busy ? `Sending… ${up.pct}%` : 'Send receipt' }}</button>
            <p class="soft small">Widebed checks every payment. Your bill shows Paid once the money is confirmed.</p>
          </section>
          <p class="soft small" v-else-if="method">Tick at least one bill to pay.</p>
          <div class="err pop" role="alert" v-if="up.error">{{ up.error }}</div>
        </template>
      </div>
    </Loader>
  </div>
</template>

<script>
import Loader from '@/components/Loader.vue';
import { tcall, tenant } from '@/lib/tenant.js';
import { live } from '@/lib/live.js';
import { rm } from '@/lib/format.js';
import { icon } from '@/lib/icons.js';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const isDay = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
const short = (d, withYear) => (isDay(d) ? `${+d.slice(8, 10)} ${MON[+d.slice(5, 7) - 1]}${withYear ? ' ' + d.slice(0, 4) : ''}` : '');
const r2 = v => Math.round((Number(v) || 0) * 100) / 100;

export default {
  components: { Loader },
  data() { return { loading: true, error: '', info: null, msg: '', paying: false, pick: {}, method: '', copied: '', up: { busy: false, pct: 0, error: '', file: null, preview: '' }, rm }; },
  computed: {
    payable() { return (this.info?.bills || []).filter(b => b.canPay); },
    picked() { return this.payable.filter(b => this.pick[b.id]); },
    total() { return r2(this.picked.reduce((a, b) => a + b.left - b.waiting, 0)); },
    ref() { return tenant.s?.bookingNo || ''; },
    qrExt() { return /^data:image\/jpe?g/.test(this.info?.pay?.qr || '') ? '.jpg' : '.png'; }
  },
  mounted() {
    this.load();
    // Near-live: a bill Operations just saved (or one Accounting just checked) shows without a reload (lib/live.js)
    this.$watch(() => live.at, () => this.quiet());
  },
  unmounted() { if (this.up.preview) URL.revokeObjectURL(this.up.preview); clearTimeout(this.copyT); },
  methods: {
    icon,
    range(a, b) { if (!isDay(a) || !isDay(b)) return short(a || b, true) || 'No dates'; return `${short(a, a.slice(0, 4) !== b.slice(0, 4))} – ${short(b, true)}`; },
    kindIcon(k) { return { electricity: 'bolt', water: 'drop', sewerage: 'drop', internet: 'wifi' }[k] || 'doc'; },
    // A charge's dates, short: "3 – 8 Dec", "28 Nov – 5 Dec", or with years when they differ from this year
    shortRange(a, b) {
      if (!isDay(a) || !isDay(b)) return short(a || b, true) || 'No dates';
      const yr = String(new Date().getFullYear()), yrs = a.slice(0, 4) !== b.slice(0, 4) || b.slice(0, 4) !== yr;
      if (!yrs && a.slice(0, 7) === b.slice(0, 7)) return `${+a.slice(8, 10)} – ${short(b)}`;
      return `${short(a, yrs)} – ${short(b, yrs)}`;
    },
    // The bill's period: earliest start to latest end of its lines
    periodOf(b) { const f = b.lines.map(l => l.from).filter(isDay).sort()[0], t = b.lines.map(l => l.to).filter(isDay).sort().slice(-1)[0]; return f && t ? this.range(f, t) : 'Utility bill'; },
    statusText(b) { return b.status === 'paid' ? 'Paid' : b.waiting > 0 && !b.canPay ? 'Being checked' : b.status === 'partly' ? `${rm(b.left)} left` : 'Unpaid'; },
    chipOf(b) { return b.status === 'paid' ? 'green' : b.waiting > 0 && !b.canPay ? 'amber' : 'coral'; },
    apply(info) {
      this.info = info;
      if (this.paying && !this.payable.length) this.stopPay();
      for (const id of Object.keys(this.pick)) if (!this.payable.some(b => b.id === id)) delete this.pick[id];
      if (this.method && !(this.method === 'qr' ? info.pay?.qr : info.pay?.bank)) this.method = '';
    },
    async load() {
      this.loading = true; this.error = '';
      try {
        this.apply(await tcall('bills'));
        // From a bill's page: Pay opens here with just that bill ticked
        const want = String(this.$route.query.pay || '');
        if (want) { this.$router.replace({ query: {} }); if (this.payable.some(b => b.id === want)) { this.startPay(); this.pick = { [want]: true }; } }
      }
      catch (e) { if (e.signedOut) return this.$router.replace({ path: '/t/login', query: { note: e.code || 'signin' } }); this.error = e.message; }
      finally { this.loading = false; }
    },
    // A quiet refresh never takes away a receipt the tenant is sending
    async quiet() {
      if (this.loading || this.up.busy || !this.info) return;
      try { const info = await tcall('bills'); if (JSON.stringify(info) !== JSON.stringify(this.info)) this.apply(info); }
      catch { /* signed out or offline: the next full load handles it */ }
    },
    startPay() {
      this.msg = ''; this.up.error = '';
      this.pick = Object.fromEntries(this.payable.map(b => [b.id, true]));
      this.method = this.info.pay?.qr ? 'qr' : this.info.pay?.bank ? 'bank' : '';
      this.paying = true; window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    stopPay() { this.paying = false; this.clearSlip(); this.up.error = ''; },
    async copy(text, which) {
      try { await navigator.clipboard.writeText(text); this.copied = which; clearTimeout(this.copyT); this.copyT = setTimeout(() => { this.copied = ''; }, 1800); }
      catch { /* no clipboard: they can still read it */ }
    },
    clearSlip() { if (this.up.preview) URL.revokeObjectURL(this.up.preview); this.up.file = null; this.up.preview = ''; },
    pickSlip(e) {
      const file = e.target.files?.[0]; e.target.value = '';
      const u = this.up; if (!file) return;
      u.error = '';
      if (!/^image\//.test(file.type) && file.type !== 'application/pdf') return (u.error = 'Choose a picture or PDF of your receipt.');
      if (file.size > 10 * 1024 * 1024) return (u.error = 'That file is too big (10 MB at most).');
      this.clearSlip();
      u.file = file; u.preview = /^image\//.test(file.type) ? URL.createObjectURL(file) : '';
    },
    // The receipt goes straight to Drive (the server opens the upload), then the payment is recorded for Accounting
    async sendReceipt() {
      const u = this.up, file = u.file; if (!file || u.busy) return;
      const billIds = this.picked.map(b => b.id), method = this.method, amount = this.total;
      if (!billIds.length) return (u.error = 'Tick at least one bill to pay.');
      u.error = ''; u.busy = true; u.pct = 0;
      try {
        const s = await tcall('billSlip', { billIds, method, name: file.name, mimeType: file.type, size: file.size });
        await new Promise((resolve, reject) => {
          const x = new XMLHttpRequest();
          x.open('PUT', s.uploadUrl);
          x.upload.onprogress = ev => { if (ev.lengthComputable) u.pct = Math.round(ev.loaded / ev.total * 100); };
          x.onload = () => (x.status >= 200 && x.status < 300 ? resolve() : reject(new Error('The upload failed. Please try again.')));
          x.onerror = () => reject(new Error('The upload failed. Check your connection and try again.'));
          x.send(file);
        });
        const info = await tcall('billPaid', { billIds, method, payId: s.payId, month: s.month, sig: s.sig });
        this.paying = false; this.clearSlip(); this.apply(info);
        this.msg = `Receipt for ${rm(amount)} sent. Widebed will check it and mark your bill paid.`;
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch (err) {
        if (err.signedOut) return this.$router.replace({ path: '/t/login', query: { note: err.code || 'signin' } });
        u.error = err.message; if (err.status === 409) this.quiet();
      } finally { u.busy = false; }
    }
  }
};
</script>

<style scoped>
.due { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.due .amount { line-height: 1.15; }
.bl { display: grid; gap: 14px; padding: 18px; color: inherit; text-decoration: none; transition: box-shadow .15s, transform .15s; }
.bl:hover { box-shadow: 0 0 0 1.5px #eee3dd, 0 6px 18px #0000000f; }
.bl:active { transform: scale(.99); }
.bl-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.bl-id { display: grid; gap: 1px; }
.bl-k { font-size: 12px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--mute); }
.bl-id b { font-size: 16px; }
.bl-amt { display: grid; gap: 2px; margin-top: -4px; }
.bl-amt .num { font-size: 30px; font-weight: 800; letter-spacing: -0.02em; line-height: 1.1; color: var(--accent-ink); }
.bl-amt .num.paid { color: var(--ok); }
.bl-lines { list-style: none; margin: 0; padding: 4px 14px; border-radius: 14px; background: var(--bg); }
.bl-lines li { display: flex; align-items: center; gap: 12px; padding: 10px 0; }
.bl-lines li + li { border-top: 1px solid var(--line); }
.bl-ic { flex: none; display: grid; place-items: center; width: 32px; height: 32px; border-radius: 10px; background: #fff; color: var(--accent-ink); box-shadow: 0 0 0 1px var(--line); }
.bl-ic.electricity { color: #b07800; } .bl-ic.water { color: #2a7fb8; } .bl-ic.sewerage { color: #5b7a8c; } .bl-ic.internet { color: var(--ok); }
.bl-what { flex: 1; min-width: 0; display: grid; gap: 1px; }
.bl-what b { font-size: 15px; font-weight: 700; }
.bl-what small { font-size: 13px; color: var(--mute); }
.bl-lines .num { font-weight: 700; font-size: 15px; white-space: nowrap; }
.bl-wait { display: flex; align-items: center; gap: 8px; margin: 0; padding: 10px 12px; border-radius: 12px; background: var(--warn-bg); color: var(--warn); font-size: 13.5px; font-weight: 600; }
.bl-foot { display: flex; align-items: center; gap: 8px; padding-top: 12px; margin-top: -2px; border-top: 1px solid var(--line); font-size: 14px; font-weight: 700; color: var(--accent-ink); }
.bl-foot .chev { margin-left: auto; display: inline-flex; }
.paybox { display: grid; gap: 16px; justify-items: center; text-align: center; }
.bank { width: 100%; text-align: left; }
.acct { display: inline-flex; align-items: center; gap: 8px; }
/* copy buttons: an icon (a tick for a moment after copying) */
.cp { display: inline-grid; place-items: center; width: 32px; height: 32px; margin: -6px -6px -6px 0; border: 0; border-radius: 10px; background: none; color: var(--accent-ink); cursor: pointer; transition: background .15s, color .15s; }
.cp:hover { background: var(--tint-2); }
.cp.done { color: var(--ok); }
.qr-steps { text-align: left; margin: 0; padding-left: 22px; font-size: 14.5px; display: grid; gap: 4px; width: 100%; }
.upload.disabled { opacity: .5; pointer-events: none; }
.choice > span:nth-child(2) { display: grid; gap: 2px; }
.back { background: none; border: 0; padding: 0; cursor: pointer; font: inherit; justify-self: start; }
</style>
