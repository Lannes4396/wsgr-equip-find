<script setup lang="ts">
import { computed, ref } from 'vue'
import { Image, Pencil, Trash2 } from 'lucide-vue-next'
import type { Slot } from '@/core/types'
import { detailSections, typeName } from '@/core/facts'
import { slotLabel } from '@/lib/labels'
import { useModelStore } from '@/stores/model'
import CropThumb from './CropThumb.vue'
import EquipDrop from './EquipDrop.vue'
import EquipIcon from './EquipIcon.vue'

/**
 * 移动端的单件详情。交互与 SlotRow 一致：截图定位、装备按钮换装备、垃圾桶删除，
 * 差别只在布局竖起来、并且把行内 tooltip 的内容直接写成正文（触摸屏没有悬停）。
 */
const props = defineProps<{
  slot: Slot
  bitmap: ImageBitmap | null
  selected: boolean
  open: boolean
}>()

const emit = defineEmits<{
  select: []
  remove: []
  toggle: []
  pick: [number]
  browse: []
  close: []
}>()

const thumb = ref<HTMLButtonElement | null>(null)
/** 抽屉在屏幕上偏下，面板往上弹更稳；只在打开那一刻量一次。 */
const side = ref<'top' | 'bottom'>('bottom')

function openDrop(): void {
  const rect = thumb.value?.getBoundingClientRect()
  side.value = rect && window.innerHeight - rect.bottom < 340 ? 'top' : 'bottom'
  emit('toggle')
}
const model = useModelStore()

const cell = computed(() => props.slot.cell)
/** 固定引用：传字面量空数组会让面板的候选监听每帧都认为换了内容。 */
const candidates = computed(() => cell.value?.cands ?? [])
const label = computed(() => (cell.value ? slotLabel(cell.value.index, cell.value.name) : '未分类'))
const percent = computed(() => (cell.value ? Math.round(cell.value.score * 100) : null))
const record = computed(() =>
  cell.value && cell.value.index > 0 ? (model.byIndex.get(cell.value.index) ?? null) : null,
)
const kind = computed(() => typeName(record.value, model.equipMeta?.types ?? {}))
const sections = computed(() =>
  detailSections(record.value, model.equipMeta?.tiers ?? {}, model.equipMeta?.statOrder ?? []),
)

/** 属性行是「字段 值」，拆开才好在同一行里区分字段名与数值。 */
function partsOf(lines: string[]): Array<{ label: string; text: string }> {
  return lines.map((line) => {
    const at = line.indexOf(' ')
    return at < 0 ? { label: line, text: '' } : { label: line.slice(0, at), text: line.slice(at + 1) }
  })
}
</script>

<template>
  <div
    class="flex max-h-[86vh] w-[min(94vw,420px)] flex-col overflow-hidden rounded-xl border border-line bg-panel shadow-lg"
    :class="selected ? 'ring-2 ring-accent/40' : ''"
  >
    <div class="flex min-w-0 items-start gap-3 border-b border-line p-3">
      <button
        type="button"
        class="relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-line bg-panel-2"
        aria-label="在原图上定位这一格"
        @click="emit('select')"
      >
        <CropThumb v-if="bitmap" :bitmap="bitmap" :box="slot.box" :height="78" />
        <Image v-else class="size-5 text-fg-3" />
        <span class="absolute inset-x-0 bottom-0 bg-black/55 py-0.5 text-center text-[11px] leading-[15px] text-white">
          截图
        </span>
      </button>
      <div class="relative shrink-0">
      <button
        ref="thumb"
        type="button"
        class="group relative flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-line bg-panel-2"
        aria-label="换成别的装备"
        :aria-expanded="open"
        @click="openDrop"
      >
        <EquipIcon v-if="cell" :index="cell.index" :name="label" :size="74" :radius="12" />
        <span v-else class="px-1 text-center text-[12px] leading-tight text-fg-3">未分类</span>
        <span
          v-if="percent !== null"
          class="absolute inset-x-0 bottom-0 bg-black/55 py-0.5 text-center text-[11px] leading-[15px] text-white"
        >
          <span class="group-hover:hidden group-focus-visible:hidden">相似度{{ percent }}%</span>
          <span class="hidden group-hover:inline group-focus-visible:inline">换装备</span>
        </span>
        <span class="absolute top-0.5 right-0.5 grid size-4 place-items-center rounded-full bg-accent text-white shadow-sm">
          <Pencil class="size-2.5" />
        </span>
      </button>
      <EquipDrop
        v-if="open"
        :side="side"
        :candidates="candidates"
        :current="cell?.index ?? null"
        @pick="emit('pick', $event)"
        @browse="emit('browse')"
        @close="emit('close')"
      />
      </div>
      <div class="min-w-0 flex-1">
        <p class="text-[16px] leading-6 font-medium text-fg">{{ label }}</p>
        <p v-if="kind" class="mt-0.5 text-[12px] leading-4 text-fg-3">{{ kind }}</p>
        <button
          type="button"
          class="mt-2 grid size-10 place-items-center rounded-lg text-fg-3 hover:bg-panel-3 hover:text-danger"
          aria-label="删掉这一格"
          @click="emit('remove')"
        >
          <Trash2 class="size-5" />
        </button>
      </div>
    </div>

    <div class="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
      <p v-if="record?.intro" class="text-[12.5px] leading-relaxed text-fg-3">{{ record.intro }}</p>

      <!-- 每段占一行：属性拆成小块横排；获取方式是一条条来源，仍按条列出才好扫。 -->
      <section v-for="section in sections" :key="section.title" class="flex items-start gap-2">
        <span class="w-[56px] shrink-0 pt-px text-[12px] text-fg-3">{{ section.title }}</span>
        <div v-if="section.title === '装备属性'" class="flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-1">
          <span
            v-for="(part, i) in partsOf(section.lines)"
            :key="i"
            class="shrink-0 rounded bg-panel-2 px-1.5 py-px ring-1 ring-line ring-inset"
          >
            <span class="text-[12px] text-fg-3">{{ part.label }}</span>
            <span class="ml-1 text-[13px] font-medium text-fg">{{ part.text }}</span>
          </span>
        </div>
        <ul v-else-if="section.title === '获取方式'" class="flex min-w-0 flex-1 flex-col gap-1">
          <li
            v-for="(line, i) in section.lines"
            :key="i"
            class="rounded-lg bg-panel-2 px-2.5 py-1.5 text-[13px] leading-5 text-fg-2"
          >
            {{ line }}
          </li>
        </ul>
        <span v-else class="min-w-0 text-[13px] leading-5 text-fg-2">{{ section.lines.join('；') }}</span>
      </section>

      <p v-if="record && !sections.length" class="text-[13px] text-fg-3">图鉴里没有这件装备的属性资料。</p>
    </div>

  </div>
</template>