<template>
  <!-- Centred and narrow (640px), the same as the tenant's My account -->
  <div class="stack lg acct-page">
    <div class="page-head center"><h1 class="hi">My account</h1><p class="soft">Your sign-in details and the terms you agreed to.</p></div>
    <Loader :loading="loading" :error="error" :count="2" :rows="2" @retry="load">
      <div class="stack">
        <section class="card pad acct-card">
          <span class="avatar">{{ initials(profile.name) }}</span>
          <b>{{ profile.name || '—' }}</b><span class="soft small" style="overflow-wrap: anywhere">{{ profile.email }}</span>
          <p class="soft small" style="margin-top: 10px">To change your name or email, please contact Widebed.</p>
        </section>
        <TutorialEntry to="/tutorials" />
        <router-link to="/terms" class="card item" style="border-radius: var(--r-card)">
          <span class="bubble sm" v-html="icon('doc', 20)"></span>
          <div><b style="display: block">Terms of Use and Privacy Notice</b><span class="soft small">{{ accepted ? `You agreed on ${accepted}. Tap to read.` : 'Tap to read how we use your information.' }}</span></div>
          <span class="chev" v-html="icon('chev', 20)" style="color: var(--accent)"></span>
        </router-link>
        <form class="card pad stack" @submit.prevent="change" novalidate>
          <b style="font-size: 17px">Change password</b>
          <div class="field"><label for="cur">Current password</label><PasswordInput id="cur" v-model="cur" autocomplete="current-password" placeholder="Your current password" /></div>
          <div class="field"><label for="n1">New password</label><PasswordInput id="n1" v-model="n1" autocomplete="new-password" placeholder="Make a new password" />
            <ul class="rules" v-if="n1" aria-label="Password rules"><li v-for="r in rules" :key="r.id" :class="{ met: r.met }"><i>{{ r.met ? '✓' : '' }}</i>{{ r.label }}</li></ul></div>
          <div class="field"><label for="n2">Type the new one again</label><PasswordInput id="n2" v-model="n2" autocomplete="new-password" placeholder="Type the same password" />
            <p v-if="mismatch" class="hint" style="color: var(--warn)">The two new passwords are not the same yet.</p></div>
          <div v-if="pwErr" class="err pop" role="alert">{{ pwErr }}</div><div v-if="pwOk" class="ok pop">✓ Your password has been changed.</div>
          <button class="btn block" :class="{ 'is-busy': busy }" :disabled="busy || !ready">{{ busy ? 'Saving…' : 'Save new password' }}</button>
        </form>
        <button class="btn line sm" data-tour="signout" style="justify-self: center" @click="ask = true"><span v-html="icon('logout', 18)"></span>Sign out</button>
      </div>
    </Loader>
    <Teleport to="body"><Transition name="sheet"><ConfirmDialog v-if="ask" title="Sign out?" text="You will need your email and password to come back in." ok-label="Yes, sign out" cancel-label="Stay signed in" busy-label="Signing out…" :busy="leaving" @cancel="ask = false" @confirm="out" /></Transition></Teleport>
  </div>
</template>
<script>
import { clearCalls } from '@/lib/api.js';
import { clearDrafts } from '@/lib/drafts.js';
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword, signOut } from 'firebase/auth';
import { live } from '@/lib/live.js';
import Loader from '@/components/Loader.vue';
import TutorialEntry from '@/components/tour/TutorialEntry.vue';
import PasswordInput from '@/components/PasswordInput.vue';
import ConfirmDialog from '@/components/ConfirmDialog.vue';
import { auth } from '@/firebase.js';
import { session } from '@/lib/session.js';
import { getOverview, clearOverview, initials } from '@/lib/overview.js';
import { icon } from '@/lib/icons.js';
import { friendlyAuthError, passwordProblem, PW_RULES, dmy } from '@/lib/format.js';
const WORDS = { len: 'At least 8 letters or numbers', upper: 'One capital letter (A–Z)', lower: 'One small letter (a–z)', num: 'One number (0–9)', sym: 'One symbol, like ! or #' };
export default {
  components: { Loader, PasswordInput, ConfirmDialog, TutorialEntry },
  computed: {
    accepted() { const a = session.terms?.acceptedAt; return a ? dmy(a.slice(0, 10)) : ''; },
    ready() { return !!(this.cur && this.n1 && this.n2) && !passwordProblem(this.n1); },
    rules() { return PW_RULES.map(r => ({ ...r, label: WORDS[r.id] || r.label, met: r.ok(this.n1) })); },
    mismatch() { return !!this.n2 && this.n1 !== this.n2; }
  },
  data() { return { loading: true, error: '', profile: { name: '', email: '' }, cur: '', n1: '', n2: '', busy: false, pwErr: '', pwOk: false, ask: false, leaving: false }; },
  mounted() {
    this.$watch(() => live.v, () => this.load(true));   // live data: redraw quietly when the PMS changed (lib/live.js)
    this.load(); },
  methods: {
    icon, initials,
    async load(quiet = false) { if (!quiet) this.loading = true; this.error = ''; try { this.profile = (await getOverview()).profile; } catch (e) { if (!quiet) this.error = e.message; } finally { this.loading = false; } },
    async change() {
      this.pwErr = ''; this.pwOk = false;
      if (!this.cur) return (this.pwErr = 'Type your current password.');
      if (passwordProblem(this.n1)) return (this.pwErr = passwordProblem(this.n1).replace('The password', 'The new password'));
      if (this.n1 !== this.n2) return (this.pwErr = 'The two new passwords are not the same.');
      this.busy = true;
      try {
        const u = auth.currentUser;
        await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, this.cur));
        await updatePassword(u, this.n1);
        this.pwOk = true; this.cur = this.n1 = this.n2 = '';
      } catch (e) { this.pwErr = friendlyAuthError(e); }
      finally { this.busy = false; }
    },
    async out() { this.leaving = true; try { session.terms = null; clearOverview(); clearCalls(); clearDrafts(); await signOut(auth); this.ask = false; this.$router.replace('/login'); } finally { this.leaving = false; } }
  }
};
</script>
