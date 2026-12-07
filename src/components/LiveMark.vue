<template>
  <!-- Live update marker (Dec 2026): says when the page last checked the PMS; the arrows turn while a check runs (lib/live.js). -->
  <p class="live-mark" :class="{ go: checking }" role="status" aria-live="polite">
    <i class="d" aria-hidden="true"></i>
    <svg class="ar" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5" /></svg>
    <span :key="text">{{ text }}</span>
  </p>
</template>
<script>
import { live } from '@/lib/live.js';
// A check shorter than 250 ms never shows the turning arrows, so a quick answer does not flicker.
export default {
  data() { return { now: Date.now(), since: Date.now(), checking: false }; },
  computed: {
    at() { return Math.max(live.at, this.since); },
    text() {
      if (this.checking) return 'Checking for changes';
      const m = Math.floor((this.now - this.at) / 60000);
      return m < 1 ? 'Updated just now' : m < 60 ? `Updated ${m} min ago` : 'Updated over an hour ago';
    }
  },
  created() {
    this.$watch(() => live.busy, v => {
      clearTimeout(this.t);
      if (v) this.t = setTimeout(() => (this.checking = true), 250);
      else { this.checking = false; this.now = Date.now(); }
    });
  },
  mounted() { this.tick = setInterval(() => (this.now = Date.now()), 30000); },
  beforeUnmount() { clearInterval(this.tick); clearTimeout(this.t); }
};
</script>
