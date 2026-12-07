<template>
  <div class="stack" style="max-width: 820px">
    <router-link :to="back.to" class="back"><span v-html="icon('chevl', 20)"></span>{{ back.label }}</router-link>
    <Loader :loading="loading" :error="error" :count="1" :rows="4" @retry="load">
      <div class="stack pop" v-if="t">
        <section class="card pad" style="display: grid; gap: 10px">
          <span class="tag" :class="tone" style="width: fit-content">{{ word }}</span>
          <h1 style="font-size: 22px; font-weight: 800; line-height: 1.3">{{ t.title }}</h1>
          <p class="soft small">{{ t.unit }} · {{ t.property }}<template v-if="t.date"> · reported {{ dmy(t.date) }}</template></p>
        </section>
        <section class="card pad" style="display: grid; gap: 14px">
          <b>Where it is now</b>
          <RepairTrack :status="t.status" />
          <p class="small">{{ sentence }}</p>
        </section>
        <section class="card pad" style="display: grid; gap: 12px">
          <div style="display: flex; align-items: baseline"><b>Photos and videos</b><span class="soft small" style="margin-left: auto" v-if="files.length">{{ files.length }} {{ files.length === 1 ? 'file' : 'files' }} · tap to open</span></div>
          <div v-if="filesBusy" class="sk" style="height: 120px; border-radius: 14px"></div>
          <div v-else-if="filesErr" class="err">{{ filesErr }}</div>
          <p v-else-if="!files.length" class="soft">No photos or videos yet.</p>
          <div v-else class="media">
            <button v-for="(f, n) in files" :key="f.id" class="thumb" type="button" :aria-label="'Open ' + f.name" @click="view = { items: files, start: n }">
              <!-- The squares use a small copy (600 px); a video shows a still picture of it, and only loads itself if there is none -->
              <video v-if="f.mimeType.startsWith('video/') && f.noStill" :src="f.url + '#t=0.1'" preload="metadata" muted playsinline></video>
              <img v-else v-img-load :src="f.thumb" :alt="f.name" loading="lazy" @error="f.mimeType.startsWith('video/') && (f.noStill = true)" />
              <span v-if="f.mimeType.startsWith('video/')" class="play">▶</span>
              <span v-if="f.at" class="stamp">{{ dateTime(f.at) }}</span>
            </button>
          </div>
        </section>
      </div>
    </Loader>
    <Teleport to="body"><Transition name="sheet"><Viewer v-if="view" :items="view.items" :start="view.start" @close="view = null" /></Transition></Teleport>
  </div>
</template>
<script>
import Loader from '@/components/Loader.vue';
import Viewer from '@/components/Viewer.vue';
import RepairTrack from '@/components/RepairTrack.vue';
import { call, fileUrl } from '@/lib/api.js';
import { icon } from '@/lib/icons.js';
import { dmy, dateTime } from '@/lib/format.js';
import { repairWord, repairTone, repairSentence } from '@/lib/repairs.js';
import { live } from '@/lib/live.js';
export default {
  components: { Loader, Viewer, RepairTrack },
  data() { return { loading: true, error: '', t: null, files: [], filesBusy: false, filesErr: '', view: null }; },
  computed: {
    word() { return repairWord(this.t?.status); }, tone() { return repairTone(this.t?.status); }, sentence() { return repairSentence(this.t?.status); },
    back() { const f = this.$route.query.from; return f ? { to: `/units/${f}?tab=maintenance`, label: 'Unit' } : { to: '/maintenance', label: 'Repairs' }; }
  },
  mounted() {
    this.load();
    // Near-live: after every live check (about every 10 s) the repair is asked for again quietly; it redraws only if it changed
    this.$watch(() => live.at, () => this.quiet());
  },
  methods: {
    icon, dmy, dateTime,
    async load() {
      this.loading = true; this.error = '';
      try { this.t = (await call('ticket', { id: this.$route.params.id })).ticket; this.loadFiles(); }
      catch (e) { this.error = e.message; } finally { this.loading = false; }
    },
    // Near-live: after every live check (about every 10 s) the repair and its photos and videos are asked for again quietly.
    // Only what changed is redrawn: a new photo or video is added, a removed one goes, and the ones already on screen are kept
    // as they are (they never load again).
    async quiet() {
      if (this.loading || !this.t || this.quietBusy) return;
      this.quietBusy = true;
      try {
        const t = (await call('ticket', { id: this.$route.params.id })).ticket;
        if (JSON.stringify(t) !== JSON.stringify(this.t)) this.t = t;
        if (!t.hasFiles) { if (this.files.length) this.files = []; return; }
        if (this.filesBusy) return;
        const { files } = await call('ticketFiles', { id: t.id });
        const ids = files.map(f => f.id).join(','), had = this.files.map(f => f.id).join(',');
        if (ids === had) return;
        const old = new Map(this.files.map(f => [f.id, f]));
        this.files = await Promise.all(files.map(f => old.get(f.id) || this.withUrls(f)));
        this.filesErr = '';
      } catch { /* offline or server busy: the next check tries again */ }
      finally { this.quietBusy = false; }
    },
    // url: the photo (1600 px) or video for the full-screen viewer; thumb: the small copy for the squares (api/file.js &w=600)
    async withUrls(f) { const url = await fileUrl('ticket', this.t.id, f.id); return { ...f, url, thumb: url + '&w=600', noStill: false }; },
    async loadFiles() {
      if (!this.t.hasFiles) return;
      this.filesBusy = true; this.filesErr = '';
      try {
        const { files } = await call('ticketFiles', { id: this.t.id });
        this.files = await Promise.all(files.map(f => this.withUrls(f)));
      } catch (e) { this.filesErr = e.message; } finally { this.filesBusy = false; }
    }
  }
};
</script>
