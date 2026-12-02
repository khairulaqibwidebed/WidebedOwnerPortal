<template>
  <div>
    <!-- 2 Dec 2026: Tenant portal Stage 2, Cleaning (api/tenant.js -> api/_cleaning.js). Replaces the old PMS cleaning links. -->
    <h1 class="page-h">Cleaning</h1>
    <p class="page-sub">Ask for a cleaning of your unit during your stay.</p>
    <Loader :loading="loading" :error="error" :count="2" :rows="3" @retry="load">
      <template v-if="info">
        <div v-if="msg" class="ok pop">{{ msg }}</div>

        <!-- The current (or last) request -->
        <div class="card" v-if="r">
          <div class="cl-head"><b>{{ r.status === 'done' || r.status === 'cancelled' || r.status === 'rejected' ? 'Last cleaning request' : 'Your cleaning' }}</b>
            <span class="chip" :class="chipOf(r)">{{ statusText(r) }}</span></div>
          <div class="row"><span>Day</span><span>{{ dayText(r.date) }}</span></div>
          <div class="row"><span>Time</span><span>{{ r.slotLabel + (r.slotTime ? ' (' + r.slotTime + ')' : '') }}</span></div>
          <div class="row"><span>Cleaning</span><span>{{ r.typeLabel }}</span></div>
          <div class="row" v-if="r.payMethod"><span>Payment</span><span>{{ payText(r) }}</span></div>
          <p class="hint" v-if="r.status === 'pending'">Widebed will confirm your cleaning soon.{{ r.payMethod === 'qr' && !r.paid ? ' You pay by QR once it is accepted.' : '' }}</p>
          <p class="hint" v-if="r.status === 'assigned' && r.payMethod === 'cash'">Please pay {{ rm(r.amount) }} in cash to the housekeeper after the cleaning.</p>
          <p class="err" v-if="r.rejectReason">Reason: {{ r.rejectReason }}</p>
          <p class="hint" v-if="r.status === 'rejected' && r.paid">You have already paid, so please pick another day below.</p>
          <p class="hint" v-if="r.changeUntil && (r.canChange || r.canCancel)">You can {{ r.canCancel ? 'change or cancel' : 'change' }} it until {{ when(r.changeUntil) }}.</p>
          <p class="hint" v-else-if="['pending', 'assigned'].includes(r.status) && !r.canChange">It starts in less than 24 hours. To change it, please contact Widebed.</p>
          <div v-if="formErr && mode !== 'new' && mode !== 'change'" class="err pop">{{ formErr }}</div>
          <div class="cl-acts" v-if="mode !== 'change' && (r.canChange || r.canCancel)">
            <button type="button" class="btn ghost small" v-if="r.canChange" :disabled="busy" @click="startChange">{{ r.status === 'rejected' ? 'Pick another day' : 'Change day or time' }}</button>
            <button type="button" class="btn ghost small" v-if="r.canCancel" :disabled="busy" @click="ask = true">Cancel cleaning</button>
          </div>

          <!-- QR: only after Widebed accepts -->
          <div class="cl-qr" v-if="r.needsPay">
            <b>Pay by QR to confirm</b>
            <template v-if="info.pay && info.pay.qr">
              <img :src="info.pay.qr" alt="Widebed payment QR" class="cl-qr-img" />
              <div class="cl-qr-amt">{{ rm(r.amount) }}</div>
              <div class="hint center">to {{ info.pay.accountName || 'Widebed' }}</div>
              <a class="btn ghost small" :href="info.pay.qr" :download="'Widebed-QR' + qrExt">Save QR</a>
              <ol class="cl-steps"><li>Scan the QR with your banking app, or save it and pick it from your gallery.</li><li>Pay exactly {{ rm(r.amount) }}.</li><li>Choose the screenshot of your payment, then press Confirm payment.</li></ol>
              <!-- 2 Dec 2026: pick the screenshot first; Confirm payment only works once one is picked -->
              <label class="btn ghost block" :class="{ disabled: up.busy }" for="clSlip">{{ up.file ? 'Choose a different screenshot' : 'Choose payment screenshot' }}</label>
              <input id="clSlip" type="file" accept="image/*,application/pdf" hidden :disabled="up.busy" @change="pickSlip" />
              <div class="cl-slip" v-if="up.file">
                <img v-if="up.preview" :src="up.preview" alt="Your payment screenshot" />
                <span>{{ up.file.name }}</span>
              </div>
              <button type="button" class="btn block" :class="{ 'is-busy': up.busy }" :disabled="!up.file || up.busy" @click="confirmPay">{{ up.busy ? `Sending… ${up.pct}%` : 'Confirm payment' }}</button>
              <p class="hint" v-if="!up.file">Choose the screenshot of your payment first.</p>
              <div class="err pop" v-if="up.error">{{ up.error }}</div>
            </template>
            <p class="hint" v-else>The QR is not available right now. Please contact Widebed.</p>
          </div>
        </div>

        <div class="card" v-if="!info.enabled"><p class="hint">{{ info.reason }}</p></div>

        <!-- Pick a day and time: a new request, or a change -->
        <form class="card" v-else-if="mode" @submit.prevent="send" novalidate>
          <div class="cl-head"><b>{{ mode === 'change' ? 'Choose a new day and time' : 'Ask for a cleaning' }}</b>
            <button type="button" class="link-btn" v-if="mode === 'change'" @click="mode = ''">Back</button></div>
          <p class="hint" v-if="mode === 'change'">Widebed will confirm the new time again.{{ r && r.paid ? ' Your QR payment stays with this cleaning.' : '' }}</p>
          <div v-if="!pickable.length" class="hint">There are no free days to pick during your stay right now. Please try again later or contact Widebed.</div>
          <template v-else>
            <label>Day</label>
            <div class="cal-bar">
              <button type="button" class="cal-nav" :disabled="page <= 0" aria-label="Earlier" @click="page--">&#8249;</button>
              <b>{{ monthTitle }}</b>
              <button type="button" class="cal-nav" :disabled="page >= months.length - 1" aria-label="Later" @click="page++">&#8250;</button>
            </div>
            <div class="cal-grid"><span class="cal-dow" v-for="w in DOW" :key="w">{{ w }}</span>
              <template v-for="(c, i) in cells" :key="i">
                <span v-if="!c"></span>
                <button v-else type="button" class="cal-day" :class="{ on: f.date === c.d, off: !c.ok }" :disabled="!c.ok" :aria-pressed="String(f.date === c.d)" :aria-label="dayText(c.d)" @click="pickDay(c.d)">{{ +c.d.slice(8, 10) }}</button>
              </template>
            </div>
            <template v-if="f.date">
              <label>Time</label>
              <div class="cl-slots">
                <button v-for="s in info.slots" :key="s.id" type="button" class="cl-slot" :class="{ on: f.slotId === s.id }" :disabled="!(freeOf(f.date, s.id) > 0)" :aria-pressed="String(f.slotId === s.id)" @click="f.slotId = s.id">
                  <b>{{ s.label }}</b><span>{{ isCurrent(f.date, s.id) ? 'Your current time' : freeOf(f.date, s.id) > 0 ? (s.time || 'Available') : 'Full' }}</span>
                </button>
              </div>
            </template>
            <template v-if="mode === 'new'">
              <template v-if="info.types.length > 1">
                <label for="clType">Type of cleaning</label>
                <select id="clType" v-model="f.typeId"><option value="">Choose one</option><option v-for="t in info.types" :key="t.id" :value="t.id">{{ t.label + addLabel(t) }}</option></select>
              </template>
              <!-- 2 Dec 2026: base (the unit's price) + the chosen type's price -->
              <label>Payment <b v-if="total != null" class="cl-amt">{{ rm(total) }}</b></label>
              <!-- 2 Dec 2026: how the price is made up: the unit's standard price, the chosen type's extra (if any), the total -->
              <div class="cl-bill" v-if="total != null">
                <div><span>Standard cleaning</span><span>{{ rm(info.pay.amount) }}</span></div>
                <div v-if="chosenType && chosenType.add"><span>{{ chosenType.label }} ({{ chosenType.add > 0 ? 'extra' : 'less' }})</span><span>{{ (chosenType.add > 0 ? '+' : '-') + rm(Math.abs(chosenType.add)) }}</span></div>
                <div class="cl-bill-total"><span>Total</span><b>{{ rm(total) }}</b></div>
              </div>
              <div class="seg" :style="{ '--i': f.payMethod === 'qr' ? 1 : 0, '--n': 2 }">
                <button type="button" :class="{ on: f.payMethod === 'cash' }" @click="f.payMethod = 'cash'">Cash</button>
                <button type="button" :class="{ on: f.payMethod === 'qr' }" :disabled="!(info.pay && info.pay.qrOk)" @click="f.payMethod = 'qr'">QR{{ info.pay && info.pay.qrOk ? '' : ' (not available)' }}</button>
              </div>
              <p class="hint">{{ f.payMethod === 'qr' ? 'You pay by QR after Widebed accepts the cleaning.' : f.payMethod === 'cash' ? 'Pay in cash to the housekeeper after the cleaning.' : 'Choose how you will pay.' }}
                A cleaning paid by QR can be moved to another day but not cancelled.</p>
              <label for="clPhone">Phone number (optional)</label>
              <input id="clPhone" v-model.trim="f.phone" type="tel" inputmode="tel" maxlength="30" placeholder="So our housekeeper can contact you" />
              <label for="clNotes">Anything we should know? (optional)</label>
              <textarea id="clNotes" v-model="f.notes" maxlength="500" rows="3" placeholder="e.g. Please focus on the kitchen"></textarea>
              <p class="hint" v-if="info.note">{{ info.note }}</p>
            </template>
            <div v-if="formErr" class="err pop">{{ formErr }}</div>
            <button class="btn block" :class="{ 'is-busy': busy }" :disabled="busy">{{ busy ? 'Sending…' : mode === 'change' ? 'Send new time' : 'Request cleaning' }}</button>
          </template>
        </form>
      </template>
    </Loader>
    <Transition name="sheet"><ConfirmDialog v-if="ask" title="Cancel this cleaning?" text="Widebed will be told straight away." ok-label="Cancel cleaning" cancel-label="Keep it" busy-label="Cancelling…" :busy="busy" @cancel="ask = false" @confirm="cancel" /></Transition>
  </div>
</template>

<script>
import Loader from '@/components/Loader.vue';
import ConfirmDialog from '@/components/ConfirmDialog.vue';
import { tcall } from '@/lib/tenant.js';
import { rm, dateTime } from '@/lib/format.js';

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DOWL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const STATUS = { pending: 'Waiting for confirmation', assigned: 'Accepted', done: 'Done', rejected: 'Not accepted', cancelled: 'Cancelled' };
const addD = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const blank = () => ({ date: '', slotId: '', typeId: '', payMethod: 'cash', phone: '', notes: '' });

export default {
  components: { Loader, ConfirmDialog },
  data() { return { DOW, loading: true, error: '', info: null, mode: '', f: blank(), page: 0, busy: false, formErr: '', msg: '', ask: false, up: { busy: false, pct: 0, error: '', file: null, preview: '' }, rm }; },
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
      const start = m + '-01', out = Array(new Date(start + 'T00:00:00Z').getUTCDay()).fill(null), ok = new Set(this.pickable);
      for (let d = start; d.slice(0, 7) === m; d = addD(d, 1)) out.push({ d, ok: ok.has(d) });
      return out;
    },
    qrExt() { return /^data:image\/jpe?g/.test(this.info?.pay?.qr || '') ? '.jpg' : '.png'; }
  },
  mounted() { this.load(); },
  unmounted() { if (this.up.preview) URL.revokeObjectURL(this.up.preview); },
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
      this.f = blank(); this.page = 0;
      if (info.types?.length === 1) this.f.typeId = info.types[0].id;
    },
    async load() {
      this.loading = true; this.error = '';
      try { this.apply(await tcall('cleaning')); }
      catch (e) { if (e.signedOut) return this.$router.replace({ path: '/login', query: { tab: 'tenant', note: e.code || 'signin' } }); this.error = e.message; }
      finally { this.loading = false; }
    },
    startChange() { this.f = blank(); this.page = 0; this.formErr = ''; this.msg = ''; this.mode = 'change'; },
    async run(action, body, done) {
      this.busy = true; this.formErr = ''; this.msg = '';
      try { this.apply(await tcall(action, body)); this.msg = done; window.scrollTo({ top: 0, behavior: 'smooth' }); return true; }
      catch (e) {
        if (e.signedOut) { this.$router.replace({ path: '/login', query: { tab: 'tenant', note: e.code || 'signin' } }); return false; }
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
        if (err.signedOut) return this.$router.replace({ path: '/login', query: { tab: 'tenant', note: err.code || 'signin' } });
        u.error = err.message;
      } finally { u.busy = false; }
    }
  }
};
</script>

