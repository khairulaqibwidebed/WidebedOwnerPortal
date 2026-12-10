<template>
  <div class="stack lg">
    <div class="page-head"><h1 class="hi">How to check in</h1></div>
    <Loader :loading="loading" :error="error" :count="2" :rows="3" @retry="load">
      <p class="card pad soft" v-if="!steps.length">There are no check-in instructions here yet. Widebed will send them to you before check-in.</p>
      <ol class="ci-list">
        <li class="card pad ci-step" v-for="(s, i) in steps" :key="i">
          <div class="ci-title"><span class="ci-no">{{ i + 1 }}</span><b>{{ s.title || 'Step ' + (i + 1) }}</b></div>
          <p v-if="s.text" class="ci-text">{{ s.text }}</p>
          <div class="ci-pics" v-if="s.images.length">
            <button type="button" v-for="(f, k) in s.images" :key="k" @click="open(s.images, k)"><img :src="f.url + '&w=600'" :alt="s.title || 'Photo'" loading="lazy"></button>
          </div>
          <button type="button" class="btn line block" v-if="s.video" @click="open([s.video], 0)">Play video</button>
          <a class="btn line block" v-if="s.link" :href="s.link" target="_blank" rel="noopener noreferrer">Watch the video</a>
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

export default {
  components: { Loader, Viewer },
  data() { return { steps: [], loading: true, error: '', view: null }; },
  created() { this.load(); },
  methods: {
    async load() {
      this.loading = true; this.error = '';
      try { this.steps = (await tcall('checkIn')).steps || []; }
      catch (e) { if (e.signedOut) this.$router.replace('/login'); else this.error = e.message; }
      this.loading = false;
    },
    open(items, start) { this.view = { items, start }; }
  }
};
</script>

<style scoped>
.ci-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 12px; }
.ci-step { display: grid; gap: 10px; }
.ci-title { display: flex; align-items: center; gap: 10px; }
.ci-no { flex: none; width: 28px; height: 28px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: var(--accent-soft, #fdeee9); font-weight: 700; font-size: 13px; }
.ci-text { margin: 0; white-space: pre-line; overflow-wrap: anywhere; }
.ci-pics { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 8px; }
.ci-pics button { padding: 0; border: 0; background: none; cursor: pointer; aspect-ratio: 1; }
.ci-pics img { width: 100%; height: 100%; object-fit: cover; border-radius: 10px; }
</style>
