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
            <!-- 7 Dec 2026: Accounting rejected the last receipt (reason from PMS Offline Payments); the bill can be paid again -->
            <p class="bl-wait bl-rej" v-if="b.rejected"><span v-html="icon('info', 16)"></span><span>Your receipt for {{ rm(b.rejected.amount) }} was not accepted{{ b.rejected.reason ? ': ' + b.rejected.reason : '.' }}<br>Please pay again or send the correct receipt.</span></p>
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

          <!-- 7 Dec 2026 (Khairul, mockup A): on phones (640px and below) the two ways sit side by side, the banks are big logo
               tiles above the box, and the account no. is shown large. Wider screens keep the layout as it was. -->
          <!-- 7 Dec 2026 (Khairul): the way picked, as one row that opens a popup to change it (components/PayMethodSheet.vue). Phones and
               desktop alike (the cards on the page made it jump when the box under them changed size). -->
          <div class="m-way" ref="mWay" v-if="method">
            <span class="label" style="margin: 0">How are you paying?</span>
            <button type="button" class="m-way-btn" aria-haspopup="dialog" :disabled="up.busy" @click="sheet = true">
              <span class="bubble sm" v-html="icon(wayIcon(method), 20)"></span>
              <span class="m-way-txt"><small>Paying by</small><b>{{ wayName(method) }}</b></span>
              <span class="m-way-ch">Change<span v-html="icon('chev', 18)"></span></span></button>
          </div>
          <Teleport to="body"><Transition name="sheet"><PayMethodSheet v-if="sheet" :options="payOptions" :value="method" @pick="pickWay" @close="sheet = false" /></Transition></Teleport>
          <div class="card pad" v-if="!info.pay || (!info.pay.qr && !info.pay.bank)"><p class="soft">Paying here is not set up for your unit yet. Please contact Widebed.</p></div>

