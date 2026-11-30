<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import type { Box } from '@/core/types'

const props = defineProps<{ bitmap: ImageBitmap | null; box: Box; height?: number; maxWidth?: number }>()
const el = ref<HTMLCanvasElement | null>(null)

/** 缩略图最宽按高度的 2.5 倍，再长就留边，免得把列表行撑破。 */
const MAX_RATIO = 2.5

/** 高分屏按 2 倍绘制，缩略图不发虚；再高就是白花显存。 */
const DPR = Math.min(typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1, 2)

const cssH = computed(() => props.height ?? 26)
const cssW = computed(() => {
  const w = Math.max(1, props.box.x1 - props.box.x0)
  const h = Math.max(1, props.box.y1 - props.box.y0)
  const ratio = Math.min(Math.max(w / h, 1 / MAX_RATIO), MAX_RATIO)
  const natural = Math.max(8, Math.round(ratio * cssH.value))
  return props.maxWidth ? Math.min(natural, props.maxWidth) : natural
})

function draw(): void {
  const c = el.value
  const img = props.bitmap
  if (!c || !img) return
  const w = Math.max(1, props.box.x1 - props.box.x0)
  const h = Math.max(1, props.box.y1 - props.box.y0)
  const boxW = cssW.value
  const boxH = cssH.value
  c.width = Math.round(boxW * DPR)
  c.height = Math.round(boxH * DPR)
  const g = c.getContext('2d')
  if (!g) return
  g.setTransform(DPR, 0, 0, DPR, 0, 0)
  const scale = Math.min(boxW / w, boxH / h)
  const dw = Math.max(1, Math.round(w * scale))
  const dh = Math.max(1, Math.round(h * scale))
  g.drawImage(
    img,
    props.box.x0,
    props.box.y0,
    w,
    h,
    Math.round((boxW - dw) / 2),
    Math.round((boxH - dh) / 2),
    dw,
    dh,
  )
}

watch(
  () => [props.bitmap, props.box.x0, props.box.y0, props.box.x1, props.box.y1, props.height],
  draw,
  { deep: true },
)
onMounted(draw)
</script>

<template>
  <canvas
    ref="el"
    class="block rounded-sm bg-panel-2 ring-1 ring-line ring-inset"
    :style="{ width: cssW + 'px', height: cssH + 'px' }"
  />
</template>
