<template>
  <div>
    <div class="brand-head"><img src="/logo.png" alt="" /><h1>PMS-Assist</h1><p class="sub">{{ who === 'tenant' ? 'Sign in with your booking no. to see your stay.' : 'Sign in to see your units, stays and payments.' }}</p></div>
    <!-- 2 Dec 2026: two ways in. Owner = email + password (Firebase, unchanged). Tenant = booking no. + password (api/tenant.js). -->
    <div class="seg" role="tablist" :style="{ '--i': who === 'tenant' ? 1 : 0, '--n': 2 }">
      <button type="button" role="tab" :aria-selected="who === 'owner'" :class="{ on: who === 'owner' }" @click="pick('owner')">Owner</button>
      <button type="button" role="tab" :aria-selected="who === 'tenant'" :class="{ on: who === 'tenant' }" @click="pick('tenant')">Tenant</button>
    </div>

    <form v-if="who === 'tenant'" class="card" @submit.prevent="tenantSubmit" novalidate>
      <label for="bno">Booking no.</label>
      <input id="bno" v-model.trim="bookingNo" type="text" autocomplete="username" autocapitalize="characters" spellcheck="false" placeholder="e.g. DM-015" />
      <label for="tpw">Password</label>
      <PasswordInput id="tpw" v-model="tPassword" autocomplete="current-password" placeholder="From your Widebed email or message" />
      <div v-if="error" class="err pop">{{ error }}</div>
      <button class="btn block" :class="{ 'is-busy': busy }" :disabled="busy">{{ busy ? 'Signing in…' : 'Sign in' }}</button>
      <p class="hint center">Lost your password? Please contact Widebed and we will send you a new one.</p>
    </form>

    <template v-else>
      <form class="card" @submit.prevent="submit" novalidate>
        <template v-if="!forgot">
          <label for="em">Email</label>
          <input id="em" v-model.trim="email" type="email" autocomplete="username" inputmode="email" />
          <label for="pw">Password</label>
          <PasswordInput id="pw" v-model="password" autocomplete="current-password" placeholder="Enter your password" />
          <div v-if="error" class="err pop">{{ error }}</div>
          <button class="btn block" :class="{ 'is-busy': busy }" :disabled="busy">{{ busy ? 'Signing in…' : 'Sign in' }}</button>
          <p class="hint center"><button type="button" class="link-btn" @click="forgot = true; error = ''">Forgot password?</button></p>
        </template>
        <template v-else>
          <label for="em2">Your email</label>
          <input id="em2" v-model.trim="email" type="email" autocomplete="username" inputmode="email" />
          <div v-if="error" class="err pop">{{ error }}</div>
          <div v-if="sent" class="ok">If this email has an account, a link to choose a new password is on its way.</div>
          <button class="btn block" :class="{ 'is-busy': busy }" :disabled="busy">{{ busy ? 'Sending…' : 'Send reset link' }}</button>
          <p class="hint center"><button type="button" class="link-btn" @click="forgot = false; sent = false; error = ''">Back to sign in</button></p>
        </template>
      </form>
      <p class="center hint">First time? <router-link to="/register">Create your account</router-link></p>
    </template>
  </div>
</template>

<script>
import { signInWithEmailAndPassword, sendPasswordResetEmail } from 'firebase/auth';
import { auth } from '@/firebase.js';
import { friendlyAuthError } from '@/lib/format.js';
import { guardAttempt } from '@/lib/login-guard.js';
import { tenantLogin } from '@/lib/tenant.js';
import PasswordInput from '@/components/PasswordInput.vue';

// Why a tenant was sent back here (?note=, from pages/tenant/Stay.vue). Fixed texts only, so a link can't show its own message.
const NOTES = {
  signin: 'Please sign in again. If your password was changed, use the new one.',
  ended: 'Your access to this booking has ended. Please contact Widebed if you need anything.',
  inactive: 'This booking is not active. Please contact Widebed.',
  early: 'Your login is not open yet. It opens one day before check-in.'
};

export default {
  components: { PasswordInput },
  data() {
    // /login?tab=tenant&b=DM-015 (the link in the tenant's email or WhatsApp) opens the Tenant tab with the booking no. filled in
    const q = this.$route.query;
    return { who: q.tab === 'tenant' || q.b ? 'tenant' : 'owner', bookingNo: typeof q.b === 'string' ? q.b.slice(0, 40) : '', tPassword: '',
      email: '', password: '', busy: false, error: NOTES[q.note] || '', forgot: false, sent: false };
  },
  methods: {
    pick(w) {
      if (w === this.who) return;
      this.who = w; this.error = '';
      this.$router.replace({ query: w === 'tenant' ? { tab: 'tenant', ...(this.bookingNo ? { b: this.bookingNo } : {}) } : {} });
    },
    async tenantSubmit() {
      this.error = '';
      if (!this.bookingNo) return (this.error = 'Type your booking no.');
      if (!this.tPassword) return (this.error = 'Type your password.');
      this.busy = true;
      try {
        await tenantLogin(this.bookingNo, this.tPassword);
        this.$router.replace('/t/stay');
      } catch (e) {
        this.error = e.status === 401 && e.left > 0 && e.left <= 3
          ? `${e.message} ${e.left} ${e.left === 1 ? 'try' : 'tries'} left before sign-in is locked for 15 minutes.` : e.message;
      } finally { this.busy = false; }
    },
    async submit() {
      this.error = '';
      if (!this.email) return (this.error = 'Type your email.');
      this.busy = true;
      try {
        if (this.forgot) { await sendPasswordResetEmail(auth, this.email).catch(e => { if (e.code !== 'auth/user-not-found') throw e; }); this.sent = true; return; }
        if (!this.password) return (this.error = 'Type your password.');
        // 26 Nov 2026: the server checks the password first and counts wrong ones (api/login-guard.js)
        const g = await guardAttempt(this.email, this.password);
        if (g.ok === false) {
          this.error = g.code === 'auth/invalid-credential' && g.left > 0 && g.left <= 3
            ? `${g.error} ${g.left} ${g.left === 1 ? 'try' : 'tries'} left before sign-in is locked for 15 minutes.` : g.error;
          return;
        }
        await signInWithEmailAndPassword(auth, this.email, this.password);
        this.$router.replace('/units');
      } catch (e) { this.error = friendlyAuthError(e); }
      finally { this.busy = false; }
    }
  }
};
</script>
