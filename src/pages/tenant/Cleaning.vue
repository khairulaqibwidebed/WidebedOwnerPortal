<template>
  <div class="stack lg">
    <!-- Tenant portal, Cleaning (api/tenant.js -> api/_cleaning.js). Dec 2026: asked one question per screen. Rules, prices and payment logic unchanged. -->
    <!-- The title comes in with the page (inside the Loader): a new request opens on its own step title instead, so a title shown
         while loading would vanish the moment the answer arrives. Shown here only with an error. -->
    <div class="page-head" v-if="error"><h1 class="hi">Cleaning</h1><p class="soft">Ask for a cleaning of your unit during your stay.</p></div>
    <Loader :loading="loading" :error="error" :count="2" :rows="3" @retry="load">
      <div v-if="info" class="stack">
        <div class="page-head" v-if="!mode || !info.enabled"><h1 class="hi">Cleaning</h1><p class="soft">Ask for a cleaning of your unit during your stay.</p></div>
        <div v-if="msg" class="ok pop" role="status">✓ {{ msg }}</div>

        <!-- The current (or last) request -->
        <section class="card pad stack" v-if="r && mode !== 'change'">
          <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap">
            <b style="font-size: 17px">{{ r.status === 'done' || r.status === 'cancelled' || r.status === 'rejected' ? 'Your last cleaning' : 'Your cleaning' }}</b>
            <span class="tag" :class="chipOf(r)" style="margin-left: auto">{{ statusText(r) }}</span>
          </div>
          <div class="mini">
            <div><small>Day</small><b>{{ dayText(r.date) }}</b></div>
            <div><small>Time</small><b>{{ r.slotLabel }}{{ r.slotTime ? ' · ' + r.slotTime : '' }}</b></div>
            <div><small>Cleaning</small><b>{{ r.typeLabel }}</b></div>
            <div v-if="r.payMethod"><small>Payment</small><b>{{ payText(r) }}</b></div>
          </div>
          <div class="steps" v-if="['pending', 'assigned', 'done'].includes(r.status)">
            <div v-for="(s, i) in progress" :key="i" class="step" :class="s.state"><i v-html="s.state === 'done' ? icon('check', 15, 3) : String(i + 1)"></i>{{ s.label }}</div>
          </div>
          <p class="soft small" v-if="r.status === 'pending'">Widebed will confirm your cleaning soon.{{ r.payMethod === 'qr' && !r.paid ? ' You pay by QR once it is accepted.' : '' }}</p>
          <p class="soft small" v-if="r.status === 'assigned' && r.payMethod === 'cash'">Please pay {{ rm(r.amount) }} in cash to the housekeeper after the cleaning.</p>
          <p class="err" v-if="r.rejectReason">Reason: {{ r.rejectReason }}</p>
          <p class="soft small" v-if="r.status === 'rejected' && r.paid">You have already paid, so please pick another day below.</p>
          <p class="soft small" v-if="r.changeUntil && (r.canChange || r.canCancel)">You can {{ r.canCancel ? 'change or cancel' : 'change' }} it until {{ when(r.changeUntil) }}.</p>
          <p class="soft small" v-else-if="['pending', 'assigned'].includes(r.status) && !r.canChange">It starts in less than 24 hours. To change it, please contact Widebed.</p>
          <div v-if="formErr && !mode" class="err pop">{{ formErr }}</div>
          <div class="btn-row" v-if="r.canChange || r.canCancel">
            <button type="button" class="btn light sm" v-if="r.canChange" :disabled="busy" @click="startChange">{{ r.status === 'rejected' ? 'Pick another day' : 'Change day or time' }}</button>
            <button type="button" class="btn line sm" v-if="r.canCancel" :disabled="busy" @click="ask = true">Cancel cleaning</button>
          </div>
        </section>

        <!-- QR: only after Widebed accepts -->
        <section class="card pad" v-if="r && r.needsPay && mode !== 'change'" style="display: grid; gap: 16px; justify-items: center; text-align: center">
          <div><p class="soft">Please pay</p><div class="amount num">{{ rm(r.amount) }}</div><p class="soft small" v-if="info.pay">to {{ info.pay.accountName || 'Widebed' }}</p></div>
          <template v-if="info.pay && info.pay.qr">
            <div class="qr-box"><img :src="info.pay.qr" alt="Widebed payment QR code" /></div>
            <a class="btn line sm" :href="info.pay.qr" :download="'Widebed-QR' + qrExt"><span v-html="icon('download', 18)"></span>Save QR to my phone</a>
            <ol class="qr-steps"><li>Scan it with your bank app, or pick the saved QR from your gallery.</li><li>Pay exactly {{ rm(r.amount) }}.</li><li>Add the screenshot of your payment below, then tap Confirm payment.</li></ol>
            <label class="upload" :class="{ disabled: up.busy }" for="clSlip" style="width: 100%"><span v-html="icon('upload', 24)"></span><b>{{ up.file ? 'Choose a different screenshot' : 'Add payment screenshot' }}</b><span class="soft small">Picture or PDF, up to 10 MB</span></label>
            <input id="clSlip" type="file" accept="image/*,application/pdf" hidden :disabled="up.busy" @change="pickSlip" />
            <div class="slip-preview" v-if="up.file"><img v-if="up.preview" :src="up.preview" alt="Your payment screenshot" /><span>{{ up.file.name }}</span></div>
            <button type="button" class="btn block" :class="{ 'is-busy': up.busy }" :disabled="!up.file || up.busy" @click="confirmPay">{{ up.busy ? `Sending… ${up.pct}%` : 'Confirm payment' }}</button>
            <p class="soft small" v-if="!up.file">Add the screenshot of your payment first.</p>
            <div class="err pop" v-if="up.error" style="width: 100%">{{ up.error }}</div>
            <p class="soft small">Paid by QR: you can still move it to another day, but not cancel it.</p>
          </template>
          <p class="soft" v-else>The QR is not available right now. Please contact Widebed.</p>
        </section>

        <div class="card pad" v-if="!info.enabled"><p class="soft">{{ info.reason }}</p></div>

        <!-- Ask for a cleaning (or change the day): one step at a time -->
        <form v-else-if="mode" class="stack" @submit.prevent="send" novalidate>
          <!-- The step's heading (Back, progress, question). Sits on the dark photo when it is the first thing on the page. -->
          <div class="step-head stack" style="gap: 8px">
          <div style="display: flex; align-items: center; justify-content: space-between; gap: 10px">
            <button type="button" class="back" style="background: none; border: 0; padding: 0; cursor: pointer; font: inherit" v-if="step > 0 || mode === 'change'" @click="prev"><span v-html="icon('chevl', 20)"></span>Back</button><span v-else></span>
            <div style="display: flex; align-items: center; gap: 10px"><div class="dots" aria-hidden="true"><i v-for="(x, i) in steps" :key="x" :class="{ on: i === step, done: i < step }"></i></div><span class="soft small">Step {{ step + 1 }} of {{ steps.length }}</span></div>
          </div>
          <p class="soft small" v-if="mode === 'change'">Choosing a new day and time. Widebed will confirm it again.{{ r && r.paid ? ' Your QR payment stays with this cleaning.' : '' }}</p>
          <template v-if="pickable.length">
            <h1 class="hi" v-if="cur === 'day'">Which day should we clean?</h1>
            <div v-else-if="cur === 'time'"><h1 class="hi">What time suits you?</h1><p class="soft">{{ dayText(f.date) }} · <button type="button" class="link-btn" @click="step = 0">change day</button></p></div>
            <div v-else-if="cur === 'type'"><h1 class="hi">What kind of cleaning?</h1><p class="soft">{{ dayText(f.date) }} · {{ slotOf ? slotOf.label : '' }}</p></div>
            <h1 class="hi" v-else-if="cur === 'confirm'">{{ mode === 'change' ? 'Send the new time?' : 'Check and send' }}</h1>
          </template>
          </div>
          <div v-if="!pickable.length" class="card pad"><p class="soft">There are no free days to pick during your stay right now. Please try again later or contact Widebed.</p></div>

          <template v-else>
            <!-- 1. Day -->
            <template v-if="cur === 'day'">
              <section class="card pad stack">
                <div class="cal-bar">
                  <button type="button" class="cal-nav" :disabled="page <= 0" aria-label="Earlier month" @click="page--" v-html="icon('chevl', 20)"></button>
                  <b>{{ monthTitle }}</b>
                  <button type="button" class="cal-nav" :disabled="page >= months.length - 1" aria-label="Later month" @click="page++" v-html="icon('chev', 20)"></button>
                </div>
                <div class="cal-grid"><span class="cal-dow" v-for="w in DOW" :key="w">{{ w }}</span>
                  <template v-for="(c, i) in cells" :key="i">
                    <span v-if="!c"></span>
                    <button v-else type="button" class="cal-day" :class="{ on: f.date === c.d, off: !c.ok }" :disabled="!c.ok" :aria-pressed="String(f.date === c.d)" :aria-label="dayText(c.d)" @click="pickDay(c.d)">{{ +c.d.slice(8, 10) }}</button>
                  </template>
                </div>
                <p class="soft small">Grey days are full or outside your stay.</p>
              </section>
              <div class="card" style="padding: 14px 16px; display: flex; gap: 12px; align-items: center" v-if="f.date"><span class="bubble sm" v-html="icon('cal', 20)"></span><div><span class="soft small">You picked</span><b style="display: block">{{ dayText(f.date) }}</b></div></div>
            </template>

            <!-- 2. Time -->
            <template v-if="cur === 'time'">
              <button v-for="(s, i) in info.slots" :key="s.id" type="button" class="choice" :class="{ on: f.slotId === s.id }" :disabled="!(freeOf(f.date, s.id) > 0)" :aria-pressed="String(f.slotId === s.id)" @click="f.slotId = s.id">
                <span class="bubble" :class="i === 0 ? '' : 'amber'" v-html="icon(i === 0 ? 'sun' : 'sunset')"></span>
                <span><b>{{ s.label }}</b><span class="soft">{{ isCurrent(f.date, s.id) ? 'Your current time' : freeOf(f.date, s.id) > 0 ? (s.time || 'Available') : 'Full' }}</span></span>
                <span class="tick" v-html="f.slotId === s.id ? icon('check', 16, 3) : ''"></span>
              </button>
              <div class="note"><span v-html="icon('info', 20)"></span><span>You can change the day or time up to 24 hours before. Widebed confirms every cleaning.</span></div>
            </template>

            <!-- 3. Type (only when there is more than one) -->
            <template v-if="cur === 'type'">
              <button v-for="(t, i) in info.types" :key="t.id" type="button" class="choice" :class="{ on: f.typeId === t.id }" :aria-pressed="String(f.typeId === t.id)" @click="f.typeId = t.id" style="align-items: flex-start">
                <span class="bubble" v-html="icon(i === 0 ? 'broom' : 'sparkle')"></span>
                <span style="flex: 1"><b>{{ t.label }}</b><span class="soft small" v-if="t.add">{{ t.add > 0 ? `Costs ${rm(t.add)} more than standard.` : `Costs ${rm(-t.add)} less than standard.` }}</span>
                  <b class="num" style="color: var(--accent-ink); margin-top: 6px; font-size: 15px" v-if="info.pay && info.pay.amount != null">{{ rm(Math.max(0, Number(info.pay.amount) + (Number(t.add) || 0))) }}</b></span>
                <span class="tick" v-html="f.typeId === t.id ? icon('check', 16, 3) : ''"></span>
              </button>
            </template>

            <!-- 4. Check and send -->
            <template v-if="cur === 'confirm'">
              <section class="card pad" style="padding-top: 6px; padding-bottom: 6px">
                <div class="kv"><span>Day</span><span>{{ dayText(f.date) }}</span></div>
                <div class="kv"><span>Time</span><span>{{ slotOf ? slotOf.label + (slotOf.time ? ' · ' + slotOf.time : '') : '' }}</span></div>
                <div class="kv" v-if="mode === 'new' && chosenType"><span>Cleaning</span><span>{{ chosenType.label }}</span></div>
                <template v-if="mode === 'new' && total != null">
                  <div class="bill"><div><span>Standard cleaning</span><b>{{ rm(info.pay.amount) }}</b></div><div v-if="chosenType && chosenType.add"><span>{{ chosenType.label }} ({{ chosenType.add > 0 ? 'extra' : 'less' }})</span><b>{{ (chosenType.add > 0 ? '+ ' : '- ') + rm(Math.abs(chosenType.add)) }}</b></div></div>
                  <div class="total"><b>Total</b><b class="num">{{ rm(total) }}</b></div>
                </template>
              </section>
              <template v-if="mode === 'new'">
                <div class="stack" style="gap: 10px"><span class="label" style="margin: 0">How will you pay?</span>
                  <button type="button" class="choice" :class="{ on: f.payMethod === 'cash' }" :aria-pressed="String(f.payMethod === 'cash')" @click="f.payMethod = 'cash'" style="padding: 14px"><span class="bubble sm" v-html="icon('cash', 20)"></span><span><b>Cash</b><span class="soft small">Pay the housekeeper after the cleaning</span></span><span class="tick" v-html="f.payMethod === 'cash' ? icon('check', 16, 3) : ''"></span></button>
                  <button type="button" class="choice" :class="{ on: f.payMethod === 'qr' }" :disabled="!(info.pay && info.pay.qrOk)" :aria-pressed="String(f.payMethod === 'qr')" @click="f.payMethod = 'qr'" style="padding: 14px"><span class="bubble sm" v-html="icon('qr', 20)"></span><span><b>QR{{ info.pay && info.pay.qrOk ? '' : ' (not available)' }}</b><span class="soft small">Pay by QR after Widebed accepts it</span></span><span class="tick" v-html="f.payMethod === 'qr' ? icon('check', 16, 3) : ''"></span></button>
                  <p class="soft small">A cleaning paid by QR can be moved to another day, but not cancelled.</p>
                </div>
                <div class="field"><label for="clPhone">Phone number (you can skip this)</label><input id="clPhone" v-model.trim="f.phone" type="tel" inputmode="tel" maxlength="30" placeholder="So our housekeeper can contact you" /></div>
                <div class="field"><label for="clNotes">Anything we should know? (you can skip this)</label><textarea id="clNotes" v-model="f.notes" maxlength="500" rows="3" placeholder="e.g. Please focus on the kitchen"></textarea></div>
                <p class="soft small" v-if="info.note">{{ info.note }}</p>
              </template>
            </template>

            <div v-if="formErr" class="err pop" role="alert">{{ formErr }}</div>
            <!-- At the end of the page, not floating over the calendar -->
            <div class="step-act">
              <button v-if="cur !== 'confirm'" type="button" class="btn block" :disabled="!canNext" @click="next">Next<span v-html="icon('chev', 20)"></span></button>
              <button v-else class="btn block" :class="{ 'is-busy': busy }" :disabled="busy">{{ busy ? 'Sending…' : mode === 'change' ? 'Send new time' : 'Send my request' }}</button>
            </div>
          </template>
        </form>
      </div>
    </Loader>
    <Teleport to="body"><Transition name="sheet"><ConfirmDialog v-if="ask" title="Cancel this cleaning?" text="Widebed will be told straight away." ok-label="Cancel cleaning" cancel-label="Keep it" busy-label="Cancelling…" :busy="busy" @cancel="ask = false" @confirm="cancel" /></Transition></Teleport>
  </div>
