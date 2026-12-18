<template>
  <!-- Tenant Help (Dec 2026 redesign): search, topic chips and questions grouped by topic. The answers follow how the portal works today. -->
  <div class="stack lg help-page">
    <div class="page-head center"><h1 class="hi">How can we help?</h1><p class="soft">Answers to common questions about your stay.</p></div>

    <TutorialEntry to="/t/tutorials" />

    <div class="help-tools">
      <label class="hs-bar">
        <span class="ic" v-html="icon('search', 21)"></span>
        <input v-model="query" type="search" class="hs-in" aria-label="Search help" :placeholder="phone ? 'Search, like “passcode”' : 'Search, for example “passcode” or “deposit”'" enterkeyhint="search" autocomplete="off" @keydown.esc="query = ''">
        <button v-if="query" type="button" class="hs-x" aria-label="Clear search" @click="query = ''" v-html="icon('x', 18)"></button>
      </label>
      <div class="chips help-chips" role="group" aria-label="Topics">
        <button v-for="t in topics" :key="t" type="button" :class="{ on: topic === t }" :aria-pressed="topic === t" @click="topic = t">{{ t === 'all' ? 'All topics' : t }}</button>
      </div>
    </div>

    <p v-if="words.length" class="soft small" aria-live="polite">{{ total }} {{ total === 1 ? 'answer' : 'answers' }} for “{{ query.trim() }}”</p>

    <section v-for="g in groups" :key="g.title" class="stack" style="gap: 10px" :aria-label="g.title">
      <div class="faq-head"><span class="bubble sm" v-html="icon(g.icon, 19)"></span><h2>{{ g.title }}</h2><span class="soft small">{{ g.items.length }} {{ g.items.length === 1 ? 'question' : 'questions' }}</span></div>
      <div class="card faq">
        <!-- Each answer slides open and closed smoothly; more than one can be open. While searching, matches start open. -->
        <div v-for="q in g.items" :key="q.key" class="faq-item" :class="{ open: isOpen(q.key) }">
          <button type="button" class="faq-q" :id="'q-' + q.key" :aria-expanded="isOpen(q.key)" :aria-controls="'a-' + q.key" @click="toggle(q.key)">
            <span class="qt">{{ q.q }}</span><span class="sign" v-html="icon('plus', 16)"></span>
          </button>
          <div class="faq-a" :id="'a-' + q.key" role="region" :aria-labelledby="'q-' + q.key" :aria-hidden="!isOpen(q.key)"><div><p>{{ q.a }}</p></div></div>
        </div>
      </div>
    </section>

    <div v-if="!total" class="card pad center help-none">
      <b>No answers for “{{ query.trim() }}”</b>
      <span class="soft small">Try another word, like “cleaning”, “password” or “check-out”.</span>
    </div>

    <div class="help-more">
      <span class="bubble white" v-html="icon('chat', 22)"></span>
      <div><b>Still need help?</b><span class="soft small">Contact Widebed at <a href="mailto:inquiry@widebed.com" style="font-weight: 700">inquiry@widebed.com</a>.</span></div>
    </div>
  </div>
