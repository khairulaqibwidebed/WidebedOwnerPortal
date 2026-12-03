<template>
  <div class="stack terms" :style="signedIn ? '' : 'padding: 24px 20px 48px'">
    <div style="display: flex; justify-content: space-between; align-items: center; gap: 10px">
      <a href="#" class="back" @click.prevent="$router.back()"><span v-html="icon('chevl', 20)"></span>{{ ms ? 'Kembali' : 'Back' }}</a>
      <LangSwitch v-model="ms" />
    </div>
    <div class="page-head"><h1 class="hi">{{ ms ? 'Terma dan Privasi' : 'Terms and Privacy' }}</h1>
      <p class="soft">{{ ms ? 'Portal Pemilik Widebed · dikemas kini 26 November 2026' : 'Widebed Owner Portal · updated 26 November 2026' }}</p></div>
    <TermsText :ms="ms" />
  </div>
</template>
<script>
import TermsText from '@/components/TermsText.vue';
import LangSwitch from '@/components/LangSwitch.vue';
import { session } from '@/lib/session.js';
import { icon } from '@/lib/icons.js';
export default { components: { TermsText, LangSwitch }, data() { return { ms: false }; }, computed: { signedIn() { return !!session.user && session.verified; } }, methods: { icon } };
</script>
<style scoped>
.terms { max-width: 820px; }
</style>
