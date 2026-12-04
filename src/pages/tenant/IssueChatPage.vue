<template>
  <!-- One report's chat on its own page (/t/issues/:id, the request no.) -->
  <div class="stack chat-page">
    <router-link to="/t/issues" class="back"><span v-html="icon('chevl', 20)"></span>Issues</router-link>
    <Loader :loading="loading" :error="error" :count="1" :rows="3" @retry="load">
      <div v-if="issue" class="stack">
        <div class="card pad head">
          <div><b>{{ issue.title }}</b><span class="soft small">{{ [issue.id, issue.area].filter(Boolean).join(' · ') }}</span></div>
          <span class="tag" :class="issue.status === 'In review' ? 'amber' : issue.status === 'Completed' ? 'green' : issue.status === 'Declined' ? '' : 'coral'">{{ issue.status }}</span>
        </div>
        <p v-if="issue.reason" class="note">Reason: {{ issue.reason }}</p>
        <IssueChat :issue="issue" @out="out" />
      </div>
      <div v-else class="card empty"><span>This chat was not found.</span></div>
    </Loader>
  </div>
</template>

<script>
import Loader from '@/components/Loader.vue';
import IssueChat from '@/components/IssueChat.vue';
import { tcall } from '@/lib/tenant.js';
import { live } from '@/lib/live.js';
import { markSeen } from '@/lib/issue-seen.js';
import { icon } from '@/lib/icons.js';

export default {
  components: { Loader, IssueChat },
  data() { return { loading: true, error: '', issue: null }; },
  mounted() {
    this.requestId = String(this.$route.params.id || '');
    this.load();
    this.$watch(() => live.at, () => this.quiet());
  },
  methods: {
    icon,
    out(e) { this.$router.replace({ path: '/t/login', query: { note: e.code || 'signin' } }); },
    async fetch() {
      const issue = (await tcall('issues')).issues.find(x => x.requestId === this.requestId && x.hasChat) || null;
      if (JSON.stringify(issue) !== JSON.stringify(this.issue)) this.issue = issue;
      markSeen(issue);
    },
    async load() {
      this.loading = true; this.error = '';
      try { await this.fetch(); } catch (e) { if (e.signedOut) return this.out(e); this.error = e.message; }
      finally { this.loading = false; }
    },
    async quiet() {
      if (this.loading) return;
      try { await this.fetch(); } catch (e) { if (e.signedOut) this.out(e); }
    }
  }
};
</script>

<style scoped>
.chat-page { max-width: 820px; margin: 0 auto; width: 100%; }
.head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding-top: 14px; padding-bottom: 14px; }
.head > div { display: grid; gap: 2px; min-width: 0; }
.head b { font-size: 16px; overflow-wrap: anywhere; }
.chat-page :deep(.lc-msgs) { height: calc(100dvh - 420px); min-height: 220px; max-height: none; }
</style>
