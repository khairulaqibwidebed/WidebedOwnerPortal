<template>
  <!-- 7 Dec 2026 (Khairul): phones pick the payment method in this popup (bottom sheet) instead of cards on the page, so the page
       does not jump when the box under it changes size. Used by tenant Cleaning and Bills. -->
  <div class="cd" role="dialog" aria-modal="true" aria-labelledby="pms-t" @click.self="$emit('close')" @keydown.esc="$emit('close')">
    <div class="cd-card pms">
      <div id="pms-t" class="cd-title">Payment method</div>
      <div class="pms-list" role="radiogroup" aria-labelledby="pms-t">
        <button v-for="o in options" :key="o.id" type="button" role="radio" class="pms-opt" :class="{ on: value === o.id }" :aria-checked="String(value === o.id)" :disabled="o.disabled" :ref="value === o.id ? 'cur' : undefined" @click="$emit('pick', o.id)">
          <span class="bubble sm" v-html="icon(o.icon, 20)"></span>
          <span class="pms-txt"><b>{{ o.label }}{{ o.disabled ? ' (not available)' : '' }}</b><span class="soft small" v-if="o.sub">{{ o.sub }}</span></span>
          <span class="pms-dot" aria-hidden="true"></span>
        </button>
      </div>
      <button type="button" class="btn secondary" @click="$emit('close')">Close</button>
    </div>
  </div>
</template>
<script>
import { icon } from '@/lib/icons.js';
// options: [{ id, label, sub, icon, disabled }]; value: the picked id. Emits pick(id) and close.
export default {
  props: { options: { type: Array, default: () => [] }, value: { type: String, default: '' } },
  emits: ['pick', 'close'],
  mounted() {
    const cur = this.$refs.cur; (Array.isArray(cur) ? cur[0] : cur)?.focus?.();
    document.body.style.overflow = 'hidden';
  },
  unmounted() { document.body.style.overflow = ''; },
  methods: { icon }
};
</script>
<style scoped>
.pms-list { display: grid; gap: 8px; }
.pms-opt { display: flex; align-items: center; gap: 12px; width: 100%; padding: 12px 14px; min-height: 56px; border: 0; border-radius: 14px; background: #fff; box-shadow: 0 0 0 1.5px #eee3dd; color: var(--ink); font: inherit; text-align: left; cursor: pointer; transition: box-shadow .2s, background .2s, transform .15s; -webkit-tap-highlight-color: transparent; }
.pms-opt:active:not(:disabled) { transform: scale(.985); }
.pms-opt.on { background: var(--tint-2); box-shadow: 0 0 0 2px var(--brand); }
.pms-opt:disabled { opacity: .5; cursor: default; }
.pms-txt { flex: 1; min-width: 0; display: grid; gap: 1px; }
.pms-txt b { font-size: 15.5px; }
.pms-dot { flex: none; width: 22px; height: 22px; border-radius: 50%; box-shadow: inset 0 0 0 2px #d9ccc5; display: grid; place-items: center; }
.pms-opt.on .pms-dot { background: var(--brand); box-shadow: none; }
.pms-opt.on .pms-dot::after { content: ''; width: 9px; height: 9px; border-radius: 50%; background: #fff; }
@media (prefers-reduced-motion: reduce) { .pms-opt { transition: none; } .pms-opt:active:not(:disabled) { transform: none; } }
</style>
