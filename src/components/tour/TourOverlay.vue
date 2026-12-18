<template>
  <!-- Tutorial walkthrough on the real pages (18 Dec 2026). Mounted once in App.vue. Dims the screen, leaves a hole over
       what the step is about and puts the tooltip next to it. Also the one-time "Take a quick tour?" question. -->
  <Teleport to="body">
    <Transition name="tf">
      <div v-if="t && !tour.done" class="tour" :class="{ glide, searching }">
        <template v-if="hole">
          <div class="tour-block" :style="{ left: 0, top: 0, width: vw + 'px', height: hole.y + 'px' }"></div>
          <div class="tour-block" :style="{ left: 0, top: hole.y + hole.h + 'px', width: vw + 'px', height: Math.max(0, vh - hole.y - hole.h) + 'px' }"></div>
          <div class="tour-block" :style="{ left: 0, top: hole.y + 'px', width: hole.x + 'px', height: hole.h + 'px' }"></div>
          <div class="tour-block" :style="{ left: hole.x + hole.w + 'px', top: hole.y + 'px', width: Math.max(0, vw - hole.x - hole.w) + 'px', height: hole.h + 'px' }"></div>
          <!-- The four blocks above only stop taps; the shade draws the dimming, with rounded corners -->
          <div class="tour-shade" :style="ringStyle"></div>
          <div class="tour-ring" :style="ringStyle"></div>
        </template>
        <div v-else class="tour-block dim"></div>
        <div ref="tip" class="tour-tip" :class="'side-' + pos.side" :style="{ left: pos.left + 'px', top: pos.top + 'px', width: tipW + 'px' }" role="dialog" aria-labelledby="tourTitle" aria-describedby="tourBody">
          <i v-if="pos.arrow !== null" class="arrow" :style="pos.side === 'top' || pos.side === 'bottom' ? { left: pos.arrow + 'px' } : { top: pos.arrow + 'px' }"></i>
          <template v-if="view">
            <div class="head">
              <span class="count">Step {{ view.n }} of {{ view.total }}</span>
              <span class="sample" v-if="view.sample">Sample data</span>
              <button type="button" class="close" aria-label="Exit tutorial" title="Exit tutorial" @click="end" v-html="icon('x', 16)"></button>
            </div>
            <div class="tt-bar" role="progressbar" aria-label="Tutorial progress" aria-valuemin="1" :aria-valuemax="view.total" :aria-valuenow="view.n">
              <span v-for="i in view.total" :key="i" :class="{ on: i <= filled }"></span>
            </div>
            <div class="words" :key="view.n">
              <b id="tourTitle">{{ view.title }}</b>
              <p id="tourBody">{{ view.body }}</p>
            </div>
            <div class="acts">
              <button type="button" class="skip" @click="end">Skip tour</button>
              <button type="button" class="nav" v-if="view.n > 1" @click="back">Back</button>
              <button type="button" class="nav primary" ref="next" @click="next">{{ view.n === view.total ? 'Finish' : 'Next' }}</button>
            </div>
          </template>
        </div>
      </div>
    </Transition>

    <Transition name="tm">
      <div v-if="t && tour.done" class="tour-modal" @keydown.esc="end">
        <div class="box" role="dialog" aria-modal="true" aria-labelledby="doneTitle">
          <span class="bubble lg green" v-html="icon('check', 28, 2.4)"></span>
          <h2 id="doneTitle">Tutorial complete</h2>
          <p class="soft">You finished “{{ t.title }}”.</p>
          <button type="button" class="btn block" ref="main" @click="toGuide">Back to Tutorial guide</button>
          <button type="button" class="btn block line" @click="end">Stay on this page</button>
        </div>
      </div>
    </Transition>

    <Transition name="tm">
      <div v-if="ask" class="tour-modal">
        <div class="box" role="dialog" aria-modal="true" aria-labelledby="askTitle">
          <span class="bubble lg" v-html="icon('sparkle', 28)"></span>
          <h2 id="askTitle">{{ UI.welcomeTitle }}</h2>
          <p class="soft">{{ UI.welcome[side] }}</p>
          <button type="button" class="btn block" @click="startTour(side === 'tenant' ? 't-around' : 'o-around')">Start the tour</button>
          <button type="button" class="btn block line" @click="markAsked">Not now</button>
          <p class="soft small">{{ UI.welcomeWhere[side] }}</p>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script>
