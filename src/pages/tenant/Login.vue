<template>
  <!-- Tenant sign-in (/t/login): booking no. + password (lib/tenant.js, api/tenant.js). Old links /login?tab=tenant&b=... come here. -->
  <AuthPage kind="tenant" badge="For tenants" title="Tenant sign in" sub="See your stay, door code and cleaning.">
    <form class="stack" @submit.prevent="submit" novalidate>
      <div v-if="note" class="note" role="status"><span v-html="icon('info', 20)"></span><span>{{ note }}</span></div>
      <div class="field"><label for="bk">Booking no.</label>
        <input id="bk" v-model.trim="id" type="text" autocomplete="username" autocapitalize="characters" spellcheck="false" placeholder="e.g. DM-015" />
        <p class="hint">It is in your check-in email or WhatsApp from Widebed.</p></div>
      <div class="field"><label for="pw">Password</label><PasswordInput id="pw" v-model="password" autocomplete="current-password" placeholder="Your password" /></div>
      <div v-if="error" class="err pop" role="alert">{{ error }}</div>
      <button class="btn block" :class="{ 'is-busy': busy }" :disabled="busy">{{ busy ? 'Signing in…' : 'Sign in' }}</button>
      <p class="soft center">Forgot your password? Please ask Widebed for a new one.</p>
    </form>
    <router-link to="/login" class="switch-link">
      <span class="bubble sm white" v-html="icon('building', 20)"></span><span><small>Are you an owner?</small><b>Go to owner sign in</b></span><span v-html="icon('chev', 20)"></span>
    </router-link>
  </AuthPage>
</template>

<script>
import { tenantLogin } from '@/lib/tenant.js';
import { clearStay } from '@/lib/stay.js';
import { markSignedIn } from '@/lib/session.js';
import { icon } from '@/lib/icons.js';
import PasswordInput from '@/components/PasswordInput.vue';
import AuthPage from '@/components/AuthPage.vue';

// Why a tenant was sent back here (?note=, from the tenant pages). Fixed texts only, so a link can't show its own message.
const NOTES = {
  signin: 'Please sign in again. If your password was changed, use the new one.',
  ended: 'Your access to this booking has ended. Please contact Widebed if you need anything.',
  inactive: 'This booking is not active. Please contact Widebed.',
  early: 'Your login is not open yet. It opens shortly before your check-in.'
};
const tries = (msg, left) => (left > 0 && left <= 3 ? `${msg} ${left} ${left === 1 ? 'try' : 'tries'} left before sign-in is locked for 15 minutes.` : msg);

export default {
  components: { PasswordInput, AuthPage },
  data() {
    // /t/login?b=DM-015 (the link in the tenant's email or WhatsApp) fills in the booking no.
    const q = this.$route.query;
    return { id: typeof q.b === 'string' ? q.b.slice(0, 40) : '', password: '', busy: false, error: '', note: NOTES[q.note] || '' };
  },
  methods: {
    icon,
    async submit() {
      this.error = '';
      if (!this.id) return (this.error = 'Type your booking no.');
      if (!this.password) return (this.error = 'Type your password.');
      this.busy = true;
      try { await tenantLogin(this.id, this.password); clearStay(); markSignedIn('tenant'); this.$router.replace('/t/stay'); }
      catch (e) { this.error = e.status === 401 ? tries(e.message, e.left) : e.message; }
      finally { this.busy = false; }
    }
  }
};
</script>
