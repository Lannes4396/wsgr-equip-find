<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'

import type { Slot } from '@/core/types'

import SlotRow from './SlotRow.vue'

defineProps<{
  slot: Slot
  bitmap: ImageBitmap | null
  selected: boolean
  open: boolean
  place: Record<string, string>
}>()

const emit = defineEmits<{
  select: []
  remove: []
  toggle: []
  pick: [number]
  browse: []
  close: []
  enter: []
  leave: []
  measure: [number]
}>()

const el = ref<HTMLElement | null>(null)

let observer: ResizeObserver | null = null

/** 高度报给页面，浮层才能把竖直中心对到框上；内容换了一格也要重量。 */
function measure(): void {
  const height = el.value?.offsetHeight ?? 0
  if (height) emit('measure', height)
}

onMounted(() => {
  measure()
  if (!el.value) return
  observer = new ResizeObserver(measure)
  observer.observe(el.value)
})

onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <div
    ref="el"
    class="absolute z-30"
    :style="place"
    @pointerenter="emit('enter')"
    @pointerleave="emit('leave')"
  >
    <!-- 不能 overflow-hidden：换装备面板要能弹出浮层之外 -->
    <div class="rounded-xl border border-line bg-panel shadow-lg">
      <SlotRow
        :slot="slot"
        :bitmap="bitmap"
        :selected="selected"
        :open="open"
        @select="emit('select')"
        @remove="emit('remove')"
        @toggle="emit('toggle')"
        @pick="emit('pick', $event)"
        @browse="emit('browse')"
        @close="emit('close')"
      />
    </div>
  </div>
</template>