import { UI } from '@/data/tutorials.js';
import { placeTooltip } from '@/lib/tutorials.js';
import { SAMPLE_UNIT, SAMPLE_REPAIR } from '@/data/sample-owner.js';
import { tour, demoing, tutorialById, startTour, nextStep, backStep, endTour, markAsked, useProgress } from '@/lib/tour.js';
import { icon } from '@/lib/icons.js';

const PAD = 6;           // space between the element and the edge of the hole
const WAIT_MS = 4000;    // how long a step waits for its element (pages load their data first)
const sleep = ms => new Promise(r => setTimeout(r, ms));
const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const MOVE_MS = 300;     // one step change: the hole, the card and the page scroll move together
const SLOW_MS = 200;     // only a step that takes longer than this to appear hides the card meanwhile
const frame = () => new Promise(r => requestAnimationFrame(r));
const mix = (a, b, k) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, w: a.w + (b.w - a.w) * k, h: a.h + (b.h - a.h) * k });
const boxOf = el => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
// A menu or bar that stays put while the page scrolls
const pinned = el => { for (; el && el !== document.body; el = el.parentElement) if (['fixed', 'sticky'].includes(getComputedStyle(el).position)) return true; return false; };
// The first element matching the selector that is on screen (not in a hidden tab panel or a menu this screen size hides)
function find(sel) {
  for (const el of document.querySelectorAll(sel)) {
    if (el.closest('[inert]') || el.closest('.tour')) continue;
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && r.right > 0 && r.left < window.innerWidth && getComputedStyle(el).visibility !== 'hidden') return el.closest('.field') || el;
  }
  return null;
}