</template>

<script>
import Loader from '@/components/Loader.vue';
import ConfirmDialog from '@/components/ConfirmDialog.vue';
import { tcall } from '@/lib/tenant.js';
import { live } from '@/lib/live.js';
import { keepDraft, takeDraft } from '@/lib/drafts.js';
import { rm, dateTime } from '@/lib/format.js';
import { icon } from '@/lib/icons.js';

// Weeks start on Monday, the same as the booking calendar (Dec 2026)
const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DOWL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const STATUS = { pending: 'Waiting for Widebed', assigned: 'Accepted', done: 'Done', rejected: 'Not accepted', cancelled: 'Cancelled' };
const addD = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const blank = () => ({ date: '', slotId: '', typeId: '', payMethod: 'cash', phone: '', notes: '' });

export default {
  components: { Loader, ConfirmDialog },
  data() { return { DOW, loading: true, error: '', info: null, mode: '', f: blank(), page: 0, step: 0, busy: false, formErr: '', msg: '', ask: false, up: { busy: false, pct: 0, error: '', file: null, preview: '' }, rm }; },
  computed: {
    // Price for the chosen type: the unit's base price + the type's price (never below RM0)
    chosenType() { return (this.info?.types || []).find(x => x.id === this.f.typeId) || null; },
    total() {
      const base = this.info?.pay?.amount;
      if (base == null) return null;
      const t = (this.info.types || []).find(x => x.id === this.f.typeId);
      return Math.max(0, Math.round((Number(base) + (Number(t?.add) || 0)) * 100) / 100);
    },
    r() { return this.info?.request || null; },
    // { date: { slotId: free } } and the days with at least one free session
    free() { return Object.fromEntries((this.info?.days || []).map(x => [x.date, x.slots])); },
    pickable() { return (this.info?.days || []).filter(x => Object.keys(x.slots).some(s => this.freeOf(x.date, s) > 0)).map(x => x.date); },
    months() { const d = this.info?.days || []; if (!d.length) return []; const out = []; for (let m = d[0].date.slice(0, 7); m <= d[d.length - 1].date.slice(0, 7); m = addD(m + '-28', 7).slice(0, 7)) out.push(m); return out; },
    monthTitle() { const m = this.months[this.page]; return m ? `${MONTH[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}` : ''; },
    cells() {
      const m = this.months[this.page]; if (!m) return [];
      const start = m + '-01', out = Array((new Date(start + 'T00:00:00Z').getUTCDay() + 6) % 7).fill(null), ok = new Set(this.pickable);
      for (let d = start; d.slice(0, 7) === m; d = addD(d, 1)) out.push({ d, ok: ok.has(d) });
      return out;
    },
    // Dec 2026: one question per screen. New request: day, time, type (only when there is a choice), check and send. Change: day, time, send.
    steps() { return this.mode === 'change' ? ['day', 'time', 'confirm'] : ['day', 'time', ...((this.info?.types || []).length > 1 ? ['type'] : []), 'confirm']; },
    cur() { return this.steps[Math.min(this.step, this.steps.length - 1)]; },
    canNext() { return this.cur === 'day' ? !!this.f.date : this.cur === 'time' ? !!this.f.slotId : this.cur === 'type' ? !!this.f.typeId : true; },
    slotOf() { return (this.info?.slots || []).find(s => s.id === this.f.slotId) || null; },
    // Where the request is: asked -> confirmed -> (paid by QR) -> cleaning day
    progress() {
      const r = this.r; if (!r) return [];
      const qr = r.payMethod === 'qr', st = r.status, acc = st === 'assigned' || st === 'done';
      const out = [{ label: 'You asked for a cleaning', state: 'done' }, { label: acc ? 'Widebed accepted it' : 'Widebed confirms it', state: acc ? 'done' : 'now' }];
      if (qr) out.push({ label: r.paid ? 'Paid by QR' : 'Pay by QR', state: r.paid ? 'done' : acc ? 'now' : '' });
      out.push({ label: st === 'done' ? 'Cleaned' : `We clean on ${this.dayText(r.date).split(',')[0]}`, state: st === 'done' ? 'done' : acc && (!qr || r.paid) ? 'now' : '' });
      return out;
    },
    qrExt() { return /^data:image\/jpe?g/.test(this.info?.pay?.qr || '') ? '.jpg' : '.png'; }
  },
  mounted() {
    // The choices and the step are kept over a reload (lib/drafts.js). The payment screenshot is not.
    this.dropDraft = keepDraft('cleaning', () => (this.mode && !this.busy && this.f.date ? { mode: this.mode, step: this.step, f: { ...this.f } } : null), () => this.busy || this.up.busy);
    this.load();
    // Near-live: after every live check (about every 10 s) the cleaning is asked for again quietly (lib/live.js)
    this.$watch(() => live.at, () => this.quiet());
  },
  unmounted() { this.dropDraft?.(); if (this.up.preview) URL.revokeObjectURL(this.up.preview); },
  methods: {
    dayText(d) { return d ? `${DOWL[new Date(d + 'T00:00:00Z').getUTCDay()]}, ${+d.slice(8, 10)} ${MONTH[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}` : ''; },
    when: dateTime,
    // " (+RM 50.00)" after a type that costs more or less than the base (2 Dec 2026)
    addLabel(t) { const a = Number(t.add) || 0; return a ? ` (${a > 0 ? '+' : '-'}${rm(Math.abs(a))})` : ''; },
    statusText(r) { return r.status === 'assigned' && r.needsPay ? 'Accepted: please pay' : STATUS[r.status] || r.status; },
    chipOf(r) { return r.status === 'done' || (r.status === 'assigned' && !r.needsPay) ? 'green' : r.status === 'pending' || r.needsPay ? 'amber' : ''; },
    payText(r) {
      const a = r.amount != null ? rm(r.amount) + ' · ' : '';
      if (r.payMethod === 'cash') return a + 'Cash after the cleaning';
      if (!r.paid) return a + 'QR, after it is accepted';
      return a + (r.payStatus === 'Checked' ? 'Paid by QR' : 'Paid by QR, being checked');
    },
    // 2 Dec 2026: when changing, the cleaning's own day and time can't be picked again (rejected ones may pick it)
    isCurrent(d, s) { const r = this.r; return this.mode === 'change' && !!r && ['pending', 'assigned'].includes(r.status) && r.date === d && r.slotId === s; },
    freeOf(d, s) { return this.isCurrent(d, s) ? 0 : this.free[d]?.[s] || 0; },
    pickDay(d) { this.f.date = d; if (!(this.freeOf(d, this.f.slotId) > 0)) this.f.slotId = ''; },
    apply(info) {
      this.info = info;
      this.mode = info.enabled && info.canNew ? 'new' : '';
      this.f = blank(); this.page = 0; this.step = 0;
      if (info.types?.length === 1) this.f.typeId = info.types[0].id;
    },
    async load() {
      this.loading = true; this.error = '';
      try { this.apply(await tcall('cleaning')); this.putBack(takeDraft('cleaning')); }
      catch (e) { if (e.signedOut) return this.$router.replace({ path: '/t/login', query: { note: e.code || 'signin' } }); this.error = e.message; }
      finally { this.loading = false; }
    },
    // A saved draft is checked against what is free now; anything no longer possible goes back to that step
    putBack(d) {
      if (!d?.f || !this.info.enabled) return;
      if (d.mode === 'change' ? !this.r?.canChange : !this.info.canNew) return;
      this.mode = d.mode === 'change' ? 'change' : 'new';
      const f = { ...blank(), ...this.f, ...d.f };
      if (!this.pickable.includes(f.date)) { f.date = ''; f.slotId = ''; }
      else if (!(this.freeOf(f.date, f.slotId) > 0)) f.slotId = '';
      if (!(this.info.types || []).some(t => t.id === f.typeId)) f.typeId = this.info.types?.length === 1 ? this.info.types[0].id : '';
      if (f.payMethod === 'qr' && !this.info.pay?.qrOk) f.payMethod = 'cash';
      this.f = f;
      const missing = this.steps.findIndex(s => (s === 'day' && !f.date) || (s === 'time' && !f.slotId) || (s === 'type' && !f.typeId));
      this.step = Math.max(0, Math.min(Number(d.step) || 0, this.steps.length - 1, missing < 0 ? Infinity : missing));
      this.page = Math.max(0, this.months.indexOf(f.date.slice(0, 7)));
      if (d.f.date && (!f.date || !f.slotId)) this.formErr = 'The time you picked is no longer free. Please choose again.';
    },
    // A quiet refresh never takes away what the tenant is doing: while they pick a day, time or type, pay or confirm a cancel,
    // only the data under the form changes (free days, status), and a day or time that was just taken is cleared with a note.
    // Otherwise the page redraws as on opening.
    async quiet() {
      if (this.loading || this.busy || this.up.busy || !this.info) return;
      try {
        const info = await tcall('cleaning');
        if (JSON.stringify(info) === JSON.stringify(this.info)) return;
        const doing = this.ask || this.up.file || (this.mode && (this.step > 0 || this.f.date || this.f.slotId || this.mode === 'change'));
        if (!doing) return this.apply(info);
        this.info = info;
        if (this.mode && this.f.date && !this.pickable.includes(this.f.date)) { this.f.date = ''; this.f.slotId = ''; this.step = 0; this.formErr = 'The day you picked was just taken. Please choose another.'; }
        else if (this.mode && this.f.slotId && !(this.freeOf(this.f.date, this.f.slotId) > 0)) { this.f.slotId = ''; this.step = Math.min(this.step, this.steps.indexOf('time')); this.formErr = 'The time you picked was just taken. Please choose another.'; }
      } catch { /* signed out or offline: the next full load handles it */ }
    },
    startChange() { this.f = blank(); this.page = 0; this.step = 0; this.formErr = ''; this.msg = ''; this.mode = 'change'; },
    next() { this.formErr = ''; if (this.canNext) { this.step = Math.min(this.step + 1, this.steps.length - 1); window.scrollTo({ top: 0, behavior: 'smooth' }); } },
    prev() { this.formErr = ''; if (this.step > 0) this.step--; else if (this.mode === 'change') this.mode = ''; },
    icon,
    async run(action, body, done) {
      this.busy = true; this.formErr = ''; this.msg = '';
      try { this.apply(await tcall(action, body)); this.msg = done; window.scrollTo({ top: 0, behavior: 'smooth' }); return true; }
      catch (e) {
        if (e.signedOut) { this.$router.replace({ path: '/t/login', query: { note: e.code || 'signin' } }); return false; }
        this.formErr = e.message; if (e.status === 409) this.load();
        return false;
      } finally { this.busy = false; }
    },
    send() {
      const f = this.f;
      if (!f.date) return (this.formErr = 'Please choose a day.');
      if (!f.slotId) return (this.formErr = 'Please choose a time.');
      if (this.mode === 'change') return this.run('cleaningChange', { date: f.date, slotId: f.slotId }, 'New time sent. Widebed will confirm it.');
      if (!f.typeId) return (this.formErr = 'Please choose the type of cleaning.');
      if (!f.payMethod) return (this.formErr = 'Please choose how you will pay.');
      return this.run('cleaningRequest', { ...f }, 'Cleaning requested. Widebed will confirm it soon.');
    },
    async cancel() { await this.run('cleaningCancel', {}, 'Cleaning cancelled.'); this.ask = false; },
    // Keep the picked screenshot (with a preview) until Confirm payment
    pickSlip(e) {
      const file = e.target.files?.[0]; e.target.value = '';
      const u = this.up; if (!file) return;
      u.error = '';
      if (!/^image\//.test(file.type) && file.type !== 'application/pdf') return (u.error = 'Choose a picture or PDF of your payment.');
      if (file.size > 10 * 1024 * 1024) return (u.error = 'That file is too big (10 MB at most).');
      if (u.preview) URL.revokeObjectURL(u.preview);
      u.file = file; u.preview = /^image\//.test(file.type) ? URL.createObjectURL(file) : '';
    },
    // QR screenshot straight to Drive (the server opens the upload), then the payment is recorded
    async confirmPay() {
      const u = this.up, file = u.file; if (!file || u.busy) return;
      u.error = ''; u.busy = true; u.pct = 0;
      try {
        const s = await tcall('cleaningSlip', { name: file.name, mimeType: file.type, size: file.size });
        await new Promise((resolve, reject) => {
          const x = new XMLHttpRequest();
          x.open('PUT', s.uploadUrl);
          x.upload.onprogress = ev => { if (ev.lengthComputable) u.pct = Math.round(ev.loaded / ev.total * 100); };
          x.onload = () => (x.status >= 200 && x.status < 300 ? resolve() : reject(new Error('The upload failed. Please try again.')));
          x.onerror = () => reject(new Error('The upload failed. Check your connection and try again.'));
          x.send(file);
        });
        this.apply(await tcall('cleaningPaid', { payId: s.payId, month: s.month, sig: s.sig }));
        if (u.preview) URL.revokeObjectURL(u.preview);
        u.file = null; u.preview = '';
        this.msg = 'Payment received. Our team will check it.';
      } catch (err) {
        if (err.signedOut) return this.$router.replace({ path: '/t/login', query: { note: err.code || 'signin' } });
        u.error = err.message;
      } finally { u.busy = false; }
    }
  }
};
</script>

<style scoped>
.qr-steps { text-align: left; margin: 0; padding-left: 22px; font-size: 14.5px; display: grid; gap: 4px; width: 100%; }
.upload.disabled { opacity: .5; pointer-events: none; }
.choice > span:nth-child(2) { display: grid; gap: 2px; }
</style>
