<template>
  <div class="stack lg issues-page">
    <!-- Tenant portal, Issues (api/tenant.js -> api/_issues.js): report a problem; Widebed reviews it, then makes a ticket. Owners don't see it. -->
    <div class="page-head is-head">
      <div><h1 class="hi">Issues</h1><p class="soft">{{ summary }}</p></div>
      <button v-if="info && !open && info.canNew" type="button" class="btn report top" @click="start"><span v-html="icon('plus', 20)"></span>Report an issue</button>
    </div>
    <Loader :loading="loading" :error="error" :count="2" :rows="3" @retry="load">
      <div v-if="info" class="stack" :class="{ switched }">
        <div v-if="msg" class="ok pop" role="status">✓ {{ msg }}</div>

        <form v-if="open" class="card pad stack" @submit.prevent="send" novalidate>
          <b style="font-size: 17px">Report an issue</b>
          <div class="field"><label for="isTitle">What is the problem?</label><input id="isTitle" v-model="f.title" maxlength="200" placeholder="e.g. Aircon is leaking" /></div>
          <div class="field"><span class="label" id="isArea">Where is it?</span>
            <div class="chips areas" role="group" aria-labelledby="isArea">
              <button v-for="a in info.areas" :key="a" type="button" :class="{ on: f.area === a }" :aria-pressed="String(f.area === a)" @click="f.area = a">{{ a }}</button>
            </div>
          </div>
          <div class="field"><label for="isBody">What happened?</label><textarea id="isBody" v-model="f.body" maxlength="3000" rows="4" placeholder="When it started and what you have tried"></textarea></div>
          <div class="field"><label for="isPhone">Phone number (you can skip this)</label><input id="isPhone" v-model.trim="f.phone" type="tel" inputmode="tel" maxlength="30" placeholder="So we can contact you" /></div>
          <div class="field"><span class="label">Photos (you can skip this)</span>
            <div class="shots">
              <div v-for="(p, i) in photos" :key="p.url" class="shot"><img :src="p.url" :alt="'Photo ' + (i + 1)" /><button type="button" :disabled="busy" :aria-label="'Remove photo ' + (i + 1)" @click="drop(i)" v-html="icon('x', 16, 2.5)"></button></div>
              <label v-if="photos.length < 5" class="shot add" :class="{ disabled: busy }"><span v-html="icon('image', 24)"></span><span>Add</span><input type="file" accept="image/*" multiple hidden :disabled="busy" @change="pick" /></label>
            </div>
            <p class="soft small">Up to 5 photos.</p>
          </div>
          <div v-if="formErr" class="err pop" role="alert">{{ formErr }}</div>
          <div class="btn-row">
            <button type="button" class="btn line sm" :disabled="busy" @click="close">Cancel</button>
            <button class="btn sm" :class="{ 'is-busy': busy, 'up-bar': busy }" :style="{ '--p': pct / 100 }" :disabled="busy">{{ busy ? `Sending… ${pct}%` : 'Send' }}</button>
          </div>
        </form>
        <div v-else-if="!info.canNew" class="card pad"><p class="soft">You have several issues open already. Please contact Widebed about anything urgent.</p></div>

        <div class="chips is-tabs" role="group" aria-label="Show">
          <button type="button" :class="{ on: tab === 'open' }" :aria-pressed="String(tab === 'open')" @click="tab = 'open'">Open {{ openList.length }}</button>
          <button type="button" :class="{ on: tab === 'past' }" :aria-pressed="String(tab === 'past')" @click="tab = 'past'">Past {{ pastList.length }}</button>
        </div>

        <!-- 7 Dec 2026: the whole card opens the chat when the report has one (the Reply / View chat links still work too) -->
        <article v-for="t in shown" :key="t.requestId || t.id" class="card pad is-card" :class="{ tap: hasPage(t) }"
          :role="hasPage(t) ? 'link' : null" :tabindex="hasPage(t) ? 0 : null" :aria-label="hasPage(t) ? 'Open ' + t.title : null"
          @click="openCard(t, $event)" @keydown.enter.self="openCard(t, $event)">
          <div class="is-top">
            <span class="is-ic" v-html="icon(AREA_ICON[t.area] || 'wrench', 22)" aria-hidden="true"></span>
            <div class="is-name"><b>{{ t.title }}</b><span class="soft small">{{ meta(t) }}</span></div>
            <span class="tag" :class="chip(t.status)">{{ t.status }}</span>
          </div>
          <p class="is-body">{{ t.body }}</p>
          <ol class="is-steps" v-if="stepOf(t)" :aria-label="'Progress: ' + t.status">
            <li v-for="(label, i) in steps(t)" :key="i" :class="{ on: i < stepOf(t) }">{{ label }}</li>
          </ol>
          <p v-if="t.reason" class="note">Reason: {{ t.reason }}</p>

          <div class="is-msg" v-if="t.canChat">
            <div>
              <template v-if="t.chatAt">
                <span class="soft small">{{ t.chatFrom === 'staff' ? 'Widebed' : 'You' }}, {{ when(t.chatAt) }}<span v-if="isNew(t)" class="tag coral">New</span></span>
                <p v-if="t.chatText">{{ t.chatText }}</p>
              </template>
              <span v-else class="soft small">No messages yet.</span>
            </div>
            <router-link :to="'/t/issues/' + t.requestId" class="btn sm"><span v-html="icon('chat', 18)"></span>{{ t.chatFrom === 'staff' ? 'Reply' : 'Message' }}</router-link>
          </div>
          <router-link v-else-if="t.hasChat" :to="'/t/issues/' + t.requestId" class="is-view">View chat<span v-html="icon('chev', 16)"></span></router-link>
        </article>

        <div v-if="!shown.length && !open" class="card empty"><span v-html="icon('wrench', 28)"></span><span>{{ tab === 'past' ? 'Nothing here yet. Finished reports move here.' : 'You have no open issues.' }}</span></div>
      </div>
    </Loader>
  </div>