<div class="m-banks" v-if="method === 'bank' && total > 0 && accounts.length > 1">
            <span class="label" style="margin: 0">Pick the bank you'll pay into</span>
            <div class="bank-tiles" role="radiogroup" aria-label="Bank account to pay into">
              <button v-for="(a, i) in accounts" :key="i" type="button" role="radio" class="bank-tile" :class="{ on: acct === i }" :aria-checked="String(acct === i)" :disabled="up.busy" @click="acct = i">
                <span class="blogo big" :class="{ none: !a.logo }" aria-hidden="true"><img v-if="a.logo" :src="a.logo" alt=""><template v-else>{{ initials(a.bankName) }}</template></span>
                <b>{{ a.bankName || 'Bank account' }}</b>
              </button>
            </div>
          </div>

          <!-- 7 Dec 2026: switching the way swaps the box at once (no gap, so the page does not jump); the new box only fades in -->
          <section class="card pad paybox" v-if="method && total > 0" :key="method" ref="payBox">
            <div><p class="soft">Please pay</p><div class="amount num">{{ rm(total) }}</div><p class="soft small" v-if="payee">to {{ payee }}</p></div>
            <template v-if="method === 'qr'">
              <div class="qr-box"><img :src="info.pay.qr" alt="Widebed payment QR code" /></div>
              <a class="btn line sm" :href="info.pay.qr" :download="'Widebed-QR' + qrExt"><span v-html="icon('download', 18)"></span>Save QR to my phone</a>
            </template>
            <div class="bank" v-else>
              <!-- 7 Dec 2026 (Khairul): the branch has more than one bank account: the tenant picks the one they pay into -->
              <div class="accts d-only" v-if="accounts.length > 1" role="radiogroup" aria-label="Bank account to pay into">
                <p class="soft small">Pay into any of these accounts. Tap the one you use.</p>
                <button v-for="(a, i) in accounts" :key="i" type="button" role="radio" class="choice acct-pick" :class="{ on: acct === i }" :aria-checked="String(acct === i)" :disabled="up.busy" @click="acct = i">
                  <span class="blogo" :class="{ none: !a.logo }" aria-hidden="true"><img v-if="a.logo" :src="a.logo" alt=""><template v-else>{{ initials(a.bankName) }}</template></span>
                  <span style="flex: 1; min-width: 0"><b>{{ a.bankName || 'Bank account' }}</b><span class="soft small num">{{ a.accountNo }}</span></span>
                  <span class="tick" v-html="acct === i ? icon('check', 16, 3) : ''"></span></button>
              </div>
              <!-- Phones: the account no. large, with the bank and account name -->
              <div class="acct-big">
                <!-- A new bank's details slide in when the tenant picks another one -->
                <Transition :name="abDir" mode="out-in">
                  <div class="ab-in" :key="acct">
                    <span class="ab-k">{{ bankAcct.bankName ? bankAcct.bankName + ' account no.' : 'Account no.' }}</span>
                    <div class="ab-row"><b class="num">{{ spaced(bankAcct.accountNo) }}</b>
                      <button type="button" class="ab-copy" :class="{ done: copied === 'acct' }" @click="copy(bankAcct.accountNo, 'acct')">{{ copied === 'acct' ? 'Copied' : 'Copy' }}</button></div>
                    <span class="ab-name" v-if="bankAcct.accountName">{{ bankAcct.accountName }}</span>
                  </div>
                </Transition>
              </div>
              <div class="kv d-only" v-if="bankAcct.bankName"><span>Bank</span><span class="acct"><img v-if="bankAcct.logo" class="blogo-sm" :src="bankAcct.logo" alt="">{{ bankAcct.bankName }}</span></div>
              <div class="kv d-only" v-if="bankAcct.accountName"><span>Account name</span><span>{{ bankAcct.accountName }}</span></div>
              <div class="kv d-only"><span>Account no.</span><span class="acct"><b class="num">{{ bankAcct.accountNo }}</b><button type="button" class="cp" :class="{ done: copied === 'acct' }" :aria-label="copied === 'acct' ? 'Copied' : 'Copy account no.'" :title="copied === 'acct' ? 'Copied' : 'Copy'" @click="copy(bankAcct.accountNo, 'acct')" v-html="icon(copied === 'acct' ? 'check' : 'copy', 18, copied === 'acct' ? 2.6 : 1.9)"></button></span></div>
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
            <button type="button" class="btn block" :class="{ 'is-busy': up.busy, 'up-bar': up.busy }" :style="{ '--p': up.pct / 100 }" :disabled="!up.file || up.busy" @click="sendReceipt">{{ up.busy ? `Sending… ${up.pct}%` : 'Send receipt' }}</button>
            <p class="soft small">Widebed checks every payment. Your bill shows Paid once the money is confirmed.</p>
          </section>
          <p class="soft small" v-if="method && !(total > 0)">Tick at least one bill to pay.</p>
          <div class="err pop" role="alert" v-if="up.error">{{ up.error }}</div>
        </template>
      </div>
    </Loader>
  </div>
</template>

<script>
import { fakeProgress } from '@/lib/progress.js';
import Loader from '@/components/Loader.vue';
import PayMethodSheet from '@/components/PayMethodSheet.vue';
import { tcall, tenant } from '@/lib/tenant.js';
import { live } from '@/lib/live.js';
import { rm } from '@/lib/format.js';
import { icon } from '@/lib/icons.js';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const isDay = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
const short = (d, withYear) => (isDay(d) ? `${+d.slice(8, 10)} ${MON[+d.slice(5, 7) - 1]}${withYear ? ' ' + d.slice(0, 4) : ''}` : '');
const r2 = v => Math.round((Number(v) || 0) * 100) / 100;

