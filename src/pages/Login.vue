<template>
  <div>
    <div class="brand-head"><img src="/logo.png" alt="" /><h1>PMS-Assist</h1><p class="sub">Sign in with your email (owners) or booking no. (tenants).</p></div>
    <!-- 2 Dec 2026: one form for both. With "@" = owner (email + password, Firebase, unchanged). Without = tenant
         (booking no. + password, api/tenant.js). The two sessions stay separate (lib/session.js, lib/tenant.js). -->
    <form class="card" @submit.prevent="submit" novalidate>
      <template v-if="!forgot">
        <label for="who">Email or booking no.</label>
        <input id="who" v-model.trim="id" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="e.g. you@email.com or DM-015" />
        <label for="pw">Password</label>
        <PasswordInput id="pw" v-model="password" autocomplete="current-password" placeholder="Enter your password" />
        <div v-if="error" class="err pop">{{ error }}</div>
        <button class="btn block" :class="{ 'is-busy': busy }" :disabled="busy">{{ busy ? 'Signing in…' : 'Sign in' }}</button>
        <p class="hint center"><button type="button" class="link-btn" @click="openForgot">Forgot password?</button></p>
        <p class="hint center">Tenants: use the password from your check-in email, or ask Widebed for a new one.</p>
      </template>
      <template v-else>
        <label for="em2">Your email</label>
        <input id="em2" v-model.trim="email" type="email" autocomplete="username" inputmode="email" />
        <div v-if="error" class="err pop">{{ error }}</div>
        <div v-if="sent" class="ok">If this email has an account, a link to choose a new password is on its way.</div>
        <button class="btn block" :class="{ 'is-busy': busy }" :disabled="busy">{{ busy ? 'Sending…' : 'Send reset link' }}</button>
        <p class="hint center">For owners. Tenants, please ask Widebed for a new password.</p>
        <p class="hint center"><button type="button" class="link-btn" @click="forgot = false; sent = false; error = ''">Back to sign in</button></p>
      </template>
    </form>
    <p class="center hint">Owner, first time? <router-link to="/register">Create your account</router-link></p>
  </div>
</template>

<script>
import { signInWithEmailAndPassword, sendPasswordResetEmail } from 'firebase/auth';
import { auth } from '@/firebase.js';
import { friendlyAuthError } from '@/lib/format.js';
import { guardAttempt } from '@/lib/login-guard.js';
import { tenantLogin } from '@/lib/tenant.js';
import PasswordInput from '@/components/PasswordInput.vue';

// Why a tenant was sent back here (?note=, from the tenant pages). Fixed texts only, so a link can't show its own message.
const NOTES = {
  signin: 'Please sign in again. If your password was changed, use the new one.',
  ended: 'Your access to this booking has ended. Please contact Widebed if you need anything.',
  inactive: 'This booking is not active. Please contact Widebed.',
  early: 'Your login is not open yet. It opens one day before check-in.'
};
const tries = (msg, left) => (left > 0 && left <= 3 ? `${msg} ${left} ${left === 1 ? 'try' : 'tries'} left before sign-in is locked for 15 minutes.` : msg);

export default {
  components: { PasswordInput },
  data() {
    // /login?tab=tenant&b=DM-015 (the link in the tenant's email or WhatsApp) fills in the booking no.
    const q = this.$route.query;
    return { id: typeof q.b === 'string' ? q.b.slice(0, 40) : '', password: '', email: '', busy: false, error: NOTES[q.note] || '', forgot: false, sent: false };
  },
  methods: {
    openForgot() { this.forgot = true; this.error = ''; this.email = this.id.includes('@') ? this.id : ''; },
    async submit() {
      this.error = '';
      if (this.forgot) return this.reset();
      if (!this.id) return (this.error = 'Type your email or booking no.');
      if (!this.password) return (this.error = 'Type your password.');
      this.busy = true;
      try {
        if (this.id.includes('@')) {
          // Owner. 26 Nov 2026: the server checks the password first and counts wrong ones (api/login-guard.js)
          const g = await guardAttempt(this.id, this.password);
          if (g.ok === false) { this.error = g.code === 'auth/invalid-credential' ? tries(g.error, g.left) : g.error; return; }
          await signInWithEmailAndPassword(auth, this.id, this.password);
          this.$router.replace('/units');
        } else {
          await tenantLogin(this.id, this.password);
          this.$router.replace('/t/stay');
        }
      } catch (e) {
        this.error = this.id.includes('@') ? friendlyAuthError(e) : e.status === 401 ? tries(e.message, e.left) : e.message;
      } finally { this.busy = false; }
    },
    async reset() {
      if (!this.email) return (this.error = 'Type your email.');
      this.busy = true;
      try { await sendPasswordResetEmail(auth, this.email).catch(e => { if (e.code !== 'auth/user-not-found') throw e; }); this.sent = true; }
      catch (e) { this.error = friendlyAuthError(e); }
      finally { this.busy = false; }
    }
  }
};
</script>