</template>

<script>
import { fakeProgress } from '@/lib/progress.js';
import Loader from '@/components/Loader.vue';
import { readSeen } from '@/lib/issue-seen.js';
import { tcall } from '@/lib/tenant.js';
import { live } from '@/lib/live.js';
import { keepDraft, takeDraft } from '@/lib/drafts.js';
import { icon } from '@/lib/icons.js';
import { dateTime } from '@/lib/format.js';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const AREA_ICON = { Bedroom: 'bed', 'Bathroom / Toilet': 'bath', 'Living room': 'home', Balcony: 'sun', 'All areas': 'building' };
const PAST = ['Completed', 'Declined', 'Closed'];
const blank = () => ({ title: '', area: '', body: '', phone: '' });
// Big phone photos are made smaller before sending (1600 px, JPEG), so they upload quickly and open inside the PMS.
// A picture this browser can't read is sent as it is.
async function shrink(file) {
  try {
    const img = await createImageBitmap(file), k = Math.min(1, 1600 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
    img.close();
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.82));
    return blob ? new File([blob], file.name.replace(/\.[^.]*$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
  } catch { return file; }
}
// Never waits for ever: each step gives up with a message saying which one it was
const within = (ms, what, p) => new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error(`${what} took too long. Please try again.`)), ms);
  p.then(resolve, reject).finally(() => clearTimeout(t));
});
const put = (url, file) => new Promise((resolve, reject) => {
  const x = new XMLHttpRequest(), fail = why => () => reject(new Error(`A photo did not upload (${why}). Please try again.`));
  x.open('PUT', url);
  x.timeout = 90000;
  x.onload = () => (x.status >= 200 && x.status < 300 ? resolve() : fail(`Drive answered ${x.status}`)());
  x.onerror = fail('connection refused or lost');
  x.ontimeout = fail('it took too long');
  x.send(file);
});

