<template>
  <AuthPage kind="owner">
    <div class="auth-head">
      <span class="bubble lg" style="width: 80px; height: 80px; border-radius: 26px" v-html="icon('chat', 38)"></span>
      <h1>Check your email</h1>
      <p class="soft" style="font-size: 16px">We sent a link to<br /><b style="color: var(--ink)">{{ email }}</b></p>
      <p class="soft">Open the link in that email, then come back here.</p>
    </div>
    <div class="stack">
      <button class="btn block" :disabled="busy" @click="check">I have opened the link</button>
      <button class="btn line block" :disabled="busy || cooldown" @click="resend">{{ cooldown ? 'Email sent' : 'Send the email again' }}</button>
      <div v-if="msg" class="ok pop">{{ msg }}</div>
      <div v-if="error" class="err pop" role="alert">{{ error }}</div>
      <p class="soft center small">Can't find it? Look in your spam folder. <button class="link-btn" @click="out">Use a different email</button></p>
    </div>
  </AuthPage>
</template>

<script>
import { clearCalls } from '@/lib/api.js';
import { sendEmailVerification, signOut } from 'firebase/auth';
import { auth } from '@/firebase.js';
import { session, markSignedIn } from '@/lib/session.js';
import { friendlyAuthError } from '@/lib/format.js';
import { icon } from '@/lib/icons.js';
import AuthPage from '@/components/AuthPage.vue';

export default {
  components: { AuthPage },
  data() { return { busy: false, msg: '', error: '', cooldown: false }; },
  computed: { email() { return session.user?.email || ''; } },
  methods: {
    icon,
    async check() {
      this.error = this.msg = ''; this.busy = true;
      try {
        await auth.currentUser.reload(); await auth.currentUser.getIdToken(true);
        if (auth.currentUser.emailVerified) { session.verified = true; markSignedIn('owner'); this.$router.replace('/home'); }
        else this.error = 'Not confirmed yet. Open the link in the email first.';
      } catch (e) { this.error = friendlyAuthError(e); }
      finally { this.busy = false; }
    },
    async resend() {
      this.error = this.msg = ''; this.busy = true;
      try { await sendEmailVerification(auth.currentUser); this.msg = 'Sent. Please also look in your spam folder.'; this.cooldown = true; setTimeout(() => (this.cooldown = false), 30000); }
      catch (e) { this.error = friendlyAuthError(e); }
      finally { this.busy = false; }
    },
    async out() { clearCalls(); await signOut(auth); this.$router.replace('/login'); }
  }
};
</script>
