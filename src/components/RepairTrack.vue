<template>
  <!-- Reported -> Fixing -> Done (the PMS statuses New / In progress / Completed, lib/format.js STAGES) -->
  <div class="track" :class="{ fin: status === 'Completed', off: status === 'Cancelled' }" role="img" :aria-label="label">
    <template v-for="(s, i) in steps" :key="s.name">
      <div class="s" :class="i < cur || status === 'Completed' ? 'done' : i === cur ? 'now' : ''">
        <span class="dot" v-html="i < cur || status === 'Completed' ? icon('check', 18, 2.6) : icon(s.icon, 17)"></span>{{ s.name }}
      </div>
      <span v-if="i < steps.length - 1" class="ln" :class="{ done: i < cur || status === 'Completed' }"></span>
    </template>
  </div>
</template>
<script>
import { icon } from '@/lib/icons.js';
import { stepOf } from '@/lib/format.js';
export default {
  props: { status: { type: String, default: '' } },
  data() { return { steps: [{ name: 'Reported', icon: 'check' }, { name: 'Fixing', icon: 'wrench' }, { name: 'Done', icon: 'check' }] }; },
  computed: {
    cur() { return stepOf(this.status); },
    label() { return this.status === 'Cancelled' ? 'This repair was cancelled' : `Step ${this.cur + 1} of 3: ${this.steps[this.cur].name}`; }
  },
  methods: { icon }
};
</script>
