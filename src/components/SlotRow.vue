<script setup lang="ts">
import { computed, ref } from 'vue'
import { Image, Trash2 } from 'lucide-vue-next'
import type { Slot } from '@/core/types'
import { slotLabel } from '@/lib/labels'
import { useModelStore } from '@/stores/model'
import CropThumb from './CropThumb.vue'
import EquipDrop from './EquipDrop.vue'
import EquipIcon from './EquipIcon.vue'

const props = defineProps<{
  slot: Slot
  bitmap: ImageBitmap | null
  /** 船内序号；手画框为 null。 */
  n: number | null
  selected: boolean
  open: boolean
  hovered?: boolean
  /** 手画框挂在舰队这一层，缩进比船内格子浅一档。 */
  shallow?: boolean
}>()

const emit = defineEmits<{
  select: []
  remove: []
  toggle: []
  pick: [number]
  browse: []
  close: []
  hover: [string | null]
}>()

const model = useModelStore()
const thumb = ref<HTMLButtonElement | null>(null)

const cell = computed(() => props.slot.cell)
const record = computed(() => (cell.value && cell.value.index >= 0 ? model.byIndex.get(cell.value.index) : undefined))
const label = computed(() => (cell.value ? slotLabel(cell.value.index, cell.value.name) : '未分类'))
const kind = computed(() => (cell.value ? (record.value?.type ?? '') : ''))
</script>

<template>
  <div
    class="flex h-[72px] items-center gap-2.5 pr-2 transition-colors"
    :class="[shallow ? 'pl-7' : 'pl-11', selected ? 'bg-accent/8' : hovered ? 'bg-panel-2' : '']"
    @pointerenter="emit('hover', slot.id)"
    @pointerleave="emit('hover', null)"
  >
    <span class="w-8 shrink-0 text-center font-mono text-[12px] tabular-nums text-fg-3">
      {{ n ?? '手画' }}
    </span>
    <button
      type="button"
      class="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line bg-panel-2"
      :aria-label="`第 ${n ?? '手画'} 格：在原图上定位`"
      @click="emit('select')"
    >
      <CropThumb v-if="bitmap" :bitmap="bitmap" :box="slot.box" :height="54" />
      <Image v-else class="size-4 text-fg-3" />
    </button>
    <button
      ref="thumb"
      type="button"
      class="relative flex size-14 shrink-0 items-center justify-center rounded-lg border border-line bg-panel-2"
      :aria-label="`第 ${n ?? '手画'} 格：换成别的装备`"
      :aria-expanded="open"
      @click="emit('toggle')"
    >
      <EquipIcon v-if="cell" :index="cell.index" :name="label" :size="52" :radius="8" />
      <span v-else class="px-1 text-center text-[11px] leading-tight text-fg-3">未分类</span>
    </button>
    <div class="min-w-0 flex-1">
      <p class="truncate text-[13px] leading-5" :class="cell ? 'text-fg' : 'text-fg-3'">{{ label }}</p>
      <p v-if="kind" class="truncate text-[12px] leading-4 text-fg-3">{{ kind }}</p>
    </div>
    <button
      type="button"
      class="grid size-8 shrink-0 place-items-center rounded-lg text-fg-3 hover:bg-panel-3 hover:text-danger"
      :aria-label="`删掉第 ${n ?? '手画'} 格`"
      @click="emit('remove')"
    >
      <Trash2 class="size-4" />
    </button>

    <EquipDrop
      v-if="open"
      :anchor="thumb"
      :candidates="cell?.top5 ?? []"
      :current="cell?.index ?? null"
      @pick="emit('pick', $event)"
      @browse="emit('browse')"
      @close="emit('close')"
    />
  </div>
</template>
