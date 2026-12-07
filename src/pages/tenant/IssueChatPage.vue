<template>
  <!-- One report's chat on its own page (/t/issues/:id, the request no.) -->
  <div class="stack chat-page" ref="page" :style="chatH ? { '--chat-h': chatH } : null">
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
  data() { return { loading: true, error: '', issue: null, chatH: '' }; },
  mounted() {
    this.requestId = String(this.$route.params.id || '');
    this.load();
    this.$watch(() => live.at, () => this.quiet());
    // 7 Dec 2026: the chat reaches the bottom of the screen (above the phone tab bar). Only the space above and below the
    // message list is measured; the screen height itself is left to CSS (100dvh), so the phone address bar, the keyboard,
    // the page slide-in and the scroll position can't throw it off.
    this.sizer = new ResizeObserver(() => this.fit());
    this.$watch(() => [this.issue && this.issue.reason, !!this.issue, this.loading], () => this.$nextTick(() => this.fit()));
  },
  beforeUnmount() { this.sizer && this.sizer.disconnect(); },
  methods: {
    icon,
    fit() {
      const page = this.$refs.page;
      const box = page && page.querySelector('.lc');
      const list = page && page.querySelector('.lc-msgs');
      if (!box || !list) return;
      if (!this.watching) { this.watching = true; this.sizer.observe(box); this.sizer.observe(page); }
      // Distance from the top of the page, ignoring scroll and the slide-in animation (offsetTop does not include either)
      const topOf = el => { let y = 0; for (; el; el = el.offsetParent) y += el.offsetTop; return y; };
      const above = topOf(list);                                                       // top bar, heading card, chat title
      const below = topOf(box) + box.offsetHeight - (above + list.offsetHeight);       // message box and its border
      // The page's own bottom padding already leaves room for the phone tab bar, so ending there means no page scroll
      const wrap = page.closest('.page');
      const pad = wrap ? parseFloat(getComputedStyle(wrap).paddingBottom) || 0 : 24;
      const h = `calc(100dvh - ${Math.round(above + below + pad)}px)`;
      if (h !== this.chatH) this.chatH = h;
    },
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
.chat-page :deep(.lc-msgs) { height: var(--chat-h, calc(100dvh - 420px)); min-height: 220px; max-height: none; }
</style>
