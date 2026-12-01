<script setup lang="ts">
import { computed, ref } from 'vue'
import { Image, Pencil, Trash2 } from 'lucide-vue-next'
import type { Slot } from '@/core/types'
import { slotLabel } from '@/lib/labels'

import { useModelStore } from '@/stores/model'
import CropThumb from './CropThumb.vue'
import EquipDrop from './EquipDrop.vue'
import EquipFacts from './EquipFacts.vue'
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

const model = useModelStore()

const cell = computed(() => props.slot.cell)
const label = computed(() => (cell.value ? slotLabel(cell.value.index, cell.value.name) : '未分类'))
/** 分类结果的相似度；没有结果时不出这一条。 */
const percent = computed(() => (cell.value ? Math.round(cell.value.score * 100) : null))
const record = computed(() => (cell.value && cell.value.index > 0 ? model.byIndex.get(cell.value.index) ?? null : null))
const statOrder = computed(() => model.equipMeta?.statOrder ?? [])
const types = computed(() => model.equipMeta?.types ?? {})

const tiers = computed(() => model.equipMeta?.tiers ?? {})
</script>

<template>
  <div
    class="flex items-center gap-3 py-2.5 pr-2.5 transition-colors"
    :class="[shallow ? 'pl-7' : 'pl-11', selected ? 'bg-accent/8' : hovered ? 'bg-panel-2' : '']"
    @pointerenter="emit('hover', slot.id)"
    @pointerleave="emit('hover', null)"
  >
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
    <button
      ref="thumb"
      type="button"
      class="group relative flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-line bg-panel-2"
      aria-label="换成别的装备"
      :aria-expanded="open"
      @click="emit('toggle')"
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
    <div class="min-w-0 flex-1">
      <EquipFacts
        v-if="record"
        :record="record"
        :name="label"
        :order="statOrder"
        :types="types"
        :tiers="tiers"
      />
      <p v-else class="truncate text-[15px] leading-[22px] text-fg-3">{{ label }}</p>
    </div>
    <button
      type="button"
      class="grid size-10 shrink-0 place-items-center rounded-lg text-fg-3 hover:bg-panel-3 hover:text-danger"
      aria-label="删掉这一格"
      @click="emit('remove')"
    >
      <Trash2 class="size-5" />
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
