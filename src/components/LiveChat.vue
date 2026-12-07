<template>
  <section class="lc">
    <header class="lc-head">
      <h3>{{ title }}</h3>
      <p v-if="hint">{{ hint }}</p>
    </header>
    <div class="err lc-err" v-if="err" role="alert">{{ err }}</div>

    <div class="lc-body">
      <div class="lc-msgs" ref="list" @scroll="onScroll" aria-live="polite">
        <template v-for="(m, i) in messages" :key="m.id">
          <div class="lc-day" v-if="showDay(i)"><span>{{ dayLabel(m.at) }}</span></div>
          <div class="msg-row" :class="m.mine ? 'mine' : 'theirs'">
            <span class="msg-av" :class="{ own: m.mine }" aria-hidden="true">{{ initial(m.mine ? myName : m.label) }}</span>
            <div class="msg">
              <div class="who">{{ m.mine ? myName || 'You' : m.label }}<span class="when">{{ timeOf(m.at) }}</span></div>
              <div class="txt" v-if="m.text">{{ m.text }}</div>
              <div class="pt" v-if="m.photo">
                <button v-if="m.images.length" type="button" class="pt-item" aria-label="Open photo" @click="view(m.images[0].data)"><img :src="m.images[0].data" alt="" @load="follow" /></button>
                <span v-else class="pt-wait">Photo loading…</span>
              </div>
            </div>
          </div>
        </template>
        <p class="lc-empty" v-if="!messages.length">{{ loading ? 'Loading messages…' : empty }}</p>
      </div>
      <button type="button" class="lc-new" v-if="newBelow" @click="toBottom">New message ↓</button>
    </div>

    <div class="lc-compose" v-if="canReply">
      <div class="cc-pics" v-if="pics.length">
        <div class="cc-pic" v-for="(p, i) in pics" :key="p.data.slice(-32) + i">
          <button type="button" class="cc-open" :aria-label="'Enlarge photo ' + (i + 1)" @click="view(p.data)"><img :src="p.data" alt="" /></button>
          <button type="button" class="cc-x" :aria-label="'Remove photo ' + (i + 1)" :disabled="busy" @click="pics.splice(i, 1)">×</button>
        </div>
      </div>
      <div class="cc-bar">
        <label class="cc-clip" :class="{ off: busy }" title="Add photos"><span v-html="clip"></span><input type="file" accept="image/*" multiple hidden :disabled="busy" aria-label="Add photos" @change="pick" /></label>
        <textarea ref="box" class="cc-input" rows="1" maxlength="2000" :placeholder="placeholder" :aria-label="placeholder" v-model="text"
          @input="grow" @keydown.enter.exact.prevent="send" @paste="onPaste"></textarea>
        <button type="button" class="cc-send" :disabled="!canSend" aria-label="Send" title="Send (Enter)" @click="send">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3.4 20.4 21 12 3.4 3.6 3.4 10.2 15 12 3.4 13.8z"/></svg>
        </button>
      </div>
    </div>
    <p class="lc-closed" v-else-if="!loading && closedText">{{ closedText }}</p>

    <Teleport to="body"><Viewer v-if="open.length" :items="open" @close="open = []" /></Teleport>
  </section>
</template>

<script>
// The chat, the same design and behaviour as the PMS's components/LiveChat.vue and ChatCompose.vue (the portal is a
// separate project, so it is kept here: KEEP THEM LOOKING ALIKE). Yours on the right, theirs on the left, day separators,
// the message bar at the bottom, up to 5 photos, Enter sends and Shift+Enter makes a new line.
// source = { key, watch(onUpdate, onError) -> stop, send(text, photos [{ data }]) -> Promise }
// onUpdate gets { messages: [{ id, text, mine, label, at (Date or null), photo, images: [{ data }] }], canReply }
// A send that fails part way throws an error with `left` = { text, photos } still to send.
import Viewer from '@/components/Viewer.vue';
import { icon } from '@/lib/icons.js';
import { keepDraft, takeDraft } from '@/lib/drafts.js';

const NEAR = 80, MAX_PICS = 5;   // NEAR: px from the bottom that still counts as "at the newest"

// A photo as a small JPEG that fits inside one message (the same steps as the PMS, src/lib/image-shrink.js)
async function shrink(file) {
  const img = await createImageBitmap(file).catch(() => { throw new Error("That photo can't be read here. Use a JPG or PNG photo, or a screenshot."); });
  for (let side = 1280; side >= 640; side -= 320) {
    const k = Math.min(1, side / Math.max(img.width, img.height)), c = document.createElement('canvas');
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
    for (let q = 0.82; q >= 0.5; q -= 0.08) { const data = c.toDataURL('image/jpeg', q); if (data.length <= 400000) return data; }
  }
  throw new Error('That photo is too detailed to send. Try a screenshot.');
}

