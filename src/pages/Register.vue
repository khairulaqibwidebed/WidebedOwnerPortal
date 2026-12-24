<template>
  <AuthPage :class="{ 'is-sent': sent }" kind="owner" badge="For owners" :title="sent ? 'Check your email' : 'Create your account'" :sub="sent ? '' : 'Use the email address Widebed has for you.'">
    <form v-if="!sent" class="stack" @submit.prevent="submit" novalidate>
      <div class="field"><label for="em">Your email</label><input id="em" v-model.trim="email" type="email" autocomplete="username" autocapitalize="none" spellcheck="false" inputmode="email" placeholder="you@email.com" /></div>
      <div v-if="error" class="err pop" role="alert">{{ error }}</div>
      <button class="btn block" :class="{ 'is-busy': busy }" :disabled="busy">{{ busy ? 'Sending…' : 'Send me the link' }}</button>
      <p class="soft center">Already have one? <router-link to="/login" style="font-weight: 700">Sign in</router-link></p>
    </form>
    <div v-else class="stack">
      <p class="soft center">We sent a link to<br /><b style="color: var(--ink)">{{ sentTo }}</b></p>
      <p class="soft center">Open the link to choose your password, then come back and sign in.</p>
      <router-link class="btn block" to="/login">Go to sign in</router-link>
      <button type="button" class="btn line block" :class="{ 'is-busy': busy }" :disabled="busy || cooldown" @click="submit">{{ cooldown ? 'Email sent' : 'Send the email again' }}</button>
      <div v-if="error" class="err pop" role="alert">{{ error }}</div>
      <p class="soft center small">Can't find it? Look in your spam folder.</p>
    </div>
  </AuthPage>
</template>

<script>
import AuthPage from '@/components/AuthPage.vue';

export default {
  components: { AuthPage },
  data() { return { email: '', sent: false, sentTo: '', busy: false, error: '', cooldown: false }; },
  unmounted() { clearTimeout(this.timer); },
  methods: {
    async submit() {
      this.error = '';
      const email = this.sent ? this.sentTo : this.email;
      if (!email) return (this.error = 'Type your email.');
      this.busy = true;
      try {
        // The server checks the email is an owner in Widebed's system, then emails it a link to choose the password
        const r = await fetch('/api/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'Could not send the link. Please try again.');
        this.sent = true; this.sentTo = email;
        this.cooldown = true; this.timer = setTimeout(() => (this.cooldown = false), 30000);
      } catch (e) { this.error = e.message; }
      finally { this.busy = false; }
    }
  }
};
</script>

<style scoped>
/* "Check your email" is all centred, also on desktop, where the other forms' headings sit left */
.is-sent :deep(.auth-head) { justify-items: center; text-align: center; }
</style>