export default {
  // side: 'tenant' | 'owner' | '' (signed out); who: the progress key; home: the first page, where the question shows
  props: { side: { type: String, default: '' }, who: { type: String, default: '' }, home: { type: String, default: '' }, busy: Boolean },
  data: () => ({ UI, tour, vw: window.innerWidth, vh: window.innerHeight, rect: null, tipH: 200, missing: false, searching: false, glide: false, view: null, filled: 0, radius: 0, aim: null }),
  computed: {
    t() { return this.tour.id ? tutorialById(this.tour.id) : null; },
    step() { return this.t?.steps[this.tour.index] || null; },
    ask() { return !!this.who && this.tour.who === this.who && !this.tour.asked && !this.tour.id && !this.busy && this.$route.path === this.home; },
    tipW() { return Math.min(340, this.vw - 24); },
    hole() { return this.holeOf(this.rect); },
    ringStyle() {
      const h = this.hole;
      return { left: h.x + 'px', top: h.y + 'px', width: h.w + 'px', height: h.h + 'px', borderRadius: Math.min(this.radius + PAD, h.w / 2, h.h / 2) + 'px' };
    },
    pos() { return placeTooltip(this.aim ? this.holeOf(this.aim) : this.hole, { w: this.tipW, h: this.tipH }, { w: this.vw, h: this.vh }); }
  },
  watch: {
    who: { immediate: true, handler(v) { if (v) useProgress(v); else endTour(); } },
    'tour.id'(id, old) { if (old) this.leave(old); if (id) this.show(); else this.stop(); },
    'tour.index'() { if (this.t) this.show(); },
    'tour.done'(v) { if (v) { this.stop(); this.leave(this.tour.id); this.$nextTick(() => this.$refs.main?.focus()); } },
    // The person went somewhere else themselves (a link inside the lit area, the browser's Back): the tour ends
    '$route.path'(p) { if (this.t && !this.tour.done && !this.moving && p !== this.at) this.end(); }
  },
  mounted() {
    this.onKey = e => {
      if (!this.t || this.tour.done) return;
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName);
      if (e.key === 'Escape') { e.preventDefault(); this.end(); }
      else if (!typing && e.key === 'ArrowRight') { e.preventDefault(); this.next(); }
      else if (!typing && e.key === 'ArrowLeft') { e.preventDefault(); this.back(); }
    };
    window.addEventListener('keydown', this.onKey);
    // On sample data a link inside the page would leave for something that does not exist: it does nothing
    this.onLink = e => { if (demoing() && e.target.closest?.('.page a')) e.preventDefault(); };
    window.addEventListener('click', this.onLink, true);
  },
  unmounted() { window.removeEventListener('keydown', this.onKey); window.removeEventListener('click', this.onLink, true); this.stop(); },
  methods: {
    icon, startTour, markAsked,
    holeOf(r) {
      if (!r) return null;
      const x = Math.max(0, r.x - PAD), y = Math.max(0, r.y - PAD);
      return { x, y, w: Math.max(0, Math.min(this.vw, r.x + r.w + PAD) - x), h: Math.max(0, Math.min(this.vh, r.y + r.h + PAD) - y) };
    },
    next() { if (!this.searching) nextStep(); },
    back() { if (!this.searching) backStep(); },
    // Leaving from a sample page goes to its list: there is nothing real at that address
    end() {
      endTour();
      const p = this.$route.path;
      if (p.endsWith('/' + SAMPLE_UNIT)) this.$router.replace('/units');
      else if (p.endsWith('/' + SAMPLE_REPAIR)) this.$router.replace('/maintenance');
    },
    // Close the view the walkthrough opened (e.g. the Pay bills screen)
    leave(id) { const a = tutorialById(id)?.after; if (a) find(a)?.click(); },
    toGuide() { endTour(); this.$router.push(this.side === 'tenant' ? '/t/tutorials' : '/tutorials'); },
    // keep: between two steps the hole and card stay where they are, to move from there
    stop(keep) {
      this.token = (this.token || 0) + 1; clearInterval(this.timer); clearTimeout(this.slow);
      this.el = null; this.moving = false; this.glide = false; this.aim = null;
      if (!keep) { this.rect = null; this.view = null; this.filled = 0; this.searching = false; }
    },
    // How far the page has to scroll to show the element well
    scrollNeeded(el) {
      const r = el.getBoundingClientRect(), phone = window.innerWidth <= 640;
      if (pinned(el) || (r.top >= 70 && r.bottom <= window.innerHeight - (phone ? 90 : 20))) return 0;
      // Under the top bar on phones (the tooltip fits below); in the middle on larger screens
      const by = phone || r.height > window.innerHeight * 0.6 ? r.top - 76 : r.top - (window.innerHeight - r.height) / 2;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      return Math.max(-window.scrollY, Math.min(by, max - window.scrollY));
    },
    // The hole goes from where it is to the element while the page scrolls there, both over the same time
    async move(el, token) {
      const by = this.scrollNeeded(el), y0 = window.scrollY, from = this.rect, to = boxOf(el);
      const ms = reduceMotion() ? 0 : MOVE_MS;
      this.aim = { ...to, y: to.y - by };
      const start = performance.now();
      for (;;) {
        const t = ms ? Math.min(1, (performance.now() - start) / ms) : 1, k = 1 - (1 - t) ** 3;
        // Writing the position also stops a scroll the page itself started when the step opened its view
        if (!pinned(el)) window.scrollTo({ top: y0 + by * k, behavior: 'instant' });
        this.rect = from ? mix(from, boxOf(el), k) : boxOf(el);
        if (t === 1) break;
        await frame();
        if (token !== this.token) return;
      }
      this.aim = null;
    },
    // Open the step's page and view, find its element, scroll to it, then keep the hole on it
    async show() {
      const step = this.step; if (!step) return;
      this.stop(true);
      const token = this.token, route = step.route || this.t.route;
      this.missing = false;
      // Another page, or the first step: nothing to show until it is there
      this.searching = !this.view || this.$route.path !== route;
      this.slow = setTimeout(() => { if (token === this.token) this.searching = true; }, SLOW_MS);
      if (this.$route.path !== route) {
        this.moving = true;
        try { await this.$router.push(route); } catch { /* stays where it is */ }
        if (token !== this.token) return;
      }
      this.moving = false; this.at = this.$route.path;
      await frame();                      // let a page that changes its view for this step draw it first
      const start = Date.now();
      let el = null, clicked = false;
      while (token === this.token) {
        if (step.before && !clicked) { const b = find(step.before); if (b) { b.click(); clicked = true; await sleep(60); continue; } }
        el = step.target ? find(step.target) : null;
        if (el || !step.target) break;
        // Give up sooner when the page has loaded and simply does not have it
        const waited = Date.now() - start;
        if (waited > WAIT_MS || (waited > 1500 && !document.querySelector('.page .sk, .page [aria-busy="true"]'))) break;
        await sleep(100);
      }
      if (token !== this.token) return;
      clearTimeout(this.slow);
      this.missing = !!step.target && !el; this.el = el;
      this.view = { sample: !!this.t.demo, n: this.tour.index + 1, total: this.t.steps.length, title: step.title, body: this.missing ? step.missing || UI.missing : step.body };
      await this.$nextTick();             // measure the card with its new text before placing it
      if (token !== this.token) return;
      const h = this.$refs.tip?.offsetHeight; if (h) this.tipH = h;
      this.glide = !!this.rect;
      this.searching = false;
      this.filled = this.view.n;
      if (el) await this.move(el, token); else this.rect = null;
      if (token !== this.token) return;
      this.track();
      this.timer = setInterval(this.track, 100);
      this.$refs.next?.focus({ preventScroll: true });
    },
    track() {
      this.vw = document.documentElement.clientWidth; this.vh = window.innerHeight;
      const h = this.$refs.tip?.offsetHeight; if (h) this.tipH = h;
      if (!this.el) return;
      if (!this.el.isConnected) this.el = find(this.step.target);   // the page re-drew it
      const r = this.el?.getBoundingClientRect(), o = this.rect;
      if (!r) { this.rect = null; return; }
      const corner = getComputedStyle(this.el).borderTopLeftRadius;       // the highlight follows the item's own corners
      this.radius = corner.endsWith('%') ? parseFloat(corner) / 100 * Math.min(r.width, r.height) : parseFloat(corner) || 0;
      if (!o || o.x !== r.left || o.y !== r.top || o.w !== r.width || o.h !== r.height) this.rect = { x: r.left, y: r.top, w: r.width, h: r.height };
    }
  }
};
</script>

