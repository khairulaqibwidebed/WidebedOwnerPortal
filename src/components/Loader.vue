<template>
  <!-- The loading shapes fade out before the page rises in (Dec 2026), so the swap never happens in one frame. Only when the shapes
       were really on screen (`waited`); a quick load swaps straight away. -->
  <Transition name="ld" mode="out-in" :css="waited">
    <div v-if="loading" key="wait" class="sk-wait" aria-busy="true" aria-label="Loading">
      <!-- A page with its own layout passes #shapes, so the shapes sit where the real cards come -->
      <slot name="shapes">
        <div v-for="n in count" :key="n" class="card sk-card">
          <div v-if="photo" class="sk sk-photo"></div>
          <div class="sk sk-title"></div>
          <div class="sk sk-sub"></div>
          <div class="sk-row" v-for="r in rows" :key="r"><div class="sk sk-l"></div><div class="sk sk-r"></div></div>
        </div>
      </slot>
    </div>
    <div v-else-if="error" key="err" class="err pop">{{ error }} <button class="link-btn" @click="$emit('retry')">Try again</button></div>
    <div v-else key="done" class="loaded" :class="{ rise: waited, calm: !waited && !settled }"><slot /></div>
  </Transition>
</template>
<script>
// Softly pulsing shapes while a page loads: `count` cards of `rows` lines each (with a photo block when `photo` is set).
// Dec 2026: the shapes fade in only after 150 ms (app.css .sk-wait), so a quick load never flashes them. The first cards rise in
// only when the page really waited (`rise`); a page that opens straight from the saved copy just appears (`calm`, for 1 s, so a
// filter changed after that still gets its cards rising in).
export default {
  props: { loading: Boolean, error: { type: String, default: '' }, count: { type: Number, default: 3 }, rows: { type: Number, default: 3 }, photo: Boolean },
  emits: ['retry'],
  data() { return { waited: false, settled: false }; },
  watch: {
    loading: { immediate: true, handler(v) {
      clearTimeout(this.t1); clearTimeout(this.t2);
      if (v) { this.waited = false; this.settled = false; this.t1 = setTimeout(() => (this.waited = true), 150); }
      else this.t2 = setTimeout(() => (this.settled = true), 1000);
    } }
  },
  beforeUnmount() { clearTimeout(this.t1); clearTimeout(this.t2); }
};
</script>
