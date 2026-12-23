<template>
  <!-- Owner sign-in (/login). Tenants have their own page, /t/login (Dec 2026 redesign). -->
  <AuthPage kind="owner" badge="For owners" :title="forgot ? 'Forgot your password?' : 'Owner sign in'" :sub="forgot ? 'Type your email. We will send you a link to make a new password.' : 'See your units, bookings and payments.'">
    <form class="stack" @submit.prevent="submit" novalidate>
      <template v-if="!forgot">
        <div class="field"><label for="who">Your email</label>
          <input id="who" v-model.trim="id" type="email" autocomplete="username" autocapitalize="none" spellcheck="false" inputmode="email" placeholder="you@email.com" /></div>
        <div class="field">
          <div style="display: flex; justify-content: space-between; align-items: baseline"><label for="pw">Password</label><button type="button" class="link-btn" style="font-size: 14px" @click="openForgot">Forgot it?</button></div>
          <PasswordInput id="pw" v-model="password" autocomplete="current-password" placeholder="Your password" />
        </div>
        <div v-if="error" class="err pop" role="alert">{{ error }}</div>
        <button class="btn block" :class="{ 'is-busy': busy }" :disabled="busy">{{ busy ? 'Signing in…' : 'Sign in' }}</button>
        <p class="soft center">First time here? <router-link to="/register" style="font-weight: 700">Create my account</router-link></p>
      </template>
      <template v-else>
        <div class="field"><label for="em2">Your email</label><input id="em2" v-model.trim="email" type="email" autocomplete="username" inputmode="email" placeholder="you@email.com" /></div>
        <div v-if="error" class="err pop" role="alert">{{ error }}</div>
        <div v-if="sent" class="ok pop">If this email has an account, a link to choose a new password is on its way. Please also look in your spam folder.</div>
        <button class="btn block" :class="{ 'is-busy': busy }" :disabled="busy">{{ busy ? 'Sending…' : 'Send me the link' }}</button>
        <p class="center"><button type="button" class="link-btn" @click="forgot = false; sent = false; error = ''">Back to sign in</button></p>
      </template>
    </form>
    <router-link :to="{ path: '/t/login', query: id && !id.includes('@') ? { b: id } : {} }" class="switch-link">
      <span class="bubble sm white" v-html="icon('bed', 20)"></span><span><small>Are you a tenant?</small><b>Go to tenant sign in</b></span><span v-html="icon('chev', 20)"></span>
    </router-link>
  </AuthPage>
</template>

<script>
import { signInWithEmailAndPassword } from 'firebase/auth';
import { auth } from '@/firebase.js';
import { friendlyAuthError } from '@/lib/format.js';
import { guardAttempt } from '@/lib/login-guard.js';
import { tenantLogin } from '@/lib/tenant.js';
import { clearStay } from '@/lib/stay.js';
import { markSignedIn } from '@/lib/session.js';
import { icon } from '@/lib/icons.js';
import PasswordInput from '@/components/PasswordInput.vue';
import AuthPage from '@/components/AuthPage.vue';

const tries = (msg, left) => (left > 0 && left <= 3 ? `${msg} ${left} ${left === 1 ? 'try' : 'tries'} left before sign-in is locked for 15 minutes.` : msg);

export default {
  components: { PasswordInput, AuthPage },
  data() { return { id: '', password: '', email: '', busy: false, error: '', forgot: false, sent: false }; },
  methods: {
    icon,
    openForgot() { this.forgot = true; this.error = ''; this.email = this.id.includes('@') ? this.id : ''; },
    async submit() {
      this.error = '';
      if (this.forgot) return this.reset();
      if (!this.id) return (this.error = 'Type your email.');
      if (!this.password) return (this.error = 'Type your password.');
      this.busy = true;
      try {
        if (this.id.includes('@')) {
          // 26 Nov 2026: the server checks the password first and counts wrong ones (api/login-guard.js)
          const g = await guardAttempt(this.id, this.password);
          if (g.ok === false) { this.error = g.code === 'auth/invalid-credential' ? tries(g.error, g.left) : g.error; return; }
          await signInWithEmailAndPassword(auth, this.id, this.password);
          markSignedIn('owner');
          this.$router.replace('/home');
        } else {
          // A tenant typed a booking no. here by mistake: sign them in all the same
          await tenantLogin(this.id, this.password);
          clearStay(); markSignedIn('tenant');
          this.$router.replace('/t/stay');
        }
      } catch (e) {
        this.error = this.id.includes('@') ? friendlyAuthError(e) : e.status === 401 ? tries(e.message, e.left) : e.message;
      } finally { this.busy = false; }
    },
    async reset() {
      if (!this.email) return (this.error = 'Type your email.');
      this.busy = true;
      // Our own email and set-password page (api/register.js); it answers the same whether or not the email is an owner's
      try {
        const r = await fetch('/api/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: this.email, forgot: true }) });
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Could not send the link. Please try again.');
        this.sent = true;
      } catch (e) { this.error = e.message; }
      finally { this.busy = false; }
    }
  }
};
</script>
