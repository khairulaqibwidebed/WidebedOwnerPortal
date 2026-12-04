<template>
  <!-- The building's photo (set in the PMS, served by api/file.js?k=property). Without one: a soft "Photo coming soon" panel. -->
  <!-- The same view-transition-name on the list card and on the unit page makes the photo grow from one into the other (router.js) -->
  <!-- Colour first (Dec 2026): the frame shows the photo's main colour (kept from the last time it loaded), then the photo fades in. -->
  <div class="photo" :class="{ lg: large, tinted: !!tone, waiting: loadingPhoto || (url && !broken && !shown) }" :style="[vtName, tone ? { backgroundColor: tone } : null]">
    <img v-if="url && !broken" :src="url" :alt="alt" :loading="quick ? 'eager' : 'lazy'" :class="{ in: shown, now: quick }" @load="loaded" @error="broken = true" />
    <div v-else-if="!loadingPhoto || !tone" class="none" aria-hidden="true"><span v-html="icon('image', 30)" style="color: var(--brand)"></span>{{ loadingPhoto ? '' : 'Photo coming soon' }}<span v-if="!loadingPhoto">Widebed will add a photo of this building</span></div>
    <slot />
  </div>
</template>
<script>
import { fileUrl } from '@/lib/api.js';
import { readyPhoto } from '@/lib/photos.js';
import { icon } from '@/lib/icons.js';
import { reactive } from 'vue';
const vtFocus = reactive({ id: '' });
export default {
  props: { unit: { type: Object, required: true }, large: Boolean },
  data() { return { url: '', broken: false, loadingPhoto: false, shown: false, quick: false, tone: '' }; },
  computed: {
    alt() { return `${this.unit.property || 'Building'} photo`; },
    // Only the unit page's photo and the card last tapped carry the name: one named photo per page keeps the browser's picture-taking quick
    vtName() { const id = String(this.unit.id || '').replace(/[^A-Za-z0-9_-]/g, ''); return id && (this.large || vtFocus.id === id) ? `view-transition-name: unit-${id}` : null; }
  },
  watch: { 'unit.propertyId': { immediate: true, handler() { this.load(); } } },
  mounted() {
    // Tapping a card marks its photo as the one that grows into the unit page (and that the unit page shrinks back into)
    this.link = this.$el.closest('a');
    this.mark = () => { vtFocus.id = String(this.unit.id || '').replace(/[^A-Za-z0-9_-]/g, ''); };
    this.link?.addEventListener('pointerdown', this.mark);
    this.link?.addEventListener('keydown', this.mark);
    if (this.large) this.mark();
  },
  beforeUnmount() { this.link?.removeEventListener('pointerdown', this.mark); this.link?.removeEventListener('keydown', this.mark); },
  methods: {
    icon,
    async load() {
      this.url = ''; this.broken = false; this.shown = false; this.quick = false;
      this.tone = this.unit?.hasPhoto ? keptTone(this.unit.propertyId) : '';
      if (!this.unit?.hasPhoto || !this.unit.propertyId) return;
      // Already fetched ahead of the page (lib/photos.js): there from the first frame, no fade
      const had = readyPhoto(this.unit.propertyId);
      if (had) { this.url = had; this.shown = true; this.quick = true; this.asked = Date.now(); return; }
      this.loadingPhoto = true;
      try { this.url = await fileUrl('property', this.unit.propertyId, 'photo'); this.asked = Date.now(); } catch { this.broken = true; } finally { this.loadingPhoto = false; }
    },
    // A photo that arrives within 120 ms (from the browser's cache) just appears, so the unit page's photo is there for the
    // page-change animation; a slower one fades in over its colour. Its main colour is kept for next time.
    loaded(e) {
      this.quick = Date.now() - (this.asked || 0) < 120;
      this.shown = true;
      const c = toneOf(e.target);
      if (c) { this.tone = c; keepTone(this.unit?.propertyId, c); }
    }
  }
};
// The photo's main colour: the picture drawn into one pixel. Kept in this browser per building.
function toneOf(img) {
  try {
    const cv = document.createElement('canvas'); cv.width = cv.height = 1;
    const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(img, 0, 0, 1, 1);
    const [r, g, b] = cx.getImageData(0, 0, 1, 1).data;
    return `rgb(${r},${g},${b})`;
  } catch { return ''; }
}
function keptTone(id) { try { return (id && localStorage.getItem('wb-tone:' + id)) || ''; } catch { return ''; } }
function keepTone(id, c) { try { if (id) localStorage.setItem('wb-tone:' + id, c); } catch { /* private mode */ } }
</script>
