<template>
  <!-- The page the password email opens (/set-password?oobCode=...), for a new account and for "Forgot password" -->
  <AuthPage :class="{ 'is-message': state !== 'form' }" kind="owner" badge="For owners" :title="title" :sub="state === 'ended' ? 'It has expired or was already used.' : ''">
    <p v-if="state === 'loading'" class="soft center">Checking your link…</p>

    <form v-else-if="state === 'form'" class="stack" @submit.prevent="save" novalidate>
      <p class="soft">For <b style="color: var(--ink)">{{ email }}</b></p>
      <input type="email" :value="email" autocomplete="username" hidden readonly />
      <div class="field"><label for="pw">Make a password</label>
        <PasswordInput id="pw" v-model="password" autocomplete="new-password" placeholder="Make a password" />
        <ul class="rules" aria-label="Password rules"><li v-for="r in rules" :key="r.id" :class="{ met: r.met }"><i>{{ r.met ? '✓' : '' }}</i>{{ r.label }}</li></ul></div>
      <div class="field"><label for="pw2">Type it again</label><PasswordInput id="pw2" v-model="confirm" autocomplete="new-password" placeholder="Type the same password" />
        <p class="hint" v-if="confirm && confirm !== password" style="color: var(--warn)">The two passwords are not the same yet.</p></div>
      <div v-if="error" class="err pop" role="alert">{{ error }}</div>
      <button class="btn block" :class="{ 'is-busy': busy }" :disabled="busy">{{ busy ? 'Saving…' : 'Save password' }}</button>
    </form>

    <div v-else-if="state === 'ended'" class="stack">
      <router-link class="btn block" to="/register">Send me a new link</router-link>
      <p class="soft center">Already set your password? <router-link to="/login" style="font-weight: 700">Sign in</router-link></p>
    </div>

    <div v-else class="stack">
      <div class="err pop" role="alert">{{ error }}</div>
      <button type="button" class="btn block" @click="check">Try again</button>
    </div>
  </AuthPage>
</template>

<script>
import { verifyPasswordResetCode, confirmPasswordReset, signOut } from 'firebase/auth';
import { auth } from '@/firebase.js';
import { clearCalls } from '@/lib/api.js';
import AuthPage from '@/components/AuthPage.vue';
import PasswordInput from '@/components/PasswordInput.vue';
import { friendlyAuthError, passwordProblem, PW_RULES } from '@/lib/format.js';

// Plain words for each password rule (the rules themselves stay in lib/format.js)
const WORDS = { len: 'At least 8 letters or numbers', upper: 'One capital letter (A–Z)', lower: 'One small letter (a–z)', num: 'One number (0–9)', sym: 'One symbol, like ! or #' };
const ENDED = ['auth/expired-action-code', 'auth/invalid-action-code', 'auth/user-not-found'];

export default {
  components: { AuthPage, PasswordInput },
  data() { return { state: 'loading', email: '', password: '', confirm: '', busy: false, error: '' }; },
  computed: {
    code() { return String(this.$route.query.oobCode || ''); },
    title() { return this.state === 'ended' ? 'This link has ended' : 'Set your password'; },
    rules() { return PW_RULES.map(r => ({ ...r, label: WORDS[r.id] || r.label, met: r.ok(this.password) })); }
  },
  mounted() { this.check(); },
  methods: {
    async check() {
      this.state = 'loading'; this.error = '';
      if (!this.code) return (this.state = 'ended');
      try { this.email = await verifyPasswordResetCode(auth, this.code); this.state = 'form'; }
      catch (e) {
        if (ENDED.includes(e.code)) return (this.state = 'ended');
        this.error = friendlyAuthError(e); this.state = 'failed';
      }
    },
    async save() {
      this.error = '';
      if (passwordProblem(this.password)) return (this.error = passwordProblem(this.password));
      if (this.password !== this.confirm) return (this.error = 'The two passwords are not the same.');
      this.busy = true;
      try {
        await confirmPasswordReset(auth, this.code, this.password);
        clearCalls(); await signOut(auth);   // an older sign-in on this device no longer works
        this.$router.replace('/login');
      } catch (e) {
        if (ENDED.includes(e.code)) this.state = 'ended';
        else this.error = e.code === 'auth/password-does-not-meet-requirements' ? passwordProblem('') : friendlyAuthError(e);
      } finally { this.busy = false; }
    }
  }
};
</script>

<style scoped>
/* A message (not a form) is all centred, also on desktop */
.is-message :deep(.auth-head) { justify-items: center; text-align: center; }
</style>
