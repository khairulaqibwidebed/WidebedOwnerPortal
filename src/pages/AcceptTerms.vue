<template>
  <AuthPage kind="owner" :title="ms ? 'Sebelum anda mula' : 'Before you start'" :sub="ms ? 'Tiga perkara penting tentang Portal Pemilik.' : 'Three things to know about using the Owner Portal.'">
    <template #top><span></span><LangSwitch v-model="ms" /></template>
    <div class="stack">
      <div class="card pad stack" style="box-shadow: 0 0 0 1px var(--line)">
        <div v-for="p in points" :key="p.t" style="display: flex; gap: 14px; align-items: flex-start"><span class="bubble sm" v-html="p.i"></span><div><b style="display: block">{{ p.t }}</b><span class="soft small">{{ p.d }}</span></div></div>
      </div>
      <label class="agree">
        <input type="checkbox" v-model="agree" />
        <span v-if="!ms">I agree to the <a href="#" @click.prevent="open('terms')">Terms of Use</a> and the <a href="#" @click.prevent="open('privacy')">Privacy Notice</a>.</span>
        <span v-else>Saya bersetuju dengan <a href="#" @click.prevent="open('terms')">Terma Penggunaan</a> dan <a href="#" @click.prevent="open('privacy')">Notis Privasi</a>.</span>
      </label>
      <div v-if="error" class="err pop" role="alert">{{ error }}</div>
      <button class="btn block" :class="{ 'is-busy': busy }" :disabled="!agree || busy" @click="accept">{{ busy ? (ms ? 'Menyimpan…' : 'Saving…') : (ms ? 'Setuju dan teruskan' : 'Agree and continue') }}</button>
      <p class="center"><button class="link-btn" style="color: var(--mute)" @click="ask = true">{{ ms ? 'Log keluar' : 'Sign out' }}</button></p>
    </div>
    <Teleport to="body"><Transition name="sheet"><ConfirmDialog v-if="ask" :title="ms ? 'Log keluar?' : 'Sign out?'" :text="ms ? 'Anda perlu e-mel dan kata laluan untuk log masuk semula.' : 'You will need your email and password to sign in again.'" :ok-label="ms ? 'Log keluar' : 'Yes, sign out'" :cancel-label="ms ? 'Batal' : 'Cancel'" :busy-label="ms ? 'Sedang log keluar…' : 'Signing out…'" :busy="leaving" @cancel="ask = false" @confirm="out" /></Transition></Teleport>
    <Teleport to="body"><Transition name="sheet"><LegalModal v-if="modal" v-model:ms="ms" :start="modal" @close="modal = ''" /></Transition></Teleport>
  </AuthPage>
</template>
<script>
import { signOut } from 'firebase/auth';
import LangSwitch from '@/components/LangSwitch.vue';
import LegalModal from '@/components/LegalModal.vue';
import ConfirmDialog from '@/components/ConfirmDialog.vue';
import AuthPage from '@/components/AuthPage.vue';
import { auth } from '@/firebase.js';
import { clearCalls, call } from '@/lib/api.js';
import { session, keepTerms } from '@/lib/session.js';
import { DISPUTE_DAYS } from '@/lib/legal.js';
import { clearOverview } from '@/lib/overview.js';
import { icon } from '@/lib/icons.js';
export default {
  components: { LangSwitch, LegalModal, ConfirmDialog, AuthPage },
  data() { return { ms: false, modal: '', agree: false, busy: false, error: '', days: DISPUTE_DAYS, ask: false, leaving: false }; },
  computed: {
    points() {
      const d = this.days, mail = icon('chat', 20), clock = icon('clock', 20), lock = icon('shield', 20);
      return this.ms ? [
        { i: mail, t: 'Penyata anda dihantar di sini', d: 'Penyata, rekod bayaran dan slip bayaran anda dihantar dalam portal ini.' },
        { i: clock, t: `${d} hari untuk melaporkan kesilapan`, d: 'Beritahu Widebed jika anda nampak kesilapan dalam penyata.' },
        { i: lock, t: 'Data anda dilindungi', d: 'Kami mengendalikan data peribadi anda di bawah PDPA 2010 dan tidak menjualnya.' }
      ] : [
        { i: mail, t: 'Your statements come here', d: 'Statements, payment records and pay slips are sent to you in this portal.' },
        { i: clock, t: `${d} days to tell us about a mistake`, d: 'If something in a statement looks wrong, tell Widebed within ' + d + ' days.' },
        { i: lock, t: 'Your data is kept safe', d: 'We look after your personal data under the PDPA 2010 and never sell it.' }
      ];
    }
  },
  methods: {
    open(t) { this.modal = t; },
    async accept() {
      if (!this.agree) return;
      this.busy = true; this.error = '';
      try { const r = await call('acceptTerms'); keepTerms(r.terms); this.$router.replace('/home'); }
      catch (e) { this.error = e.message; } finally { this.busy = false; }
    },
    async out() { this.leaving = true; try { clearCalls(); await signOut(auth); session.terms = null; clearOverview(); this.ask = false; this.$router.replace('/login'); } finally { this.leaving = false; } }
  }
};
</script>