export default {
  components: { Loader },
  data() { return { loading: true, error: '', info: null, open: false, f: blank(), busy: false, formErr: '', msg: '', photos: [], folder: null, pct: 0, seen: readSeen(), tab: 'open', switched: false, AREA_ICON }; },
  computed: {
    openList() { return (this.info?.issues || []).filter(t => !PAST.includes(t.status)); },
    pastList() { return (this.info?.issues || []).filter(t => PAST.includes(t.status)); },
    shown() { return this.tab === 'past' ? this.pastList : this.openList; },
    summary() {
      const review = this.openList.filter(t => t.status === 'In review').length, fixing = this.openList.length - review;
      const parts = [review ? `${review} waiting for review` : '', fixing ? `${fixing} being handled` : ''].filter(Boolean);
      return parts.join(', ') || 'Tell Widebed about a problem in your unit.';
    }
  },
  // The cards fade in when the page first loads only: after a filter change they swap at once
  watch: { tab() { this.switched = true; } },
  mounted() {
    // A half-typed report is kept over a reload (lib/drafts.js)
    this.dropDraft = keepDraft('issue', () => (this.open && !this.busy && (this.f.title || this.f.body || this.f.area) ? { ...this.f } : null), () => this.busy);
    this.load();
    this.$watch(() => live.at, () => this.quiet());
  },
  unmounted() { this.dropDraft?.(); this.clearPhotos(); },
  methods: {
    hasPage(t) { return !!(t.requestId && (t.canChat || t.hasChat)); },
    // A tap on the card opens the chat page; taps on its own links are left to them
    openCard(t, e) {
      if (!this.hasPage(t) || (e.target.closest && e.target.closest('a, button'))) return;
      this.$router.push('/t/issues/' + t.requestId);
    },
    icon,
    when: dateTime,
    meta(t) { return [t.id, t.area, this.day(t.date), t.photos ? t.photos + (t.photos === 1 ? ' photo' : ' photos') : ''].filter(Boolean).join(' · '); },
    // How far along: Sent, In review / Accepted, Being fixed, Done. 0 = no bar (declined or closed)
    stepOf(t) { return { 'In review': 2, Accepted: 2, 'In progress': 3, Completed: 4 }[t.status] || 0; },
    steps(t) { return ['Sent', t.status === 'In review' ? 'In review' : 'Accepted', 'Being fixed', 'Done']; },
    isNew(t) { return t.chatFrom === 'staff' && this.seen[t.requestId] !== t.chatAt; },
    day(d) { return d ? `${+d.slice(8, 10)} ${MON[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}` : ''; },
    chip(s) { return s === 'Completed' ? 'green' : s === 'Accepted' || s === 'In progress' ? 'coral' : s === 'In review' ? 'amber' : ''; },
    out(e) { this.$router.replace({ path: '/t/login', query: { note: e.code || 'signin' } }); },
    async load() {
      this.loading = true; this.error = '';
      try {
        this.info = await tcall('issues');
        const d = takeDraft('issue');
        if (d && this.info.canNew) { this.f = { ...blank(), ...d }; this.open = true; }
      } catch (e) { if (e.signedOut) return this.out(e); this.error = e.message; }
      finally { this.loading = false; }
    },
    // Near-live: the list is asked for again quietly; the form being typed is never touched
    async quiet() {
      if (this.loading || this.busy || !this.info) return;
      try { const info = await tcall('issues'); if (!this.busy && JSON.stringify(info) !== JSON.stringify(this.info)) this.info = info; }
      catch (e) { if (e.signedOut) this.out(e); }
    },
    start() { this.f = blank(); this.clearPhotos(); this.formErr = ''; this.msg = ''; this.open = true; },
    close() { this.open = false; this.formErr = ''; this.clearPhotos(); },
    clearPhotos() { this.photos.forEach(p => URL.revokeObjectURL(p.url)); this.photos = []; this.folder = null; },
    pick(e) {
      const files = [...(e.target.files || [])]; e.target.value = '';
      this.formErr = '';
      for (const file of files) {
        if (!file.type.startsWith('image/')) { this.formErr = 'Photos only, please.'; continue; }
        if (this.photos.length >= 5) { this.formErr = 'Up to 5 photos.'; break; }
        this.photos.push({ file, url: URL.createObjectURL(file), sent: false });
      }
    },
    // Taking off a photo that already reached Drive (a send that failed half way): start a new folder, so it is left out
    drop(i) {
      const [p] = this.photos.splice(i, 1);
      URL.revokeObjectURL(p.url);
      if (p.sent) { this.folder = null; this.photos.forEach(x => (x.sent = false)); }
    },
    // One at a time; the ones already sent are not sent again on a retry
    async upload() {
      for (const p of this.photos) {
        if (p.sent) continue;
        const file = await within(20000, 'Preparing the photo', shrink(p.file));
        const s = await within(45000, 'Opening Drive', tcall('issuePhoto', { name: file.name, mimeType: file.type, size: file.size, ...this.folder }));
        await put(s.uploadUrl, file);
        this.folder = { rid: s.rid, month: s.month, sig: s.sig };
        p.sent = true;
      }
    },
    async send() {
      const f = this.f;
      this.formErr = '';
      if (!f.title.trim()) return (this.formErr = 'Give your issue a short title.');
      if (!f.area) return (this.formErr = 'Please choose where the problem is.');
      if (!f.body.trim()) return (this.formErr = 'Describe what happened.');
      this.busy = true;
      const bar = fakeProgress(n => (this.pct = n));
      try {
        await this.upload();
        const info = await tcall('issueRaise', { ...f, ...(this.photos.length ? this.folder : null) });
        await bar.done();
        this.info = info;
        this.open = false; this.f = blank(); this.clearPhotos(); this.msg = 'Sent. Widebed will review it.'; this.tab = 'open';
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch (e) { if (e.signedOut) return this.out(e); this.formErr = e.message; }
      finally { bar.stop(); this.busy = false; }
    }
  }
};
</script>

<style scoped>
.issues-page .areas { flex-wrap: wrap; overflow: visible; }
.shots { display: flex; flex-wrap: wrap; gap: 10px; margin-bottom: 8px; }
.shot { position: relative; width: 84px; height: 84px; border-radius: 14px; overflow: hidden; }
.shot img { width: 100%; height: 100%; object-fit: cover; }
.shot button { position: absolute; top: 4px; right: 4px; width: 28px; height: 28px; border: 0; border-radius: 50%; background: rgba(31,35,40,.72); color: #fff; display: flex; align-items: center; justify-content: center; cursor: pointer; }
.shot.add { margin: 0; display: grid; place-content: center; justify-items: center; gap: 4px; background: var(--tint); color: var(--accent-ink); font-size: 13px; cursor: pointer; }
.shot.add.disabled { opacity: .5; pointer-events: none; }
.is-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.is-tabs { padding: 2px; }
.is-card { display: grid; gap: 12px; }
.switched > .is-card, .switched > .empty { animation: none !important; }
.is-card.tap { cursor: pointer; -webkit-tap-highlight-color: transparent; transition: transform .15s var(--ease), box-shadow .15s var(--ease); }
.is-card.tap:active { transform: scale(.985); }
.is-card.tap:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.is-top { display: flex; align-items: flex-start; gap: 12px; }
.is-ic { width: 44px; height: 44px; flex: none; border-radius: 13px; display: flex; align-items: center; justify-content: center; background: var(--tint); color: var(--accent-ink); }
.is-name { flex: 1; min-width: 0; display: grid; gap: 1px; }
.is-name b { font-size: 16px; overflow-wrap: anywhere; }
.is-body { margin: 0; font-size: 14.5px; line-height: 1.6; white-space: pre-line; overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.is-steps { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 5px; }
.is-steps li { border-top: 4px solid var(--line-2); border-radius: 3px 3px 0 0; padding-top: 6px; font-size: 12px; color: var(--mute); }
.is-steps li.on { border-color: var(--accent); color: var(--ink); font-weight: 600; }
.is-msg { display: flex; align-items: center; gap: 12px; padding: 12px 14px; border-radius: 14px; background: var(--bg); }
.is-msg > div { flex: 1; min-width: 0; }
.is-msg .tag { margin-left: 8px; padding: 2px 9px; font-size: 12px; }
.is-msg p { margin: 2px 0 0; font-size: 14.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.is-view { justify-self: end; display: inline-flex; align-items: center; gap: 4px; min-height: 32px; font-size: 14px; font-weight: 700; color: var(--accent); }
@media (max-width: 640px) {
  /* 7 Dec 2026 (Khairul, after a Codex design review): phones use the same small button beside the heading as desktop
     (was a full-width red bar that competed with each card's Reply button) */
  .is-head { flex-wrap: nowrap; align-items: center; }
  .is-head > div { min-width: 0; }
  .report.top { flex: none; min-height: 40px; padding: 0 14px; gap: 6px; font-size: 14px; white-space: nowrap; }
  .is-msg { flex-direction: column; align-items: stretch; }
}
</style>