export default {
  components: { Viewer },
  props: {
    source: { type: Object, required: true },
    title: { type: String, default: 'Conversation' }, hint: { type: String, default: '' },
    placeholder: { type: String, default: 'Type a message' }, empty: { type: String, default: 'No messages yet.' },
    closedText: { type: String, default: '' },
    myName: { type: String, default: '' }   // the signed-in person's name, for their own bubbles and avatar
  },
  data() { return { messages: [], canReply: false, loading: true, err: '', text: '', pics: [], busy: false, newBelow: false, open: [], clip: icon('image', 20) }; },
  computed: { canSend() { return !this.busy && (!!this.text.trim() || this.pics.length > 0); } },
  watch: {
    'source.key'() { this.subscribe(); },
    text() { this.$nextTick(this.grow); }
  },
  mounted() {
    // A half-typed message is kept over a reload (lib/drafts.js). Picked photos are not.
    const key = 'chat-' + this.source.key;
    this.text = takeDraft(key) || '';
    this.dropDraft = keepDraft(key, () => this.text.trim() || null, () => this.busy);
    this.subscribe();
    // 7 Dec 2026: the chat opens at the newest message and stays there while the page sizes the list (IssueChatPage fits it
    // to the screen after the messages arrive) or the phone keyboard opens, unless the person scrolled up to read
    this.stick = true;
    this.sizer = new ResizeObserver(() => { if (this.stick) this.toBottom(); });
    this.sizer.observe(this.$refs.list);
  },
  beforeUnmount() { this.stopSource?.(); this.dropDraft?.(); this.sizer?.disconnect(); },
  methods: {
    initial(name) { return (name || 'You').trim()[0].toUpperCase(); },
    subscribe() {
      this.stopSource?.();
      this.messages = []; this.loading = true; this.err = ''; this.newBelow = false;
      let first = true;
      this.stopSource = this.source.watch(({ messages, canReply }) => {
        const wasNear = this.near(), grew = messages.length > this.messages.length, lastMine = messages[messages.length - 1]?.mine;
        this.messages = messages; this.canReply = canReply; this.loading = false; this.err = '';
        // On open go to the newest; later only follow if you were already at the bottom (or it is your own message)
        if (first || (grew && (wasNear || lastMine))) this.$nextTick(this.toBottom);
        else if (grew) this.newBelow = true;
        first = false;
      }, e => { this.err = e.message; this.loading = false; });
    },
    near() { const el = this.$refs.list; return !el || el.scrollHeight - el.scrollTop - el.clientHeight < NEAR; },
    toBottom() { const el = this.$refs.list; if (el) el.scrollTop = el.scrollHeight; this.newBelow = false; this.stick = true; },
    follow() { if (!this.newBelow) this.toBottom(); },
    onScroll() { this.stick = this.near(); if (this.newBelow && this.stick) this.newBelow = false; },
    timeOf(d) { return d ? d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : 'Just now'; },
    dayLabel(d) {
      if (!d) return 'Today';
      const today = new Date(), y = new Date(); y.setDate(today.getDate() - 1);
      if (d.toDateString() === today.toDateString()) return 'Today';
      if (d.toDateString() === y.toDateString()) return 'Yesterday';
      return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    },
    showDay(i) { const day = m => (m.at || new Date()).toDateString(); return i === 0 || day(this.messages[i]) !== day(this.messages[i - 1]); },
    view(url) { this.open = [{ name: 'photo.jpg', mimeType: 'image/jpeg', url }]; },
    grow() { const b = this.$refs.box; if (!b) return; b.style.height = 'auto'; b.style.height = Math.min(b.scrollHeight, 140) + 'px'; },
    async add(files) {
      this.err = '';
      for (const f of files) {
        if (this.pics.length >= MAX_PICS) { this.err = `Only ${MAX_PICS} photos per message.`; break; }
        try { this.pics.push({ data: await shrink(f) }); } catch (e) { this.err = e.message; }
      }
    },
    pick(e) { const files = [...(e.target.files || [])]; e.target.value = ''; this.add(files); },
    onPaste(e) {
      const files = [...(e.clipboardData?.files || [])].filter(f => f.type.startsWith('image/'));
      if (!files.length) return;   // plain text pastes as normal
      e.preventDefault(); this.add(files);
    },
    async send() {
      if (!this.canSend) return;
      this.busy = true; this.err = '';
      try { await this.source.send(this.text, [...this.pics]); this.text = ''; this.pics = []; }
      catch (e) { if (e.left) { this.text = e.left.text; this.pics = e.left.photos; } this.err = e.message; }
      this.busy = false;
    }
  }
};
</script>

