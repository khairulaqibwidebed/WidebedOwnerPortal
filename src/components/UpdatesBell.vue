<template>
  <!-- The bell (7 Dec 2026): opens a popup of the newest updates; "See all updates" opens the full page (pages/Updates.vue). Phones open that page at once. -->
  <button ref="bell" type="button" class="icon-link" aria-label="Updates" aria-haspopup="dialog" :aria-expanded="String(open)" @click="toggle">
    <span v-html="icon('bell', 20)"></span><span v-if="updates.fresh" class="dot"></span>
  </button>
  <Teleport to="body">
    <div v-if="open" class="nt-back" @click.self="close">
      <div ref="panel" class="nt pop" role="dialog" aria-label="Updates" tabindex="-1" :style="pos">
        <div class="nt-head"><b>Updates</b><button type="button" class="nt-read" :disabled="!anyNew" @click="readAll">Mark all as read</button></div>
        <div class="nt-list">
          <p v-if="loading" class="soft nt-note">Loading…</p>
          <p v-else-if="error" class="soft nt-note" role="alert">{{ error }}</p>
          <p v-else-if="!items.length" class="soft nt-note">No updates yet.</p>
          <router-link v-for="(n, i) in items" :key="i" :to="n.to" class="nt-item" :class="{ fresh: n.isNew }" @click="close">
            <span class="bubble sm" :class="n.tone" v-html="icon(n.icon, 20)"></span>
            <span class="nt-text"><b>{{ n.title }}</b><span class="soft small">{{ n.sub }}</span><span class="soft small">{{ dmy(n.date) }}</span></span>
            <i v-if="n.isNew" aria-label="New"></i>
          </router-link>
        </div>
        <router-link to="/updates" class="nt-all" @click="close">See all updates</router-link>
      </div>
    </div>
  </Teleport>
</template>

<script>
import { call } from '@/lib/api.js';
import { updates, buildUpdates, markSeen, lastSeen } from '@/lib/updates.js';
import { icon } from '@/lib/icons.js';
import { dmy } from '@/lib/format.js';

const ok = p => p.catch(() => null);
export default {
  data() { return { updates, open: false, loading: false, error: '', items: [], pos: null }; },
  computed: { anyNew() { return this.items.some(x => x.isNew); } },
  watch: { '$route.path'() { this.close(); } },
  beforeUnmount() { this.listen(false); },
  methods: {
    icon, dmy,
    toggle() {
      if (window.matchMedia('(max-width: 640px)').matches) { if (this.$route.path !== '/updates') this.$router.push('/updates'); return; }
      if (this.open) this.close(); else this.show();
    },
    async show() {
      // Under the bell, its right edge in line with it
      const r = this.$refs.bell.getBoundingClientRect();
      this.pos = { '--top': `${Math.round(r.bottom + 10)}px`, '--right': `${Math.max(12, Math.round(document.documentElement.clientWidth - r.right))}px` };
      this.open = true; this.listen(true);
      this.$nextTick(() => this.$refs.panel?.focus({ preventScroll: true }));
      this.loading = !this.items.length; this.error = '';
      try {
        const [pa, tk, rq] = await Promise.all([call('payments'), ok(call('tickets')), ok(call('bookingRequests'))]);
        const seen = lastSeen();
        this.items = buildUpdates({ payments: pa.payments, tickets: tk?.tickets || [], requests: rq?.requests || [] }).map(x => ({ ...x, isNew: x.date > seen }));
      } catch (e) { if (!this.items.length) this.error = e.message; }
      this.loading = false;
    },
    close() { if (!this.open) return; this.open = false; this.listen(false); },
    listen(on) {
      const f = on ? 'addEventListener' : 'removeEventListener';
      this.onKey ||= e => { if (e.key === 'Escape') { this.close(); this.$refs.bell?.focus(); } };
      window[f]('keydown', this.onKey);
      window[f]('resize', this.close);
    },
    readAll() { markSeen(this.items); this.items = this.items.map(x => ({ ...x, isNew: false })); }
  }
};
</script>

<style scoped>
.nt-back { position: fixed; inset: 0; z-index: 60; }
.nt { position: fixed; top: var(--top); right: var(--right); width: 390px; max-height: min(600px, calc(100dvh - var(--top) - 16px)); display: flex; flex-direction: column; background: #fff; border-radius: 18px; box-shadow: 0 12px 32px #1f232829, 0 0 0 1px var(--line); overflow: hidden; outline: none; }
.nt-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 14px 16px; border-bottom: 1px solid var(--line); }
.nt-head b { font-size: 17px; }
.nt-read { border: 0; background: none; padding: 4px 0; font: 600 13.5px var(--font); color: var(--mute); cursor: pointer; }
.nt-read:disabled { opacity: .45; cursor: default; }
.nt-list { overflow-y: auto; overscroll-behavior: contain; min-height: 0; }
.nt-note { margin: 0; padding: 24px 16px; text-align: center; }
.nt-item { display: flex; align-items: flex-start; gap: 12px; padding: 12px 16px; color: var(--ink); }
.nt-item:hover { background: var(--bg); }
.nt-item.fresh { background: var(--tint-2); }
.nt-text { flex: 1; min-width: 0; display: grid; gap: 2px; }
.nt-text b { font-size: 14.5px; overflow-wrap: anywhere; }
.nt-item i { flex: none; width: 9px; height: 9px; margin-top: 6px; border-radius: 50%; background: var(--brand); }
.nt-all { display: block; padding: 14px; text-align: center; border-top: 1px solid var(--line); font-weight: 700; font-size: 14.5px; color: var(--accent); }
</style>
