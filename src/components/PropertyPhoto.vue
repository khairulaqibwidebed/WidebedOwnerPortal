<template>
  <!-- The building's photo (set in the PMS, served by api/file.js?k=property). Without one: a soft "Photo coming soon" panel. -->
  <div class="photo" :class="{ lg: large }">
    <img v-if="url && !broken" :src="url" :alt="alt" loading="lazy" @error="broken = true" />
    <div v-else class="none" aria-hidden="true"><span v-html="icon('image', 30)" style="color: var(--brand)"></span>{{ loadingPhoto ? '' : 'Photo coming soon' }}<span v-if="!loadingPhoto">Widebed will add a photo of this building</span></div>
    <slot />
  </div>
</template>
<script>
import { fileUrl } from '@/lib/api.js';
import { icon } from '@/lib/icons.js';
export default {
  props: { unit: { type: Object, required: true }, large: Boolean },
  data() { return { url: '', broken: false, loadingPhoto: false }; },
  computed: { alt() { return `${this.unit.property || 'Building'} photo`; } },
  watch: { 'unit.propertyId': { immediate: true, handler() { this.load(); } } },
  methods: {
    icon,
    async load() {
      this.url = ''; this.broken = false;
      if (!this.unit?.hasPhoto || !this.unit.propertyId) return;
      this.loadingPhoto = true;
      try { this.url = await fileUrl('property', this.unit.propertyId, 'photo'); } catch { this.broken = true; } finally { this.loadingPhoto = false; }
    }
  }
};
</script>
