<template>
  <router-link :to="{ path: `/maintenance/${t.id}`, query: fromUnit ? { from: t.unitId || fromUnit } : {} }" class="card pad hov" style="display: grid; gap: 14px; color: var(--ink)">
    <div style="display: flex; gap: 10px; align-items: flex-start">
      <div style="min-width: 0"><b style="font-size: 16px">{{ t.title }}</b>
        <div class="soft small"><template v-if="!fromUnit">{{ t.unit }} · </template>{{ t.date ? 'reported ' + dmy(t.date) : '' }}</div></div>
      <span class="tag" :class="cls" style="margin-left: auto">{{ word }}</span>
    </div>
    <RepairTrack :status="t.status" />
  </router-link>
</template>
<script>
import RepairTrack from '@/components/RepairTrack.vue';
import { dmy } from '@/lib/format.js';
import { repairWord, repairTone } from '@/lib/repairs.js';
export default {
  components: { RepairTrack },
  props: { t: { type: Object, required: true }, fromUnit: { type: String, default: '' } },
  computed: { word() { return repairWord(this.t.status); }, cls() { return repairTone(this.t.status); } },
  methods: { dmy }
};
</script>
