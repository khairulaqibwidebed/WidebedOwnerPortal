<template>
  <div class="stack lg">
    <div class="page-head">
      <h1 class="hi">How to check in</h1>
      <p class="soft" v-if="steps.length > 1">Follow these in order</p>
    </div>
    <Loader :loading="loading && !demo" :error="demo ? '' : error" :count="2" :rows="3" @retry="load">
      <p class="card pad soft" v-if="!steps.length">There are no check-in instructions here yet. Widebed will send them to you before check-in.</p>
      <!-- 10 Dec 2026: a timeline, one numbered step after another, joined by a line -->
      <ol class="card pad ci-line" v-else>
        <li class="ci-step" v-for="(s, i) in steps" :key="i">
          <span class="ci-no" aria-hidden="true">{{ i + 1 }}</span>
          <div class="ci-body" :class="{ both: s.images.length || s.video }">
            <div class="ci-words">
            <h2 class="ci-title">{{ s.title || 'Step ' + (i + 1) }}</h2>
            <p v-if="s.text" class="ci-text">{{ s.text }}</p>
            <a class="btn line block" v-if="s.link" :href="s.link" target="_blank" rel="noopener noreferrer">Watch the video</a>
            </div>
            <div class="ci-media" v-if="s.images.length || s.video">
            <div class="ci-pics" v-if="s.images.length" :class="{ one: s.images.length === 1 }">
              <button type="button" v-for="(f, k) in s.images" :key="k" :aria-label="'Open photo ' + (k + 1)" @click="open(s.images, k)">
                <img :src="f.url + '&w=' + (s.images.length === 1 ? 1600 : 600)" alt="" loading="lazy">
              </button>
            </div>
            <button type="button" class="ci-video" v-if="s.video" aria-label="Play video" @click="open([s.video], 0)">
              <img :src="s.video.url + '&w=600'" alt="" loading="lazy" @error="$event.target.hidden = true"><span aria-hidden="true">&#9654;</span>
            </button>
            </div>
          </div>
        </li>
      </ol>
    </Loader>
    <Viewer v-if="view" :items="view.items" :start="view.start" @close="view = null" />
  </div>
</template>

<script>
import Loader from '@/components/Loader.vue';
import Viewer from '@/components/Viewer.vue';
import { tcall } from '@/lib/tenant.js';
import { demoing } from '@/lib/tour.js';
import { sampleGuide } from '@/data/sample-checkin.js';

export default {
  components: { Loader, Viewer },
  data() { return { real: [], loading: true, error: '', view: null }; },
  computed: {
    demo: () => demoing(),
    // The tutorial shows a sample guide: this property's own may not be written yet
    steps() { return this.demo ? sampleGuide() : this.real; }
  },
  watch: { demo(on) { if (!on) this.load(); } },
  created() { this.load(); },
  methods: {
    async load() {
      if (this.demo) return;
      this.loading = true; this.error = '';
      try { this.real = (await tcall('checkIn')).steps || []; }
      catch (e) { if (e.signedOut) this.$router.replace('/login'); else this.error = e.message; }
      this.loading = false;
    },
    open(items, start) { if (!this.demo) this.view = { items, start }; }
  }
};
</script>

<style scoped>
.ci-line { list-style: none; margin: 0; display: grid; }
.ci-step { position: relative; display: grid; grid-template-columns: 32px minmax(0, 1fr); gap: 14px; }
/* The line from one number down to the next */
.ci-step:not(:last-child)::before { content: ''; position: absolute; left: 15px; top: 38px; bottom: 4px; width: 2px; border-radius: 2px; background: var(--tint-line); }
.ci-no { width: 32px; height: 32px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: var(--accent); color: #fff; font-weight: 700; font-size: 14px; }
.ci-body { display: grid; gap: 10px; align-content: start; min-width: 0; }
/* A divider between one step and the next */
.ci-step:not(:last-child) .ci-body { padding-bottom: 22px; margin-bottom: 22px; border-bottom: 1px solid var(--line-2); }
.ci-words, .ci-media { display: grid; gap: 10px; align-content: start; min-width: 0; }
.ci-title { margin: 0; font-size: 17px; font-weight: 700; line-height: 32px; overflow-wrap: anywhere; }
.ci-text { margin: -4px 0 0; color: var(--mute); line-height: 1.6; white-space: pre-line; overflow-wrap: anywhere; }
.ci-pics { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.ci-pics.one { grid-template-columns: minmax(0, 1fr); }
.ci-pics button, .ci-video { position: relative; display: block; width: 100%; padding: 0; border: 0; border-radius: var(--r-in); overflow: hidden; cursor: pointer; background: var(--tint-2); aspect-ratio: 1; }
.ci-pics.one button, .ci-video { aspect-ratio: 16 / 10; }
.ci-pics img, .ci-video img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.ci-video { background: #1b2130; }
.ci-video span { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); width: 56px; height: 56px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: rgba(0,0,0,.6); color: #fff; font-size: 20px; }
/* On a computer: words on the left, the picture or video on the right */
@media (min-width: 900px) {
  .ci-line { max-width: 940px; padding: 28px; }
  .ci-body.both { grid-template-columns: minmax(0, 1fr) 340px; gap: 28px; }
}
</style>
