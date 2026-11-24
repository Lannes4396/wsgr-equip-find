<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import type { Box } from '@/core/types'

const props = defineProps<{ bitmap: ImageBitmap | null; box: Box; height?: number }>()
const el = ref<HTMLCanvasElement | null>(null)

function draw(): void {
  const c = el.value
  const img = props.bitmap
  if (!c || !img) return
  const w = Math.max(1, props.box.x1 - props.box.x0)
  const h = Math.max(1, props.box.y1 - props.box.y0)
  const target = props.height ?? 26
  c.height = target
  c.width = Math.max(8, Math.round((w / h) * target))
  const g = c.getContext('2d')
  g?.drawImage(img, props.box.x0, props.box.y0, w, h, 0, 0, c.width, c.height)
}

watch(
  () => [props.bitmap, props.box.x0, props.box.y0, props.box.x1, props.box.y1, props.height],
  draw,
  { deep: true },
)
onMounted(draw)
</script>

<template>
  <canvas ref="el" class="block rounded-[3px] bg-panel-2 ring-1 ring-line ring-inset" :style="{ height: (height ?? 26) + 'px' }" />
</template>
