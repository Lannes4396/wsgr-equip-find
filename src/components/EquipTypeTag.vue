<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ type?: string }>()

/** 同一族装备用同一套底色，扫一眼就能分出主炮、鱼雷、舰载机、雷达。 */
const TONES: Array<[RegExp, string]> = [
  [/主炮|副炮/, 'bg-warn/12 text-warn ring-warn/30'],
  [/鱼雷/, 'bg-ok/12 text-ok ring-ok/30'],
  [/战斗机|轰炸机|侦察机/, 'bg-ink-blue/12 text-ink-blue ring-ink-blue/30'],
  [/防空/, 'bg-ok/12 text-ok ring-ok/30'],
  [/雷达|声纳/, 'bg-ink-violet/12 text-ink-violet ring-ink-violet/30'],
  [/导弹|发射器/, 'bg-danger/12 text-danger ring-danger/30'],
  [/反潜|强化部件|炮弹|修理/, 'bg-panel-3 text-fg-2 ring-line'],
]

const tone = computed(() => TONES.find(([pattern]) => pattern.test(props.type ?? ''))?.[1] ?? 'bg-panel-3 text-fg-2 ring-line')
</script>

<template>
  <span
    v-if="type"
    class="shrink-0 rounded-md px-1.5 py-px text-[12px] leading-[18px] font-medium whitespace-nowrap ring-1 ring-inset"
    :class="tone"
  >
    {{ type }}
  </span>
</template>