<style scoped>
.cl-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-bottom: 6px; }
.cl-acts { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 10px; }
.cl-qr { margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--line); display: grid; gap: 8px; justify-items: center; text-align: center; }
.cl-qr-img { width: 220px; max-width: 80%; border-radius: 12px; border: 1px solid var(--line); background: #fff; }
.cl-qr-amt { font-size: 22px; font-weight: 700; color: var(--accent); }
.cl-slip { display: grid; gap: 6px; justify-items: center; font-size: 13px; color: var(--mute); overflow-wrap: anywhere; }
.cl-slip img { max-width: 160px; max-height: 220px; border-radius: 10px; border: 1px solid var(--line); }
label.btn.disabled { opacity: .5; pointer-events: none; }
.cl-steps { text-align: left; margin: 4px 0; padding-left: 20px; font-size: 14px; }
.cl-amt { float: right; color: var(--accent); }
.cl-bill { margin: 4px 0 12px; padding: 10px 12px; border: 1px solid var(--line); border-radius: 10px; font-size: 14px; }
.cl-bill > div { display: flex; justify-content: space-between; gap: 10px; padding: 3px 0; color: var(--mute); }
.cl-bill-total { margin-top: 4px; padding-top: 8px !important; border-top: 1px dashed var(--line); color: var(--ink) !important; font-weight: 600; }
.cl-bill-total b { color: var(--accent); }
.cal-bar { display: flex; justify-content: space-between; align-items: center; margin: 6px 0; }
.cal-nav { border: 1px solid var(--line); background: #fff; border-radius: 10px; width: 36px; height: 36px; font-size: 20px; cursor: pointer; }
.cal-nav:disabled { opacity: .4; cursor: default; }
.cal-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 4px; margin-bottom: 10px; }
.cal-dow { font-size: 11px; color: var(--mute); text-align: center; }
.cal-day { aspect-ratio: 1; border: 1px solid var(--line); background: #fff; border-radius: 10px; font: inherit; font-weight: 600; cursor: pointer; }
.cal-day.off { background: #f4f1ef; color: #b9b2ad; border-color: transparent; cursor: default; }
.cal-day.on { background: var(--brand); border-color: var(--brand); color: #fff; }
/* 2 Dec 2026: on a computer the days are short boxes (the page is a 560px column, see App.vue .tenant-page) */
@media (min-width: 600px) { .cal-day { aspect-ratio: auto; height: 48px; } }
.cl-slots { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 8px; margin-bottom: 10px; }
.cl-slot { display: grid; gap: 2px; text-align: left; padding: 10px 12px; border: 1px solid var(--line); border-radius: 12px; background: #fff; font: inherit; cursor: pointer; }
.cl-slot span { font-size: 12px; color: var(--mute); }
.cl-slot.on { border-color: var(--brand); background: #fdece8; }
.cl-slot:disabled { opacity: .5; cursor: default; }
select, textarea { width: 100%; font: inherit; padding: 10px 12px; border: 1px solid var(--line); border-radius: 10px; background: #fff; margin-bottom: 10px; box-sizing: border-box; }
</style>
