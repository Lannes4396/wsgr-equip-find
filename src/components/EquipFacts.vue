<script lang="ts">
import { ref } from 'vue'

/** 标签列宽度全表共用一个值，所以测量结果放在模块作用域，各行只往上抬，不回退。 */
const WIDEST = ref(0)
</script>

<script setup lang="ts">
import { computed, onMounted, watch } from 'vue'
import type { EquipRecord } from '@/core/library'
import { effectFacts, obtainFacts, statFacts, typeName, type Fact, type FactTone } from '@/core/facts'
import EquipTypeTag from './EquipTypeTag.vue'

const props = defineProps<{
  record: EquipRecord
  name?: string
  order?: string[]
  types?: Record<string, string>
  tiers?: Record<string, string>
}>()

const kind = computed(() => typeName(props.record, props.types ?? {}))
const stat = computed(() => statFacts(props.record, props.order ?? []))
const effect = computed(() => effectFacts(props.record))
const obtain = computed(() => obtainFacts(props.record, props.tiers ?? {}))

/** 装备特效按原句连着读，逐条上色反而碎。 */
const effectText = computed(() => effect.value.map((f) => f.text).join('；'))

/** 获取方式各用一套底色：自带、船坞、战利品、开发一眼可分。 */
const TONES: Partial<Record<FactTone, string>> = {
  own: 'bg-ink-blue/10 text-ink-blue ring-ink-blue/25',
  event: 'bg-warn/10 text-warn ring-warn/25',
  task: 'bg-warn/10 text-warn ring-warn/25',
  dock: 'bg-ink-violet/10 text-ink-violet ring-ink-violet/25',
  shop: 'bg-ok/10 text-ok ring-ok/25',
  dev: 'bg-panel-2 text-fg-2 ring-line',
  muted: 'bg-panel-2 text-fg-3 ring-line',
}

function toneOf(tone: FactTone): string {
  return TONES[tone] ?? 'bg-panel-2 text-fg-2 ring-line'
}

function hint(facts: Fact[]): string | undefined {
  if (!facts.some((f) => f.tip)) return undefined
  return facts.map((f) => f.tip ?? f.text).join('\n')
}

/**
 * 标签列宽度由该列最宽的内容决定（通常是最长的类型标签），全表共用同一个值，
 * 这样类型标签和下面几行标签的左边缘、右边缘都齐平。各行类型不同，所以取所有行里的最大值。
 */
const tagEl = ref<HTMLElement | null>(null)
const labelEl = ref<HTMLElement | null>(null)

function measure(): void {
  const width = Math.max(tagEl.value?.offsetWidth ?? 0, labelEl.value?.offsetWidth ?? 0)
  if (width > WIDEST.value) WIDEST.value = width
}

onMounted(measure)
watch([kind, () => props.record.index], measure)

const columns = computed(() =>
  WIDEST.value > 0 ? `${WIDEST.value}px minmax(0,1fr)` : 'max-content minmax(0,1fr)',
)
</script>

<template>
  <div class="grid min-w-0 items-center gap-x-3 gap-y-1.5" :style="{ gridTemplateColumns: columns }">
    <span ref="tagEl" class="justify-self-start">
      <EquipTypeTag v-if="kind" :type="kind" />
    </span>
    <p class="truncate text-[15px] leading-[22px] text-fg" :title="record.intro || undefined">
      {{ name || record.name }}
    </p>

    <span ref="labelEl" class="px-1.5 text-[12px] whitespace-nowrap text-fg-3">装备属性</span>
    <span v-if="stat.length" class="flex min-w-0 flex-wrap items-center gap-1">
      <span
        v-for="(fact, i) in stat"
        :key="i"
        class="shrink-0 rounded bg-panel-2 px-1.5 py-px ring-1 ring-line ring-inset"
      >
        <span class="text-[12px] text-fg-3">{{ fact.label }}</span>
        <span class="ml-1 text-[13px] font-medium text-fg">{{ fact.text }}</span>
      </span>
    </span>
    <span v-else class="text-[13px] text-fg-3">没有加成</span>

    <template v-if="effect.length">
      <span class="px-1.5 text-[12px] whitespace-nowrap text-fg-3">特殊效果</span>
      <span class="min-w-0 truncate text-[13px] leading-[19px] font-medium text-ink-violet" :title="effectText">
        {{ effectText }}
      </span>
    </template>

    <span class="px-1.5 text-[12px] whitespace-nowrap text-fg-3">获取方式</span>
    <span v-if="obtain.length" class="flex min-w-0 flex-wrap items-center gap-1" :title="hint(obtain)">
      <span
        v-for="(fact, i) in obtain"
        :key="i"
        class="shrink-0 rounded-md px-1.5 py-px text-[12px] leading-[18px] ring-1 ring-inset"
        :class="toneOf(fact.tone)"
        :title="fact.tip ?? fact.text"
      >
        {{ fact.text }}
      </span>
    </span>
    <span v-else class="text-[13px] text-fg-3">暂无记录</span>
  </div>
</template>