<script setup lang="ts">
import { computed, ref } from 'vue'
import { Image, Pencil, Trash2 } from 'lucide-vue-next'
import type { Slot } from '@/core/types'
import { slotLabel } from '@/lib/labels'
import CropThumb from './CropThumb.vue'
import EquipDrop from './EquipDrop.vue'
import EquipIcon from './EquipIcon.vue'

const props = defineProps<{
  slot: Slot
  bitmap: ImageBitmap | null
  selected: boolean
  open: boolean
  hovered?: boolean
  /** 自定义装备挂在舰队这一层，缩进比船内格子浅一档。 */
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

const thumb = ref<HTMLButtonElement | null>(null)

const cell = computed(() => props.slot.cell)
const label = computed(() => (cell.value ? slotLabel(cell.value.index, cell.value.name) : '未分类'))
/** 分类结果的相似度；没有结果时不出这一条。 */
const percent = computed(() => (cell.value ? Math.round(cell.value.score * 100) : null))
</script>

<template>
  <div
    class="flex h-[72px] items-center gap-2.5 pr-2 transition-colors"
    :class="[shallow ? 'pl-7' : 'pl-11', selected ? 'bg-accent/8' : hovered ? 'bg-panel-2' : '']"
    @pointerenter="emit('hover', slot.id)"
    @pointerleave="emit('hover', null)"
  >
    <button
      type="button"
      class="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line bg-panel-2"
      aria-label="在原图上定位这一格"
      @click="emit('select')"
    >
      <CropThumb v-if="bitmap" :bitmap="bitmap" :box="slot.box" :height="54" />
      <Image v-else class="size-4 text-fg-3" />
      <span class="absolute inset-x-0 bottom-0 bg-black/55 py-px text-center text-[10px] leading-[13px] text-white">
        截图
      </span>
    </button>
    <button
      ref="thumb"
      type="button"
      class="group relative flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line bg-panel-2"
      aria-label="换成别的装备"
      :aria-expanded="open"
      @click="emit('toggle')"
    >
      <EquipIcon v-if="cell" :index="cell.index" :name="label" :size="52" :radius="8" />
      <span v-else class="px-1 text-center text-[11px] leading-tight text-fg-3">未分类</span>
      <span
        v-if="percent !== null"
        class="absolute inset-x-0 bottom-0 bg-black/55 py-px text-center text-[10px] leading-[13px] text-white"
      >
        <span class="group-hover:hidden group-focus-visible:hidden">相似度{{ percent }}%</span>
        <span class="hidden group-hover:inline group-focus-visible:inline">换装备</span>
      </span>
      <span class="absolute top-0.5 right-0.5 grid size-4 place-items-center rounded-full bg-accent text-white shadow-sm">
        <Pencil class="size-2.5" />
      </span>
    </button>
    <div class="min-w-0 flex-1">
      <p class="truncate text-[13px] leading-5" :class="cell ? 'text-fg' : 'text-fg-3'">{{ label }}</p>
    </div>
    <button
      type="button"
      class="grid size-8 shrink-0 place-items-center rounded-lg text-fg-3 hover:bg-panel-3 hover:text-danger"
      aria-label="删掉这一格"
      @click="emit('remove')"
    >
      <Trash2 class="size-4" />
    </button>

    <EquipDrop
      v-if="open"
      :anchor="thumb"
      :candidates="cell?.cands ?? []"
      :current="cell?.index ?? null"
      @pick="emit('pick', $event)"
      @browse="emit('browse')"
      @close="emit('close')"
    />
  </div>
</template>
