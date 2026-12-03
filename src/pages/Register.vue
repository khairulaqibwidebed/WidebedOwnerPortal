<template>
  <AuthPage kind="owner" badge="For owners" title="Create your account" sub="Use the email address Widebed has for you.">
    <form class="stack" @submit.prevent="submit" novalidate>
      <div class="field"><label for="em">Your email</label><input id="em" v-model.trim="email" type="email" autocomplete="username" inputmode="email" placeholder="you@email.com" /></div>
      <div class="field"><label for="pw">Make a password</label>
        <PasswordInput id="pw" v-model="password" autocomplete="new-password" placeholder="Make a password" />
        <ul class="rules" aria-label="Password rules"><li v-for="r in rules" :key="r.id" :class="{ met: r.met }"><i>{{ r.met ? '✓' : '' }}</i>{{ r.label }}</li></ul></div>
      <div class="field"><label for="pw2">Type it again</label><PasswordInput id="pw2" v-model="confirm" autocomplete="new-password" placeholder="Type the same password" />
        <p class="hint" v-if="confirm && confirm !== password" style="color: var(--warn)">The two passwords are not the same yet.</p></div>
      <div v-if="error" class="err pop" role="alert">{{ error }}</div>
      <button class="btn block" :class="{ 'is-busy': busy }" :disabled="busy">{{ busy ? 'Creating…' : 'Create my account' }}</button>
      <p class="soft center">Already have one? <router-link to="/login" style="font-weight: 700">Sign in</router-link></p>
    </form>
  </AuthPage>
</template>

<script>
import { signInWithEmailAndPassword, sendEmailVerification } from 'firebase/auth';
import { auth } from '@/firebase.js';
import PasswordInput from '@/components/PasswordInput.vue';
import AuthPage from '@/components/AuthPage.vue';
import { friendlyAuthError, passwordProblem, PW_RULES } from '@/lib/format.js';

// Plain words for each password rule (the rules themselves stay in lib/format.js, in step with api/register.js)
const WORDS = { len: 'At least 8 letters or numbers', upper: 'One capital letter (A–Z)', lower: 'One small letter (a–z)', num: 'One number (0–9)', sym: 'One symbol, like ! or #' };

export default {
  components: { PasswordInput, AuthPage },
  computed: { rules() { return PW_RULES.map(r => ({ ...r, label: WORDS[r.id] || r.label, met: r.ok(this.password) })); } },
  data() { return { email: '', password: '', confirm: '', busy: false, error: '' }; },
  methods: {
    async submit() {
      this.error = '';
      if (!this.email) return (this.error = 'Type your email.');
      if (passwordProblem(this.password)) return (this.error = passwordProblem(this.password));
      if (this.password !== this.confirm) return (this.error = 'The two passwords are not the same.');
      this.busy = true;
      try {
        // The server checks the email is an owner in Widebed's system before the account is made
        const r = await fetch('/api/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: this.email, password: this.password }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'Could not create the account. Please try again.');
        const cred = await signInWithEmailAndPassword(auth, this.email, this.password);
        await sendEmailVerification(cred.user);
        this.$router.replace('/verify');
      } catch (e) { this.error = e.code ? friendlyAuthError(e) : e.message; }
      finally { this.busy = false; }
    }
  }
};
</script>