export default {
  components: { Loader, PayMethodSheet },
  data() { return { loading: true, error: '', info: null, msg: '', paying: false, pick: {}, method: '', acct: 0, abDir: 'ab-next', copied: '', sheet: false, up: { busy: false, pct: 0, error: '', file: null, preview: '' }, rm }; },
  // The account box slides the way the picked tile is (a later bank from the right, an earlier one from the left)
  watch: {
    acct(n, o) { this.abDir = n >= o ? 'ab-next' : 'ab-prev'; }

  },
  computed: {
    payable() { return (this.info?.bills || []).filter(b => b.canPay); },
    picked() { return this.payable.filter(b => this.pick[b.id]); },
    total() { return r2(this.picked.reduce((a, b) => a + b.left - b.waiting, 0)); },
    ref() { return tenant.s?.bookingNo || ''; },
    // Bank transfer: the branch's accounts (an older server sends only one, as bankName / accountNo) and the one picked
    accounts() {
      const p = this.info?.pay; if (!p) return [];
      return Array.isArray(p.accounts) && p.accounts.length ? p.accounts : p.accountNo ? [{ accountName: p.accountName, bankName: p.bankName, accountNo: p.accountNo }] : [];
    },
    bankAcct() { return this.accounts[this.acct] || this.accounts[0] || {}; },
    payee() { return this.method === 'bank' ? this.bankAcct.accountName || this.info?.pay?.accountName || '' : this.info?.pay?.accountName || ''; },
    // 7 Dec 2026: the ways in the phone popup
    payOptions() { return [{ id: 'qr', label: 'QR', sub: "Scan with your bank or e-wallet app", icon: 'qr', disabled: !this.info?.pay?.qr }, { id: 'bank', label: 'Bank transfer', sub: "Transfer to Widebed's bank account", icon: 'pay', disabled: !this.info?.pay?.bank }]; },
    qrExt() { return /^data:image\/jpe?g/.test(this.info?.pay?.qr || '') ? '.jpg' : '.png'; }
  },
  mounted() {
    this.load();
    // Near-live: a bill Operations just saved (or one Accounting just checked) shows without a reload (lib/live.js)
    this.$watch(() => live.at, () => this.quiet());
  },
  unmounted() { if (this.up.preview) URL.revokeObjectURL(this.up.preview); clearTimeout(this.copyT); },
  methods: {
    // The bank's first letters, shown when it has no logo: Maybank Berhad -> MB (same as the PMS Payment tab)
    // 514422433606 -> 5144 2243 3606 (only plain digits; Copy still copies the number as it is)
    spaced(n) { const s = String(n || ''); return /^\d+$/.test(s) ? s.replace(/(\d{4})(?=\d)/g, '$1 ') : s; },
    initials(s) { return String(s || '').replace(/\b(berhad|bhd|bank)\b/gi, ' ').trim().split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || 'B'; },
    icon,
    // 7 Dec 2026: the phone payment-method popup
    wayName(m) { return { cash: 'Cash', qr: 'QR', bank: 'Bank transfer' }[m] || ''; },
    wayIcon(m) { return { cash: 'cash', qr: 'qr', bank: 'pay' }[m] || 'pay'; },
    // Picked in the popup: the box under it changes while the popup still covers the page, then the page shows the method row
    // near the top with the new box under it (only moves if the row is not already there)
    pickWay(id) {
      this.sheet = false;
      if (id === this.method) return;
      this.method = id;
      this.$nextTick(() => {
        const el = this.$refs.mWay; if (!el) return;
        const top = el.getBoundingClientRect().top;
        if (top >= 60 && top <= window.innerHeight * 0.4) return;
        const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        window.scrollTo({ top: Math.max(0, window.scrollY + top - 80), behavior: reduce ? 'auto' : 'smooth' });
      });
    },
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
      if (this.acct >= this.accounts.length) this.acct = 0;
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
      this.acct = 0;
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
      const billIds = this.picked.map(b => b.id), method = this.method, amount = this.total, account = this.acct;
      if (!billIds.length) return (u.error = 'Tick at least one bill to pay.');
      u.error = ''; u.busy = true;
      const bar = fakeProgress(n => (u.pct = n));
      try {
        const s = await tcall('billSlip', { billIds, method, name: file.name, mimeType: file.type, size: file.size });
        await new Promise((resolve, reject) => {
          const x = new XMLHttpRequest();
          x.open('PUT', s.uploadUrl);
          x.onload = () => (x.status >= 200 && x.status < 300 ? resolve() : reject(new Error('The upload failed. Please try again.')));
          x.onerror = () => reject(new Error('The upload failed. Check your connection and try again.'));
          x.send(file);
        });
        const info = await tcall('billPaid', { billIds, method, account, payId: s.payId, month: s.month, sig: s.sig });
        await bar.done();
        this.paying = false; this.clearSlip(); this.apply(info);
        this.msg = `Receipt for ${rm(amount)} sent. Widebed will check it and mark your bill paid.`;
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch (err) {
        if (err.signedOut) return this.$router.replace({ path: '/t/login', query: { note: err.code || 'signin' } });
        u.error = err.message; if (err.status === 409) this.quiet();
      } finally { bar.stop(); u.busy = false; }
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
.bl-rej { align-items: flex-start; background: var(--bad-bg); color: var(--bad); font-weight: 500; }
.bl-rej > span:first-child { flex: none; margin-top: 2px; }
.bl-foot { display: flex; align-items: center; gap: 8px; padding-top: 12px; margin-top: -2px; border-top: 1px solid var(--line); font-size: 14px; font-weight: 700; color: var(--accent-ink); }
.bl-foot .chev { margin-left: auto; display: inline-flex; }
.paybox { display: grid; gap: 16px; justify-items: center; text-align: center; }
.bank { width: 100%; text-align: left; }
.accts { display: grid; gap: 8px; margin-bottom: 12px; }
.accts > p { margin: 0; }
.acct-pick { padding: 10px 14px; }
.acct-pick b, .acct-pick .small { display: block; }
.acct { display: inline-flex; align-items: center; gap: 8px; }
/* 7 Dec 2026: bank logos (set on the PMS, Branch Management > Payment), else the bank's first letters */
.blogo { flex: none; width: 44px; height: 44px; padding: 0; box-sizing: border-box; border-radius: 9px; border: 1px solid var(--line, #e5e7eb); background: #fff; display: flex; align-items: center; justify-content: center; overflow: hidden; margin-right: 10px; }
.blogo img { display: block; max-width: 100%; max-height: 100%; width: auto; height: auto; object-fit: contain; }   /* the whole logo, never cropped */
.blogo.none { background: #f3f4f6; color: #4b5563; font-size: 12px; font-weight: 700; }
.blogo-sm { width: 22px; height: 22px; object-fit: contain; border-radius: 5px; }
@keyframes bank-pop { 0% { transform: scale(1); } 45% { transform: scale(1.12); } 100% { transform: scale(1); } }
/* 7 Dec 2026: the QR / Bank transfer choice (and the desktop account list). Pressing sinks it a little, the ring and tint ease in,
   the tick pops in with its check, and the icon gives a small bounce. */
.ways .choice, .acct-pick { transition: box-shadow .25s ease, background .25s ease, transform .15s ease; -webkit-tap-highlight-color: transparent; }
.ways .choice:active:not(:disabled), .acct-pick:active:not(:disabled) { transform: scale(.985); }
.ways .choice .tick, .acct-pick .tick { transition: background .2s ease, box-shadow .2s ease; }
.ways .choice.on .tick, .acct-pick.on .tick { animation: way-tick .38s cubic-bezier(.3, 1.6, .5, 1); }
.ways .choice.on .tick :deep(svg), .acct-pick.on .tick :deep(svg) { animation: way-check .3s .08s ease-out both; }
.ways .choice.on .bubble { animation: bank-pop .35s cubic-bezier(.3, 1.5, .5, 1); }
@keyframes way-tick { 0% { transform: scale(.5); } 60% { transform: scale(1.15); } 100% { transform: scale(1); } }
@keyframes way-check { from { opacity: 0; transform: scale(.4) rotate(-20deg); } to { opacity: 1; transform: none; } }
.paybox { animation: pay-in .2s ease; }
@keyframes pay-in { from { opacity: 0; } to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) {
  .ways .choice, .acct-pick, .ways .choice .tick, .acct-pick .tick { transition: none; }
  .ways .choice:active:not(:disabled), .acct-pick:active:not(:disabled) { transform: none; }
  .ways .choice.on .tick, .acct-pick.on .tick, .ways .choice.on .tick :deep(svg), .acct-pick.on .tick :deep(svg), .ways .choice.on .bubble { animation: none; }
  .paybox { animation: none; }
}
@media (prefers-reduced-motion: reduce) { .bank-tile, .acct-big { transition: none; } .bank-tile:active:not(:disabled) { transform: none; } .bank-tile.on .blogo { animation: none; } .ab-next-enter-active, .ab-next-leave-active, .ab-prev-enter-active, .ab-prev-leave-active { transition: none; } }
/* 7 Dec 2026 (Khairul, mockup A): phones only (640px and below). Wider screens keep the layout as it was. */
.m-banks, .acct-big { display: none; }
@media (max-width: 640px) {
  .d-only { display: none !important; }
  .ways { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ways > .label { grid-column: 1 / -1; }
  .ways .choice { justify-content: center; text-align: center; padding: 14px 10px !important; min-height: 52px; }
  .ways .choice .bubble, .ways .choice .soft, .ways .choice .tick { display: none; }
  .m-banks { display: grid; gap: 10px; }
  .bank-tiles { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  .bank-tile { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 14px 8px; border: 0; border-radius: 18px; background: #fff; box-shadow: 0 0 0 1.5px #eee3dd; color: var(--ink); font: inherit; font-size: 14px; text-align: center; cursor: pointer; }
  .bank-tile.on { background: #fff1ec; box-shadow: 0 0 0 2px var(--accent, #e8603c); }
  .bank-tile .blogo { margin-right: 0; }
  /* An odd last tile (3 or 5 accounts) takes the whole row, logo beside the name */
  .bank-tile:last-child:nth-child(odd) { grid-column: 1 / -1; flex-direction: row; justify-content: center; gap: 14px; }
  .blogo.big { width: 52px; height: 52px; border-radius: 13px; }
  .acct-big { display: grid; gap: 4px; width: 100%; box-sizing: border-box; padding: 14px; border-radius: 14px; background: #faf6f3; text-align: left; margin-bottom: 6px; }
  .ab-k { font-size: 12px; color: var(--soft, #5f6670); text-transform: uppercase; letter-spacing: .06em; }
  .ab-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  .ab-row b { font-size: 22px; font-weight: 800; letter-spacing: .03em; overflow-wrap: anywhere; }
  .ab-copy { flex: none; height: 42px; padding: 0 16px; border: 0; border-radius: 11px; background: var(--accent, #e8603c); color: #fff; font: inherit; font-weight: 700; cursor: pointer; }
  .ab-copy.done { background: #2f8f5b; }
  .ab-name { font-size: 14px; color: #3d434b; }
  .acct-big { overflow: hidden; transition: background .25s; }
  .ab-in { display: grid; gap: 4px; }
  /* Picking a bank: the tile presses in, its logo pops, and the account box slides to the new bank */
  .bank-tile { transition: box-shadow .2s, background .2s, transform .15s; -webkit-tap-highlight-color: transparent; }
  .bank-tile:active:not(:disabled) { transform: scale(.96); }
  .bank-tile.on .blogo { animation: bank-pop .35s cubic-bezier(.3, 1.5, .5, 1); }
  .ab-next-enter-active, .ab-next-leave-active, .ab-prev-enter-active, .ab-prev-leave-active { transition: opacity .16s ease, transform .16s ease; }
  .ab-next-enter-from, .ab-prev-leave-to { opacity: 0; transform: translateX(18px); }
  .ab-next-leave-to, .ab-prev-enter-from { opacity: 0; transform: translateX(-18px); }
}
/* copy buttons: an icon (a tick for a moment after copying) */
.cp { display: inline-grid; place-items: center; width: 32px; height: 32px; margin: -6px -6px -6px 0; border: 0; border-radius: 10px; background: none; color: var(--accent-ink); cursor: pointer; transition: background .15s, color .15s; }
.cp:hover { background: var(--tint-2); }
.cp.done { color: var(--ok); }
.qr-steps { text-align: left; margin: 0; padding-left: 22px; font-size: 14.5px; display: grid; gap: 4px; width: 100%; }
.upload.disabled { opacity: .5; pointer-events: none; }
.choice > span:nth-child(2) { display: grid; gap: 2px; }
.back { background: none; border: 0; padding: 0; cursor: pointer; font: inherit; justify-self: start; }
/* 7 Dec 2026: the way picked, as one row that opens the payment-method popup (every screen size) */
  .m-way { display: grid; gap: 10px; }
  .m-way-btn { display: flex; align-items: center; gap: 12px; width: 100%; padding: 12px 14px; min-height: 56px; border: 0; border-radius: 14px; background: #fff; box-shadow: 0 0 0 1.5px #eee3dd; color: var(--ink); font: inherit; text-align: left; cursor: pointer; transition: transform .15s; -webkit-tap-highlight-color: transparent; }
  .m-way-btn:active:not(:disabled) { transform: scale(.985); }
  .m-way-btn:disabled { opacity: .5; cursor: default; }
  .m-way-txt { flex: 1; min-width: 0; display: grid; gap: 1px; }
  .m-way-txt small { font-size: 12.5px; color: var(--mute); }
  .m-way-txt b { font-size: 15.5px; }
  .m-way-ch { display: inline-flex; align-items: center; gap: 2px; font-size: 14px; font-weight: 700; color: var(--accent-ink); }
</style>
