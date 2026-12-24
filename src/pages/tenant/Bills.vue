<template>
  <!-- During a tutorial the bills are made up: their links and downloads do nothing -->
  <div class="stack lg" @click.capture="holdLinks">
    <!-- Tenant portal, Utility bills (api/tenant.js -> api/_bills.js, 7 Dec 2026). The bills Operations save on this booking in the
         PMS show here at once. The tenant pays by QR or bank transfer (no payment gateway) and uploads the receipt: it goes to
         Accounting as a Pending offline payment, and the bill turns Paid only when Accounting set that payment to Checked. -->
    <div class="page-head" v-if="!paying"><h1 class="hi">Bills</h1><p class="soft">{{ info?.rent ? 'Your rent, electricity, water, sewerage and internet bills.' : 'Your electricity, water, sewerage and internet bills.' }}</p></div>
    <Loader :loading="loading && !demo" :error="demo ? '' : error" :count="2" :rows="3" @retry="load">
      <div v-if="info" class="stack">
        <div v-if="msg" class="ok pop" role="status">✓ {{ msg }}</div>

        <!-- The list -->
        <template v-if="!paying">
          <section class="card pad due" v-if="info.toPay > 0">
            <div><p class="soft">To pay</p><div class="amount num">{{ rm(info.toPay) }}</div>
              <p class="soft small">{{ dueCount === 1 ? '1 bill' : dueCount + ' bills' }} not paid yet</p></div>
            <button type="button" class="btn" data-tour="pay" @click="startPay"><span v-html="icon('pay', 20)"></span>Pay bills</button>
          </section>

          <!-- 24 Dec 2026 (Khairul): To pay first, then the other stays, then the switcher -->
          <OtherStayBills v-if="!demo" />
          <StaySwitcher />

          <!-- 15 Dec 2026 (Khairul, mockup G): To pay = bills and rent months that need paying or are being checked; Paid = the rest -->
          <div class="seg" role="tablist" aria-label="Bills" v-if="paidCount">
            <button type="button" role="tab" data-tour="tab-open" :class="{ on: tab === 'open' }" :aria-selected="String(tab === 'open')" @click="tab = 'open'">To pay ({{ openCount }})</button>
            <button type="button" role="tab" data-tour="tab-paid" :class="{ on: tab === 'paid' }" :aria-selected="String(tab === 'paid')" @click="tab = 'paid'">Paid ({{ paidCount }})</button>
          </div>

          <div class="card empty" v-if="!info.bills.length && !rentMonths.length">
            <span class="bubble" v-html="icon('doc')"></span>
            <b>No bills yet</b>
            <span>When Widebed issues a utility bill for your unit, it shows here.</span>
          </div>
          <div class="card empty" v-else-if="tab === 'paid' ? !paidGroups.length : !dueItems.length && !checking.length">
            <span class="bubble" v-html="icon(tab === 'open' ? 'check' : 'doc')"></span>
            <b>{{ tab === 'open' ? 'Nothing to pay' : 'Nothing paid yet' }}</b>
            <span>{{ tab !== 'open' ? 'Bills you have paid show here.' : nextShows ? `Next rent bill shows on ${nextShows}.` : 'Every bill is paid. New bills and rent show here when they are due.' }}</span>
          </div>

          <!-- 15 Dec 2026 (Khairul, style J1): Paid = a timeline of payments by month paid; each payment shows its receipt and what it paid -->
          <template v-if="tab === 'paid'">
            <template v-for="g in paidGroups" :key="g.label">
              <p class="tl-grp">{{ g.label }}</p>
              <div class="tl">
                <div class="ti" :class="{ no: !p.receiptNo }" v-for="p in g.pays" :key="p.id">
                  <div class="card ti-card">
                    <div class="tih">
                      <b class="num">{{ rm(p.amount) }}</b>
                      <button type="button" class="ti-rc" v-if="p.receiptNo" :disabled="rcBusy === p.receiptNo" @click="openReceipt(p.receiptNo)">{{ rcBusy === p.receiptNo ? 'Opening…' : 'Receipt ' + p.receiptNo }}</button>
                      <span class="soft small" v-else>{{ p.other ? '' : 'No receipt' }}</span>
                    </div>
                    <p class="soft small ti-when">{{ p.other ? 'Paid earlier' : dayLong(p.date) + (p.mode ? ' · ' + p.mode : '') }}</p>
                    <button type="button" class="ti-proof" v-if="p.proof" :disabled="rcBusy === p.proof" @click="openProof(p.proof)"><span v-html="icon('clip', 15)"></span>{{ rcBusy === p.proof ? 'Opening…' : 'Your proof of payment' }}</button>
                    <router-link class="ti-ln" v-for="(x, i) in p.items" :key="i" :to="x.type === 'rent' ? '/t/rent/' + x.key : '/t/bills/' + x.id">
                      <span class="bl-ic" :class="x.type === 'rent' ? 'rent' : x.kind" v-html="icon(x.type === 'rent' ? 'door' : kindIcon(x.kind), 16)"></span>
                      <span class="ti-w"><b>{{ x.type === 'rent' ? 'Rent · ' + x.label : x.label }}</b><small>{{ x.from && x.to ? range(x.from, x.to) : '' }}</small></span>
                      <span class="num">{{ rm(x.amount) }}</span>
                      <span class="ti-go" v-html="icon('chev', 16)"></span>
                    </router-link>
                  </div>
                </div>
              </div>
            </template>
            <p class="err small" v-if="rcError" role="alert">{{ rcError }}</p>
            <Teleport to="body"><Transition name="sheet"><Viewer v-if="rcView" :items="rcView.items" @close="closeReceipt" /></Transition></Teleport>
          </template>

          <!-- 15 Dec 2026 (Khairul, style K2): To pay = a timeline like Paid. "Due now": each bill or rent month still to pay
               (coral dot, red when late), its charges as short lines; "Being checked": each receipt sent (amber dot) with what it covers. -->
          <template v-else>
            <template v-if="dueItems.length">
              <p class="tl-grp">Due now</p>
              <div class="tl">
                <div class="ti" :class="d.late ? 'late' : 'due'" v-for="d in dueItems" :key="d.id">
                  <router-link :to="d.to" class="card ti-card ti-link" :aria-label="'Open ' + d.lines[0].label">
                    <div class="tih"><b class="num">{{ rm(d.amount) }}</b><span class="tag" :class="d.late ? 'red' : 'coral'">{{ d.tag }}</span></div>
                    <span class="ti-ln" v-for="(l, i) in d.lines" :key="i">
                      <span class="bl-ic" :class="l.cls" v-html="icon(l.icon, 16)"></span>
                      <span class="ti-w"><b>{{ l.label }}</b><small>{{ l.sub }}</small></span>
                      <span class="num">{{ rm(l.amount) }}</span>
                    </span>
                    <p class="ti-note bad" v-if="d.rejected"><span v-html="icon('info', 15)"></span><span>Your receipt for {{ rm(d.rejected.amount) }} was not accepted{{ d.rejected.reason ? ': ' + d.rejected.reason : '.' }} Please pay again or send the correct receipt.</span></p>
                    <p class="ti-note wait" v-else-if="d.waiting > 0"><span v-html="icon('clock', 15)"></span>{{ rm(d.waiting) }} of it is being checked.</p>
                  </router-link>
                </div>
              </div>
            </template>
            <template v-if="checking.length">
              <p class="tl-grp">Being checked</p>
              <div class="tl">
                <div class="ti wait" v-for="p in checking" :key="p.id">
                  <div class="card ti-card">
                    <div class="tih"><b class="num">{{ rm(p.amount) }}</b><span class="tag amber">Sent {{ short(p.date) }}</span></div>
                    <p class="ti-note wait"><span v-html="icon('clock', 15)"></span>Widebed is checking your receipt{{ p.mode ? ' (' + p.mode + ')' : '' }}.</p>
                    <button type="button" class="ti-proof" v-if="p.proof" :disabled="rcBusy === p.proof" @click="openProof(p.proof)"><span v-html="icon('clip', 15)"></span>{{ rcBusy === p.proof ? 'Opening…' : 'Your proof of payment' }}</button>
                    <router-link class="ti-ln" v-for="(x, i) in p.items" :key="i" :to="x.type === 'rent' ? '/t/rent/' + x.key : '/t/bills/' + x.id">
                      <span class="bl-ic" :class="x.type === 'rent' ? 'rent' : x.kind" v-html="icon(x.type === 'rent' ? 'door' : kindIcon(x.kind), 16)"></span>
                      <span class="ti-w"><b>{{ x.type === 'rent' ? 'Rent · ' + x.label : x.label }}</b><small>{{ x.from && x.to ? range(x.from, x.to) : '' }}</small></span>
                      <span class="num">{{ rm(x.amount) }}</span>
                      <span class="ti-go" v-html="icon('chev', 16)"></span>
                    </router-link>
                  </div>
                </div>
              </div>
            </template>
          </template>

          <!-- 18 Dec 2026 (Khairul): a rent bill shows 7 days before it is due; until then, the day it will -->
          <p class="soft small lease-note" v-if="tab === 'open' && nextShows && !rentPayable.length && (dueItems.length || checking.length)">Next rent bill shows on {{ nextShows }}.</p>
          <p class="soft small lease-note" v-if="info.rent && tab === 'open'">{{ info.rent.term }} · {{ longDay(info.rent.from) }} to {{ longDay(info.rent.to) }}{{ info.rent.shortened ? ` (shortened, was ${longDay(info.rent.shortened.was)})` : '' }}. Rent is due on the first day of each month.</p>
        </template>

        <!-- Pay: pick bills, pay by QR or bank transfer, then add the receipt -->
        <template v-else>
          <!-- step-head: white while it sits on the dark photo (lib/band.js) -->
          <div class="step-head stack" style="gap: 8px">
            <button type="button" class="back" data-tour="pay-back" @click="stopPay"><span v-html="icon('chevl', 20)"></span>Bills</button>
            <div><h1 class="hi">Pay your bills</h1><p class="soft">Tick the bills you are paying.</p></div>
          </div>

          <div class="stack" data-tour="pay-list" style="gap: 10px">
            <!-- 15 Dec 2026: rent months (oldest first: ticking a month ticks the earlier ones, unticking one unticks the later ones) -->
            <button v-for="m in rentPayable" :key="'r' + m.key" type="button" class="choice" :class="{ on: rentPick[m.key] }" :aria-pressed="String(!!rentPick[m.key])" :disabled="up.busy" @click="toggleRent(m)">
              <span class="bubble sm rent" v-html="icon('door', 20)"></span>
              <span style="flex: 1"><b>Rental · {{ m.label }}</b><span class="soft small">{{ monthRange(m) }} · {{ m.state === 'late' ? 'was due ' : 'due by ' }}{{ dueDay(m) }}</span></span>
              <b class="num">{{ rm(m.toPay) }}</b>
              <span class="tick" v-html="rentPick[m.key] ? icon('check', 16, 3) : ''"></span>
            </button>
            <p class="soft small" v-if="rentPayable.length > 1" style="margin: -2px 2px 0">Rent months are paid in order, the earliest first.</p>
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
          <p class="soft small" v-if="method && !(total > 0)">Tick at least one bill or rent month to pay.</p>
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
import Viewer from '@/components/Viewer.vue';
import { proofItems } from '@/lib/proof.js';
import { tcall, bookingRef } from '@/lib/tenant.js';
import OtherStayBills from '@/components/OtherStayBills.vue';
import StaySwitcher from '@/components/StaySwitcher.vue';
import { live } from '@/lib/live.js';
import { rm } from '@/lib/format.js';
import { demoing } from '@/lib/tour.js';
import { sampleBills } from '@/data/sample-bills.js';
import { icon } from '@/lib/icons.js';

const FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const isDay = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
const short = (d, withYear) => (isDay(d) ? `${+d.slice(8, 10)} ${MON[+d.slice(5, 7) - 1]}${withYear ? ' ' + d.slice(0, 4) : ''}` : '');
const r2 = v => Math.round((Number(v) || 0) * 100) / 100;

export default {
  components: { Loader, PayMethodSheet, Viewer, OtherStayBills, StaySwitcher },
  data() { return { loading: true, error: '', real: null, msg: '', paying: false, pick: {}, rentPick: {}, tab: 'open', rcView: null, rcBusy: '', rcError: '', method: '', acct: 0, abDir: 'ab-next', copied: '', sheet: false, up: { busy: false, pct: 0, error: '', file: null, preview: '' }, rm }; },
  // The account box slides the way the picked tile is (a later bank from the right, an earlier one from the left)
  watch: {
    // A tutorial starting or ending swaps between the sample and the tenant's own bills: start from the list, nothing picked
    demo() {
      this.stopPay(); Object.assign(this, { tab: 'open', msg: '', pick: {}, rentPick: {}, method: '', acct: 0 });
    },
    acct(n, o) { this.abDir = n >= o ? 'ab-next' : 'ab-prev'; }

  },
  computed: {
    demo: () => demoing(),
    // What the page shows: the tenant's bills, or the sample ones while a tutorial runs
    info() { return this.demo ? sampleBills() : this.real; },
    payable() { return (this.info?.bills || []).filter(b => b.canPay); },
    picked() { return this.payable.filter(b => this.pick[b.id]); },
    // 15 Dec 2026: rent months (api/_rent.js). rentPayable = what may be paid now (the months shown), oldest first.
    rentMonths() { return this.info?.rent?.months || []; },
    rentPayable() { return this.rentMonths.filter(m => m.canPay); },
    rentPicked() { return this.rentPayable.filter(m => this.rentPick[m.key]); },
    total() { return r2(this.picked.reduce((a, b) => a + b.left - b.waiting, 0) + this.rentPicked.reduce((a, m) => a + m.toPay, 0)); },
    // The list: rent months as cards (due, late, being checked) and the utility bills
    items() {
      const rent = this.rentMonths.map(m => ({ id: 'r' + m.key, m, open: m.state !== 'paid', at: m.from }));
      const bills = (this.info?.bills || []).map(b => ({ id: b.id, b, open: b.status !== 'paid', at: b.lines.map(l => l.from).filter(isDay).sort()[0] || '' }));
      const rank = x => (x.m ? (x.m.state === 'checking' ? 1 : 0) : (x.b.canPay ? 0 : 1));
      const open = [...rent, ...bills].filter(x => x.open).sort((x, y) => rank(x) - rank(y) || String(x.at).localeCompare(String(y.at)));
      const paid = [...rent, ...bills].filter(x => !x.open).sort((x, y) => String(y.at).localeCompare(String(x.at)));
      return { open, paid };
    },
    shownItems() { return this.tab === 'paid' ? this.items.paid : this.items.open; },
    nextShows() { const d = this.info?.rent?.nextShows; return d ? this.short(d) : ''; },
    openCount() { return this.dueItems.length + this.checking.length; },
    // 15 Dec 2026 (style K2): what is still to pay, oldest first. Rent: one line for the month (its other charges named under it).
    dueItems() {
      const rent = this.rentPayable.map(m => {
        const extra = m.lines.filter(l => l.kind !== 'rent').map(l => l.label);
        return { id: 'r' + m.key, to: '/t/rent/' + m.key, at: m.from, amount: m.toPay, late: m.state === 'late', tag: m.state === 'late' ? 'Late' : `Due by ${this.dueDay(m)}`,
          rejected: m.rejected, waiting: m.waiting,
          lines: [{ icon: 'door', cls: 'rent', label: `Rent · ${m.label}`, sub: this.monthRange(m) + (extra.length ? ` · with ${extra.join(', ').toLowerCase()}` : ''), amount: m.toPay }] };
      });
      const bills = this.payable.map(b => ({ id: b.id, to: '/t/bills/' + b.id, at: b.lines.map(l => l.from).filter(isDay).sort()[0] || '', amount: r2(b.left - b.waiting), late: false,
        tag: b.status === 'partly' ? `${rm(b.left)} left` : 'Unpaid', rejected: b.rejected, waiting: b.waiting,
        lines: b.lines.map(l => ({ icon: this.kindIcon(l.kind), cls: l.kind, label: l.label, sub: this.shortRange(l.from, l.to), amount: l.amount })) }));
      return [...rent, ...bills].sort((x, y) => String(x.at).localeCompare(String(y.at)));
    },
    checking() { return this.info?.checking || []; },
    paidCount() { return this.items.paid.length; },
    // Paid tab: payments grouped by the month they were paid (newest first); "Paid earlier" (no payment) last
    paidGroups() {
      const out = [];
      for (const p of this.info?.paid || []) {
        const label = p.other ? 'Earlier' : /^\d{4}-\d{2}/.test(p.date) ? `${FULL[+p.date.slice(5, 7) - 1]} ${p.date.slice(0, 4)}` : 'Earlier';
        let g = out.find(x => x.label === label); if (!g) out.push(g = { label, pays: [] });
        g.pays.push(p);
      }
      return out;
    },
    dueCount() { return this.payable.length + this.rentPayable.length; },
    ref() { return bookingRef(); },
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
    dayLong(d) { return short(d, true); },
    short(d) { return short(d, String(d || '').slice(0, 4) !== String(new Date().getFullYear())); },
    // 15 Dec 2026: an RC receipt from the Paid tab, drawn from the values the PMS printed (lib/receipt-pdf.js)
    holdLinks(e) { if (this.demo && e.target.closest('a')) e.preventDefault(); },
    async openReceipt(no) {
      if (this.demo) return;
      this.rcBusy = no; this.rcError = '';
      try {
        const [r, pdf] = await Promise.all([tcall('receipt', { no }), import('@/lib/receipt-pdf.js')]);
        const url = URL.createObjectURL(new Blob([await pdf.buildReceiptPdf(r.values)], { type: 'application/pdf' }));
        this.closeReceipt();
        this.rcView = { url, items: [{ name: `Receipt ${no}.pdf`, mimeType: 'application/pdf', url }] };
      } catch (e) {
        if (e.signedOut) return this.$router.replace({ path: '/t/login', query: { note: e.code || 'signin' } });
        this.rcError = `The receipt could not be opened just now: ${e.message || e}`;
      } finally { this.rcBusy = ''; }
    },
    closeReceipt() { if (this.rcView?.url) URL.revokeObjectURL(this.rcView.url); this.rcView = null; },
    async openProof(payId) {
      if (this.demo) return;
      this.rcBusy = payId; this.rcError = '';
      try { const items = proofItems((await tcall('proof', { payId })).files); this.closeReceipt(); this.rcView = { items }; }
      catch (e) {
        if (e.signedOut) return this.$router.replace({ path: '/t/login', query: { note: e.code || 'signin' } });
        this.rcError = `Your file could not be opened just now: ${e.message || e}`;
      } finally { this.rcBusy = ''; }
    },
    // 15 Dec 2026: rent months
    rentIcon(k) { return { rent: 'door', deposit: 'shield', commission: 'user' }[k] || 'doc'; },
    monthRange(m) { return this.range(m.from, m.to); },
    dueDay(m) { return short(m.from, m.from.slice(0, 4) !== String(new Date().getFullYear())); },
    longDay(d) { return short(d, true); },
    rentText(m) { return { paid: 'Paid', checking: 'Being checked', late: 'Late', due: `Due by ${this.dueDay(m)}` }[m.state] || ''; },
    rentChip(m) { return { paid: 'green', checking: 'amber', late: 'red' }[m.state] || 'coral'; },
    // Ticking a month ticks every earlier one; unticking one unticks the later ones (paid in order, api/_rent.js rentPicked)
    toggleRent(m) {
      const list = this.rentPayable, at = list.findIndex(x => x.key === m.key), on = !this.rentPick[m.key];
      this.rentPick = Object.fromEntries(list.map((x, i) => [x.key, on ? i <= at || !!this.rentPick[x.key] : i < at && !!this.rentPick[x.key]]));
    },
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
      this.real = info;
      if (this.demo) return;               // the sample is on screen: leave its ticks and tabs alone
      if (this.paying && !this.payable.length && !(info.rent?.months || []).some(m => m.canPay)) this.stopPay();
      for (const id of Object.keys(this.pick)) if (!this.payable.some(b => b.id === id)) delete this.pick[id];
      // A rent month no longer payable drops out, and with it every later one (they are paid in order)
      const open = this.rentPayable, cut = open.findIndex(m => !this.rentPick[m.key]);
      this.rentPick = Object.fromEntries(open.map((m, i) => [m.key, !!this.rentPick[m.key] && (cut < 0 || i < cut)]));
      if (this.paying && !this.payable.length && !open.length) this.stopPay();
      if (this.tab === 'paid' && !this.paidCount) this.tab = 'open';
      if (this.method && !(this.method === 'qr' ? info.pay?.qr : info.pay?.bank)) this.method = '';
      if (this.acct >= this.accounts.length) this.acct = 0;
    },
    async load() {
      this.loading = true; this.error = '';
      try {
        this.apply(await tcall('bills'));
        // From a bill's page: Pay opens here with just that bill ticked
        const want = String(this.$route.query.pay || ''), wantRent = String(this.$route.query.payRent || '');
        if (want || wantRent) this.$router.replace({ query: {} });
        if (want && this.payable.some(b => b.id === want)) { this.startPay(); this.pick = { [want]: true }; this.rentPick = {}; }
        // 15 Dec 2026: from a rent month's page: that month (and the earlier unpaid ones) ticked
        else if (wantRent && this.rentPayable.some(m => m.key === wantRent)) { this.startPay(); this.pick = {}; this.rentPick = {}; this.toggleRent(this.rentPayable.find(m => m.key === wantRent)); }
      }
      catch (e) { if (e.signedOut) return this.$router.replace({ path: '/t/login', query: { note: e.code || 'signin' } }); this.error = e.message; }
      finally { this.loading = false; }
    },
    // A quiet refresh never takes away a receipt the tenant is sending
    async quiet() {
      if (this.loading || this.up.busy || !this.real) return;
      try { const info = await tcall('bills'); if (JSON.stringify(info) !== JSON.stringify(this.real)) this.apply(info); }
      catch { /* signed out or offline: the next full load handles it */ }
    },
    startPay() {
      this.msg = ''; this.up.error = '';
      this.pick = Object.fromEntries(this.payable.map(b => [b.id, true]));
      // Rent: every month shown is ticked; the tenant may untick the later one
      this.rentPick = Object.fromEntries(this.rentPayable.map(m => [m.key, true]));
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
      const u = this.up, file = u.file; if (!file || u.busy || this.demo) return;
      const billIds = this.picked.map(b => b.id), rentKeys = this.rentPicked.map(m => m.key), method = this.method, amount = this.total, account = this.acct;
      if (!billIds.length && !rentKeys.length) return (u.error = 'Tick at least one bill or rent month to pay.');
      u.error = ''; u.busy = true;
      const bar = fakeProgress(n => (u.pct = n));
      try {
        const s = await tcall('billSlip', { billIds, rentKeys, method, name: file.name, mimeType: file.type, size: file.size });
        await new Promise((resolve, reject) => {
          const x = new XMLHttpRequest();
          x.open('PUT', s.uploadUrl);
          x.onload = () => (x.status >= 200 && x.status < 300 ? resolve() : reject(new Error('The upload failed. Please try again.')));
          x.onerror = () => reject(new Error('The upload failed. Check your connection and try again.'));
          x.send(file);
        });
        const info = await tcall('billPaid', { billIds, rentKeys, method, account, payId: s.payId, month: s.month, sig: s.sig });
        await bar.done();
        this.paying = false; this.clearSlip(); this.apply(info);
        this.msg = `Receipt for ${rm(amount)} sent. Widebed will check it and mark ${rentKeys.length && !billIds.length ? 'the rent' : 'your bill' + (rentKeys.length ? 's and rent' : '')} paid.`;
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
/* .card.due, not .due: the timeline items also have the class "due" */
.card.due { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.card.due .amount { line-height: 1.15; }
.bl { display: flex; flex-direction: column; gap: 14px; padding: 18px; color: inherit; text-decoration: none; transition: box-shadow .15s, transform .15s; }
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
/* 15 Dec 2026: rent months (door icon, purple so they stand apart from the utilities) */
.bl-ic.rent { color: #6a45c2; } .bl-ic.deposit { color: #5b7a8c; } .bl-ic.commission { color: var(--mute); }
.bl-k.rent { color: #6a45c2; }
.bubble.rent { background: #efe9fb; color: #6a45c2; }
.tag.red { background: var(--bad-bg); color: var(--bad); }
.bl-grid { display: grid; gap: 16px; }
/* 15 Dec 2026 (Khairul): one column on every screen (two columns left gaps or empty space in the shorter card) */
.lease-note { margin: -4px 4px 0; }
/* 15 Dec 2026 (style J1): Paid timeline. A line down the left, a dot per payment (green = has a receipt, grey = none) */
.tl-grp { margin: 6px 4px -4px; font-size: 12px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--mute); }
.tl { position: relative; display: grid; gap: 14px; padding-left: 24px; }
.tl::before { content: ''; position: absolute; left: 7px; top: 8px; bottom: 8px; width: 2px; border-radius: 2px; background: var(--line-2); }
.ti { position: relative; }
.ti::before { content: ''; position: absolute; left: -22px; top: 18px; width: 10px; height: 10px; border-radius: 50%; background: #fff; border: 3px solid var(--ok); }
.ti.no::before { border-color: #c9bdb6; }
/* 15 Dec 2026 (style K2): To pay dots: due coral, late red, being checked amber */
.ti.due::before { border-color: var(--accent); } .ti.late::before { border-color: var(--bad); } .ti.wait::before { border-color: #d9a52c; }
.ti-link { display: block; color: inherit; text-decoration: none; transition: box-shadow .15s, transform .15s; }
.ti-link:hover { box-shadow: 0 0 0 1.5px #eee3dd, 0 6px 18px #0000000f; } .ti-link:active { transform: scale(.99); }
.ti-link .tih { margin-bottom: 6px; }
.ti-note { display: flex; align-items: flex-start; gap: 6px; margin: 4px 0 8px; font-size: 13px; font-weight: 600; }
.ti-note > span:first-child { flex: none; margin-top: 1px; }
.ti-note.wait { color: var(--warn); } .ti-note.bad { color: var(--bad); font-weight: 500; }
.ti-card { padding: 14px 16px 6px; }
.tih { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.tih > b { font-size: 17px; font-weight: 800; }
.ti-rc { display: inline-flex; align-items: center; gap: 2px; border: 1px solid var(--line-2); border-radius: 999px; background: none; padding: 5px 12px; font: 700 13.5px var(--font); color: var(--accent-ink); cursor: pointer; }
.ti-when { margin: 2px 0 6px; }
.ti-proof { display: inline-flex; align-items: center; gap: 6px; margin: 0 0 10px; border: 1px solid var(--line-2); border-radius: 999px; background: none; padding: 5px 12px; font: 700 13.5px var(--font); color: var(--accent-ink); cursor: pointer; }
.ti-ln { display: flex; align-items: center; gap: 10px; padding: 9px 0; color: inherit; text-decoration: none; border-top: 1px dashed var(--line); }
.ti-ln .bl-ic { width: 30px; height: 30px; border-radius: 9px; }
.ti-w { flex: 1; min-width: 0; display: grid; gap: 1px; }
.ti-w b { font-size: 14.5px; font-weight: 600; } .ti-w small { font-size: 12.5px; color: var(--mute); }
.ti-ln .num { font-size: 14.5px; font-weight: 600; white-space: nowrap; }
/* 23 Dec 2026: bill lines look tappable (arrow; a tint under the mouse) */
.ti-go { display: inline-flex; flex: none; color: var(--mute); }
@media (hover: hover) { .ti-ln:hover, .ti-rc:hover { background: #fbf1ec; } .ti-ln:hover { margin: 0 -8px; padding-left: 8px; padding-right: 8px; border-radius: 10px; } .ti-ln:hover .ti-go { color: var(--accent-ink); } }
.bl-what { flex: 1; min-width: 0; display: grid; gap: 1px; }
.bl-what b { font-size: 15px; font-weight: 700; }
.bl-what small { font-size: 13px; color: var(--mute); }
.bl-lines .num { font-weight: 700; font-size: 15px; white-space: nowrap; }
.bl-wait { display: flex; align-items: center; gap: 8px; margin: 0; padding: 10px 12px; border-radius: 12px; background: var(--warn-bg); color: var(--warn); font-size: 13.5px; font-weight: 600; }
.bl-rej { align-items: flex-start; background: var(--bad-bg); color: var(--bad); font-weight: 500; }
.bl-rej > span:first-child { flex: none; margin-top: 2px; }
.bl-foot { display: flex; align-items: center; gap: 8px; padding-top: 12px; margin-top: auto; border-top: 1px solid var(--line); font-size: 14px; font-weight: 700; color: var(--accent-ink); }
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
