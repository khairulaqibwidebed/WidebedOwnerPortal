<template>
  <!-- The way into the Tutorial guide: on the tenant's Help page and the owner's My account -->
  <router-link :to="to" class="card item entry">
    <span class="bubble sm" v-html="icon('sparkle', 20)"></span>
    <div><b style="display: block">{{ UI.title }}</b><span class="soft small">{{ UI.entry }}</span></div>
    <span class="chev" v-html="icon('chev', 20)" style="color: var(--accent)"></span>
  </router-link>
</template>
<script>
import { UI } from '@/data/tutorials.js';
import { icon } from '@/lib/icons.js';
export default { props: { to: { type: String, required: true } }, data: () => ({ UI }), methods: { icon } };
</script>
<style scoped>
.entry { border-radius: var(--r-card); box-shadow: 0 0 0 2px var(--tint-line); }
</style>