</template>
<script>
import { icon } from '@/lib/icons.js';
import TutorialEntry from '@/components/tour/TutorialEntry.vue';
const FAQ = [
  { title: 'Getting in', icon: 'key', items: [
    { q: 'Where is my door passcode?', a: 'On the My stay page. Tap “Show my code” to see it, and it hides again when you leave the page. Please keep it to yourself.' },
    { q: 'Why can’t I see my door passcode yet?', a: 'The passcode shows on your check-in day. If it is not set by then, Widebed will send it to you before you arrive.' },
    { q: 'Until when does the passcode work?', a: 'The My stay page shows the date it works until, under the passcode.' }
  ] },
  { title: 'Cleaning', icon: 'broom', items: [
    { q: 'How do I book a cleaning?', a: 'Open Cleaning, pick a day and a time, choose the type of cleaning, check the price and send. Widebed will confirm it.' },
    { q: 'How do I pay for a cleaning?', a: 'Choose Cash to pay the housekeeper after the cleaning, or QR to pay once Widebed accepts it. For QR, scan the code, pay the exact amount, then add the screenshot of your payment and tap Confirm payment.' },
    { q: 'Can I change or cancel a cleaning?', a: 'Yes, up to 24 hours before it starts. The Cleaning page shows the exact time. A cleaning paid by QR can be moved to another day, but not cancelled.' }
  ] },
  { title: 'Issues', icon: 'wrench', items: [
    { q: 'Something is broken. How do I tell Widebed?', a: 'Open Issues, tap Report an issue, say where it is and what happened, add up to 5 photos if you can, then send. It shows as In review until Widebed accepts it, then In progress and Completed.' },
    { q: 'Can I message Widebed about my report?', a: 'Yes, while it is In review. Tap Messages to write or send a photo. The chat closes once your report is accepted or declined.' }
  ] },
  { title: 'Your stay and account', icon: 'home', items: [
    { q: 'When do I get my deposit back?', a: 'After check-out, less any charges, as set out in your booking terms.' },
    { q: 'How long can I use this page?', a: 'Until the date shown at the bottom of the My stay page, shortly after your check-out. Your sign-in opens shortly before your check-in.' },
    { q: 'I forgot my password. What do I do?', a: 'Please ask Widebed for a new one. Your booking no. stays the same.' },
    { q: 'Is my information safe?', a: 'Only someone with your booking no. and password can see your stay. Please keep your password private and sign out on shared phones.' }
  ] }
];
const mq = typeof window !== 'undefined' ? window.matchMedia('(max-width: 640px)') : null;
export default {
  components: { TutorialEntry },
  data() { return { faq: FAQ, query: '', topic: 'all', opened: {}, phone: !!mq?.matches }; },
  computed: {
    topics() { return ['all', ...FAQ.map(g => g.title)]; },
    words() { return this.query.toLowerCase().split(/\s+/).filter(Boolean); },
    groups() {
      const hit = q => this.words.every(w => (q.q + ' ' + q.a).toLowerCase().includes(w));
      return FAQ.map((g, gi) => (this.topic !== 'all' && this.topic !== g.title) ? null
        : { ...g, items: g.items.map((q, i) => ({ ...q, key: gi + '-' + i })).filter(hit) })
        .filter(g => g && g.items.length);
    },
    total() { return this.groups.reduce((n, g) => n + g.items.length, 0); }
  },
  watch: { query() { this.opened = {}; } },
  mounted() { mq?.addEventListener('change', this.onMq); },
  beforeUnmount() { mq?.removeEventListener('change', this.onMq); },
  methods: {
    icon,
    onMq(e) { this.phone = e.matches; },
    // While searching, matching answers start open (a tap closes one); otherwise they start closed
    isOpen(k) { return this.words.length ? this.opened[k] !== false : !!this.opened[k]; },
    toggle(k) { this.opened = { ...this.opened, [k]: !this.isOpen(k) }; }
  }
};
</script>
<style scoped>
.help-page { max-width: 820px; margin: 0 auto; width: 100%; }
.help-tools { display: grid; gap: 12px; }
.hs-bar { display: flex; align-items: center; gap: 12px; height: 60px; padding: 0 10px 0 22px; background: #fff; border-radius: 999px; box-shadow: 0 10px 28px rgba(31,35,40,.16); color: var(--mute); cursor: text; }
.hs-bar:focus-within { box-shadow: 0 0 0 3px rgba(242,109,77,.45), 0 10px 28px rgba(31,35,40,.16); }
.hs-bar .ic { display: flex; flex: none; }
.hs-bar input.hs-in:not([type=checkbox]):not([type=radio]) { flex: 1; min-width: 0; height: 100%; border: 0; border-radius: 0; padding: 0; background: none; box-shadow: none; outline: none; font: 500 16px var(--font); color: var(--ink); }
.hs-bar input.hs-in::placeholder { color: var(--mute); }
.hs-bar input.hs-in::-webkit-search-cancel-button { display: none; }
.hs-x { width: 40px; height: 40px; flex: none; border: 0; border-radius: 50%; background: #f4ede9; color: var(--ink); display: flex; align-items: center; justify-content: center; cursor: pointer; }
.help-chips { justify-content: center; flex-wrap: wrap; padding: 10px 12px; background: rgba(255,255,255,.94); border-radius: 18px; box-shadow: 0 6px 20px rgba(0,0,0,.12); }
.help-chips button { padding: 9px 18px; font-size: 14.5px; }
.faq-head { display: flex; align-items: center; gap: 10px; }
.faq-head h2 { margin: 0; font-size: 17px; font-weight: 700; }
.faq-q { padding: 17px 20px; font-size: 15.5px; line-height: 1.4; }
.faq-q .qt { flex: 1; min-width: 0; }
.faq-q .sign { width: 30px; height: 30px; flex: none; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: var(--tint); color: var(--accent); transition: transform .3s var(--ease), background .2s, color .2s; }
.faq-item.open .faq-q .sign { background: var(--accent); color: #fff; transform: rotate(45deg); }
@media (hover: hover) { .faq-q:hover { background: #fff8f5; } }
.faq-a p { padding: 0 64px 18px 20px; font-size: 15px; line-height: 1.65; }
.help-none { display: grid; gap: 6px; padding: 28px; }
.help-more { display: flex; align-items: center; gap: 16px; padding: 18px 20px; background: #fff8f5; border-radius: 20px; box-shadow: inset 0 0 0 1px var(--tint-line); }
.help-more .bubble { color: var(--accent); box-shadow: none; }
.help-more div { display: grid; gap: 2px; }
.help-more b { font-size: 15.5px; }
@media (max-width: 640px) {
  .hs-bar { height: 52px; padding: 0 6px 0 18px; gap: 10px; }
  /* One row of chips you can swipe, fading at the right edge */
  .help-chips { flex-wrap: nowrap; justify-content: flex-start; margin: 0 -16px; padding: 4px 16px 6px; background: none; box-shadow: none; border-radius: 0; -webkit-mask-image: linear-gradient(90deg, #000 88%, transparent); mask-image: linear-gradient(90deg, #000 88%, transparent); }
  .help-chips button { padding: 8px 15px; font-size: 14px; }
  .faq-head h2 { flex: 1; font-size: 16px; }
  .faq-q { padding: 14px 16px; min-height: 56px; font-size: 15px; }
  .faq-q .sign { width: 28px; height: 28px; }
  .faq-a p { padding: 0 16px 16px; font-size: 14.5px; line-height: 1.6; }
  .help-more { align-items: flex-start; padding: 16px; }
}
@media (prefers-reduced-motion: reduce) { .faq-q .sign { transition: none; } }
</style>
