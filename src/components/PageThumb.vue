<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'

const props = withDefaults(defineProps<{ file: File; height?: number; maxWidth?: number }>(), {
  height: 40,
  maxWidth: 0,
})
const el = ref<HTMLCanvasElement | null>(null)
let bitmap: ImageBitmap | null = null
let alive = true

/** 长条截图按高度 2.5 倍封顶，其余留边，避免把页栏撑宽。 */
const MAX_RATIO = 2.5

/** 高分屏按 2 倍绘制，页栏缩略图不发虚。 */
const DPR = Math.min(typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1, 2)

const cssW = ref(8)

function draw(): void {
  const c = el.value
  if (!c || !bitmap) return
  const h = props.height
  const ratio = Math.min(Math.max(bitmap.width / bitmap.height, 1 / MAX_RATIO), MAX_RATIO)
  const natural = Math.max(8, Math.round(ratio * h))
  cssW.value = props.maxWidth > 0 ? Math.min(natural, props.maxWidth) : natural
  c.width = Math.round(cssW.value * DPR)
  c.height = Math.round(h * DPR)
  const g = c.getContext('2d')
  if (!g) return
  g.setTransform(DPR, 0, 0, DPR, 0, 0)
  const scale = Math.min(cssW.value / bitmap.width, h / bitmap.height)
  const dw = Math.max(1, Math.round(bitmap.width * scale))
  const dh = Math.max(1, Math.round(bitmap.height * scale))
  g.drawImage(
    bitmap,
    Math.round((cssW.value - dw) / 2),
    Math.round((h - dh) / 2),
    dw,
    dh,
  )
}

onMounted(async () => {
  try {
    bitmap = await createImageBitmap(props.file)
  } catch {
    // 图存坏了就留一个空缩略图，列表照常可用。
    return
  }
  if (!alive) {
    bitmap.close()
    return
  }
  draw()
})

onBeforeUnmount(() => {
  alive = false
  bitmap?.close()
})
</script>

<template>
  <canvas
    ref="el"
    class="block rounded-sm bg-panel-2 ring-1 ring-line"
    :style="{ width: cssW + 'px', height: height + 'px' }"
  />
</template>
