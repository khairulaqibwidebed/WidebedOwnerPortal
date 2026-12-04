<template>
  <!-- Welcome animation: right after signing in only (lib/session.js markSignedIn). 0.9 s, tap anywhere to skip. Skipped when the device asks for less motion.
       The page behind it is already loading. -->
  <Transition name="splash" @after-leave="$emit('done')">
    <div v-if="show" class="splash" role="status" aria-live="polite" @click="close">
      <img class="splash-bg" :src="photo" alt="" aria-hidden="true" />
      <div class="splash-in">
        <img class="splash-logo" src="/logo-mark.png" alt="" />
        <p class="splash-t1">{{ line }}</p>
        <h1 class="splash-t2" v-if="name">{{ name }}</h1>
      </div>
    </div>
  </Transition>
</template>
<script>
export default {
  props: { name: { type: String, default: '' }, line: { type: String, default: 'Welcome back,' }, photo: { type: String, default: '/img/header.webp' } },
  emits: ['done'],
  data() { return { show: true, timer: 0 }; },
  mounted() { this.timer = setTimeout(this.close, 600); },
  unmounted() { clearTimeout(this.timer); },
  methods: { close() { clearTimeout(this.timer); this.show = false; } }
};
</script>