<style scoped>
.lc { display: flex; flex-direction: column; border: 1px solid var(--line-2); border-radius: 12px; background: var(--bg); overflow: hidden; }
.lc-head { padding: 12px 14px 8px; background: #fff; border-bottom: 1px solid var(--line-2); }
.lc-head h3 { font-size: 14px; margin: 0 0 2px; }
.lc-head p { margin: 0; font-size: 12px; color: var(--mute); }
.lc-err { margin: 8px 12px 0; }
.lc-body { position: relative; display: flex; flex-direction: column; }
.lc-msgs { min-height: 180px; max-height: 60vh; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; padding: 14px; }
.lc-empty { margin: auto; color: var(--mute); font-size: 13px; text-align: center; }
.lc-day { display: flex; justify-content: center; }
.lc-day span { font-size: 10px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; color: var(--mute); background: #efe8e4; padding: 3px 10px; border-radius: 999px; }
.lc-new { position: absolute; left: 50%; bottom: 10px; transform: translateX(-50%); border: 1px solid var(--line-2); background: #fff; color: var(--ink); font: 600 12px var(--font); padding: 5px 12px; border-radius: 999px; cursor: pointer; box-shadow: 0 2px 8px rgba(0,0,0,.12); }
.msg-row { display: flex; align-items: flex-end; gap: 8px; max-width: 88%; }
.msg-row.mine { align-self: flex-end; flex-direction: row-reverse; }
.msg-row.theirs { align-self: flex-start; }
.msg-av { width: 30px; height: 30px; flex: none; margin-bottom: 2px; border-radius: 50%; display: grid; place-items: center; background: var(--tint); color: var(--accent-ink); font-size: 12px; font-weight: 700; }
.msg { padding: 10px 12px; border-radius: 10px; border: 1px solid var(--line); background: #fff; min-width: 0; }
.msg-av.own { background: #fff; box-shadow: 0 0 0 1.5px var(--tint-line); }
.msg-row.mine .msg { background: var(--tint); border-color: var(--tint-line); }
.who { font-size: 11px; font-weight: 600; color: var(--mute); display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 3px; }
.when { font-weight: 400; }
.txt { white-space: pre-wrap; overflow-wrap: anywhere; font-size: 13.5px; line-height: 1.5; }
.pt { margin-top: 8px; }
.pt-item { display: block; width: 96px; height: 96px; padding: 0; border: 1px solid var(--line-2); border-radius: 8px; overflow: hidden; cursor: zoom-in; background: #fff; }
.pt-item img { width: 100%; height: 100%; object-fit: cover; display: block; }
.pt-wait { font-size: 12px; color: var(--mute); }
.lc-compose { display: grid; gap: 8px; padding: 10px 12px 12px; background: #fff; border-top: 1px solid var(--line-2); }
.cc-pics { display: flex; gap: 8px; flex-wrap: wrap; }
.cc-pic { position: relative; width: 64px; height: 64px; border-radius: 8px; overflow: hidden; border: 1px solid var(--line-2); }
.cc-open { display: block; width: 100%; height: 100%; padding: 0; border: 0; background: none; cursor: zoom-in; }
.cc-open img { width: 100%; height: 100%; object-fit: cover; display: block; }
.cc-x { position: absolute; top: 2px; right: 2px; width: 22px; height: 22px; border: 0; border-radius: 50%; background: rgba(0,0,0,.6); color: #fff; font-size: 14px; line-height: 1; cursor: pointer; }
.cc-bar { display: flex; align-items: flex-end; gap: 8px; padding: 6px; border: 1px solid var(--line-2); border-radius: 26px; background: #fff; }
.cc-bar:focus-within { border-color: var(--accent); }
.cc-clip { flex: none; width: 40px; height: 40px; margin: 0; border-radius: 50%; display: grid; place-items: center; color: var(--mute); cursor: pointer; }
.cc-clip:hover { background: var(--tint); color: var(--accent); }
.cc-clip.off { opacity: .45; pointer-events: none; }
.cc-bar textarea.cc-input { flex: 1; width: auto; min-width: 0; min-height: 40px; max-height: 140px; border: 0; border-radius: 0; outline: none; resize: none; background: none; box-shadow: none; font: 16px/20px var(--font); padding: 10px 4px; }
.cc-send { flex: none; width: 40px; height: 40px; border: 0; border-radius: 50%; background: var(--accent); color: #fff; display: grid; place-items: center; cursor: pointer; }
.cc-send:disabled { background: #efe8e4; color: var(--mute); cursor: default; }
.lc-closed { margin: 0; padding: 12px 14px; background: #fff; border-top: 1px solid var(--line-2); color: var(--mute); font-size: 13px; }
</style>