<style scoped>
.tour { --ease-tour: cubic-bezier(0.22, 1, 0.36, 1); position: fixed; inset: 0; z-index: 9000; pointer-events: none; }
.tour-block { position: fixed; pointer-events: auto; }
.tour-shade { position: fixed; box-shadow: 0 0 0 200vmax #1f232899; }
.tour-block.dim { inset: 0; background: #1f232899; }
.tour-ring { position: fixed; box-shadow: 0 0 0 3px var(--brand); transition: opacity .15s; }
/* The card: same sizes and colours as the PMS tour tooltip */
.tour-tip { position: fixed; pointer-events: auto; box-sizing: border-box; background: #fff; color: #1b2330; border-radius: 14px; padding: 16px 18px 14px;
  display: flex; flex-direction: column; gap: 10px; box-shadow: 0 18px 48px rgba(10, 12, 16, .3); font: 14px/1.45 var(--font);
  transition: opacity .15s ease, translate .15s var(--ease-tour); }
.glide .tour-tip { transition: opacity .15s ease, translate .15s var(--ease-tour), left .3s var(--ease-tour), top .3s var(--ease-tour); }
.words { display: flex; flex-direction: column; gap: 10px; animation: words-in .2s ease; }
@keyframes words-in { from { opacity: 0; } }
.arrow { position: absolute; width: 14px; height: 14px; background: #fff; border-radius: 2px; transform: rotate(45deg); margin: -7px; }
.side-bottom .arrow { top: 0; } .side-top .arrow { top: 100%; } .side-right .arrow { left: 0; } .side-left .arrow { left: 100%; }
.head { display: flex; align-items: center; gap: 8px; }
.sample { font-size: 11px; font-weight: 700; background: var(--warn-bg); color: var(--warn); border-radius: 99px; padding: 1px 8px; }
.count { font-size: 12px; font-weight: 700; color: var(--accent); letter-spacing: .02em; }
.close { width: 32px; height: 32px; margin: -6px -8px -6px auto; padding: 0; border: 0; border-radius: 8px; background: none; color: #6b7280; display: grid; place-items: center; cursor: pointer; transition: background .15s, color .15s; }
.close:hover { background: #f3f4f6; color: #1b2330; }
.tt-bar { display: flex; gap: 4px; }
.tt-bar span { flex: 1; height: 4px; border-radius: 2px; background: #eef0f3; overflow: hidden; }
.tt-bar span::after { content: ''; display: block; height: 100%; background: var(--brand); transform: scaleX(0); transform-origin: left; transition: transform .4s var(--ease-tour); }
.tt-bar span.on::after { transform: scaleX(1); }
.tour-tip b { margin-top: 2px; font-size: 16px; line-height: 1.3; }
.tour-tip p { margin: 0; font-size: 13.5px; line-height: 1.5; color: #4a5363; }
.acts { display: flex; gap: 8px; align-items: center; margin-top: 2px; }
.skip { margin-right: auto; border: 0; background: none; padding: 8px 0; color: #6b7280; font: 500 13px/1.45 var(--font); cursor: pointer; }
.skip:hover { color: #1b2330; text-decoration: underline; }
.nav { height: 36px; padding: 0 14px; border: 1px solid #e3e6eb; border-radius: 10px; background: #fff; color: #1b2330; font: 600 14px/1 var(--font); cursor: pointer; transition: background .15s, transform .1s; }
.nav:hover { background: #f3f4f6; }
.nav.primary { background: var(--accent); border-color: var(--accent); color: #fff; }
.nav.primary:hover { background: color-mix(in srgb, var(--accent) 90%, #000); }
.nav:active { transform: translateY(1px) scale(.98); }

/* Only for a step that takes a while to appear (another page): the card and ring step aside until it is there */
.tour.searching .tour-ring { opacity: 0; }
.tour.searching .tour-tip { opacity: 0; translate: 0 6px; pointer-events: none; }

.tf-enter-active, .tf-leave-active { transition: opacity .22s ease; }
.tf-enter-from, .tf-leave-to { opacity: 0; }
.tf-leave-active * { pointer-events: none; }

.tour-modal { position: fixed; inset: 0; z-index: 9000; background: #1f232899; display: flex; align-items: center; justify-content: center; padding: 14px; }
.box { width: 100%; max-width: 380px; background: #fff; border-radius: 24px; padding: 22px; display: grid; gap: 12px; justify-items: center; text-align: center; }
.box h2 { margin: 0; font-size: 20px; }
.tm-enter-active, .tm-leave-active { transition: opacity .22s ease; }
.tm-enter-active .box, .tm-leave-active .box { transition: transform .3s cubic-bezier(0.22, 1, 0.36, 1); }
.tm-enter-from, .tm-leave-to { opacity: 0; }
.tm-enter-from .box, .tm-leave-to .box { transform: translateY(16px) scale(.97); }
.tm-leave-active { pointer-events: none; }
@media (max-width: 640px) { .tour-modal { align-items: flex-end; padding-bottom: calc(14px + env(safe-area-inset-bottom)); } }

@media (prefers-reduced-motion: reduce) {
  .words { animation: none; }
  .tour-tip, .glide .tour-tip, .tour-ring, .tt-bar span::after, .nav,
  .tf-enter-active, .tf-leave-active, .tm-enter-active, .tm-leave-active, .tm-enter-active .box, .tm-leave-active .box { transition: none; }
}
</style>
