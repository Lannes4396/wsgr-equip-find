<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { PageModel, Slot } from '@/core/types'
import { usePageBitmap } from '@/composables/pageBitmap'
import { slotLabel } from '@/lib/labels'
import CropThumb from './CropThumb.vue'
import EquipIcon from './EquipIcon.vue'

const props = defineProps<{ page: PageModel; cells: Slot[] }>()

const emit = defineEmits<{
  open: [MouseEvent, Slot]
  key: [KeyboardEvent]
}>()

const root = ref<HTMLElement | null>(null)
/** 这一节滚进视口才解码整页图：一整套截图同时打开时，不会把每页原图都留在显存里。 */
const awake = ref(false)
const bitmap = usePageBitmap(computed(() => (awake.value ? props.page.file : null)))

let observer: IntersectionObserver | undefined

onMounted(() => {
  if (!root.value) return
  observer = new IntersectionObserver((entries) => (awake.value = entries.some((e) => e.isIntersecting)), {
    rootMargin: '400px',
  })
  observer.observe(root.value)
})

onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <div ref="root" class="mt-3 grid grid-cols-[repeat(auto-fill,96px)] gap-3">
    <button
      v-for="cell in cells"
      :key="cell.id"
      type="button"
      data-cell
      class="relative grid size-24 place-items-center overflow-hidden rounded-lg border border-line bg-panel-2 outline-none focus-visible:ring-2 focus-visible:ring-accent"
      :aria-label="`${page.file.name} 中的一格，当前 ${cell.cell ? slotLabel(cell.cell.index, cell.cell.name) : '未分类'}`"
      @click="emit('open', $event, cell)"
      @keydown="emit('key', $event)"
    >
      <CropThumb v-if="bitmap" :bitmap="bitmap" :box="cell.box" :height="96" />
      <span v-else class="text-[11px] text-fg-3">读图中</span>
      <span class="absolute inset-x-0 bottom-0 flex items-center gap-1 bg-panel/90 px-1 py-0.5">
        <EquipIcon
          v-if="cell.cell"
          :index="cell.cell.index"
          :name="slotLabel(cell.cell.index, cell.cell.name)"
          :size="16"
          :radius="3"
        />
        <span class="min-w-0 truncate text-[10.5px]">
          {{ cell.cell ? slotLabel(cell.cell.index, cell.cell.name) : '未分类' }}
        </span>
        <span v-if="cell.cell" class="ml-auto shrink-0 font-mono text-[10px] tabular-nums text-fg-3">
          {{ (cell.cell.score * 100).toFixed(0) }}
        </span>
      </span>
    </button>
  </div>
</template>
