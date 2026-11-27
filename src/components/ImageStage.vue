<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { hitTest, resizeBox, type Corner } from '@/core/edit'
import type { Box, EditBox } from '@/core/types'

const props = withDefaults(
  defineProps<{
    bitmap: ImageBitmap | null
    boxes: Array<EditBox & { n?: number }>
    selected?: number | null
    mode?: 'view' | 'draw'
    editable?: boolean
    colors?: string[]
    label?: string
    /** 按先验推算出来的位置，只画虚线，不是框。 */
    hints?: Array<{ rect: Box; label?: string }>
  }>(),
  { selected: null, mode: 'view', editable: true, colors: () => ['#7cc4ff', '#93a0b4', '#c1a0ff'], label: '', hints: () => [] },
)

const emit = defineEmits<{
  'update:selected': [number | null]
  commit: []
  move: [number, Box]
  draw: [Box]
  cursor: [{ x: number; y: number } | null]
  zoom: [number]
  context: [{ x: number; y: number }]
}>()

const host = ref<HTMLDivElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
const zoom = ref(1)
const tx = ref(0)
const ty = ref(0)
const view = ref({ w: 0, h: 0 })
const hover = ref<number | null>(null)
const space = ref(false)
const panning = ref(false)

let drag: { id: number; corner: Corner; start: { x: number; y: number }; origin: Box; moved: boolean } | null = null
let pending: Box | null = null
let pan: { x: number; y: number; tx: number; ty: number } | null = null
let fitted = false
const pointers = new Map<number, { x: number; y: number }>()
let pinch: { dist: number; mid: { x: number; y: number }; zoom: number; tx: number; ty: number } | null = null

const minSide = 6

const cursor = computed(() => {
  if (panning.value) return 'grabbing'
  if (space.value) return 'grab'
  if (props.mode !== 'view') return 'crosshair'
  return hover.value !== null ? 'pointer' : 'default'
})

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

function colorOf(cls: number): string {
  return props.colors[cls] ?? props.colors[0]
}

function render(): void {
  const el = canvas.value
  if (!el) return
  const dpr = window.devicePixelRatio || 1
  const { w, h } = view.value
  el.width = Math.max(1, Math.round(w * dpr))
  el.height = Math.max(1, Math.round(h * dpr))
  const g = el.getContext('2d')
  if (!g) return
  g.setTransform(dpr, 0, 0, dpr, 0, 0)
  g.clearRect(0, 0, w, h)
  const img = props.bitmap
  if (!img) return
  const css = getComputedStyle(document.documentElement)
  const token = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback
  const stageLine = token('--stage-line', 'rgba(0,0,0,0.12)')
  const warn = token('--warn', '#a3480a')
  const ok = token('--ok', '#0f9d6a')
  const labelInk = token('--stage-label', '#05121c')

  const s = 1 / zoom.value
  g.save()
  g.translate(tx.value, ty.value)
  g.scale(zoom.value, zoom.value)
  g.imageSmoothingEnabled = true
  g.imageSmoothingQuality = 'high'
  g.drawImage(img, 0, 0)
  g.lineWidth = s
  g.strokeStyle = stageLine
  g.strokeRect(0, 0, img.width, img.height)

  props.boxes.forEach((item, i) => {
    const b = item.box
    const active = item.id === props.selected
    const hot = item.id === hover.value
    const color = colorOf(b.cls)
    const pen = (active ? 2 : hot ? 1.6 : 1.1) * s
    const rim = Math.max(s, 1)
    // 先铺一层深色衬底，亮截图上细边框不会被冲淡
    g.strokeStyle = labelInk
    g.lineWidth = pen + rim * 2
    g.globalAlpha = 0.6
    g.strokeRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0)
    g.strokeStyle = color
    g.lineWidth = pen
    g.globalAlpha = active ? 1 : hot ? 0.95 : 0.72
    g.strokeRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0)
    g.globalAlpha = 1

    // 编号跟列表一致：没进列表的框（低于显示阈值）不标号
    const n = item.n ?? i + 1
    if (n > 0) {
      const fs = 10.5 * s
      const label = String(n)
      g.font = `600 ${fs}px 'Cascadia Mono', Consolas, monospace`
      const tw = g.measureText(label).width
      const padX = 3.5 * s
      const hh = fs + 3 * s
      const bx = b.x0
      const by = Math.max(0, b.y0 - hh - 2 * s)
      g.fillStyle = color
      g.globalAlpha = active || hot ? 1 : 0.85
      g.beginPath()
      g.roundRect(bx, by, tw + padX * 2, hh, 2.5 * s)
      g.fill()
      g.globalAlpha = 1
      g.fillStyle = labelInk
      g.textBaseline = 'middle'
      g.fillText(label, bx + padX, by + hh / 2 + 0.5 * s)
    }

    if (active && props.editable) {
      const hs = Math.max(3.5 * s, 4)
      const rim = Math.max(s, 1)
      for (const [x, y] of [
        [b.x0, b.y0],
        [b.x1, b.y0],
        [b.x0, b.y1],
        [b.x1, b.y1],
      ]) {
        g.fillStyle = labelInk
        g.fillRect(x - hs - rim, y - hs - rim, hs * 2 + 2 * rim, hs * 2 + 2 * rim)
        g.fillStyle = '#ffffff'
        g.fillRect(x - hs, y - hs, hs * 2, hs * 2)
        g.strokeStyle = color
        g.lineWidth = Math.max(1.4 * s, 1)
        g.strokeRect(x - hs, y - hs, hs * 2, hs * 2)
      }
    }
  })

  if (props.hints.length) {
    g.strokeStyle = warn
    g.setLineDash([5 * s, 4 * s])
    g.lineWidth = 1.3 * s
    g.globalAlpha = 0.9
    for (const hint of props.hints) {
      const r = hint.rect
      g.strokeRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0)
      if (hint.label) {
        const fs = 10 * s
        g.font = `600 ${fs}px 'Cascadia Mono', Consolas, monospace`
        g.fillStyle = warn
        g.textBaseline = 'middle'
        g.fillText(hint.label, r.x0 + 3 * s, r.y0 + fs)
      }
    }
    g.setLineDash([])
    g.globalAlpha = 1
  }

  if (pending) {
    const tint = ok
    g.strokeStyle = tint
    g.fillStyle = tint
    g.globalAlpha = 0.1
    g.lineWidth = 1.4 * s
    g.setLineDash([6 * s, 4 * s])
    g.fillRect(pending.x0, pending.y0, pending.x1 - pending.x0, pending.y1 - pending.y0)
    g.globalAlpha = 1
    g.strokeRect(pending.x0, pending.y0, pending.x1 - pending.x0, pending.y1 - pending.y0)
    g.setLineDash([])
  }

  g.restore()
}

function fit(): void {
  const img = props.bitmap
  const { w, h } = view.value
  if (!img || !w || !h) return
  const z = Math.min((w - 56) / img.width, (h - 56) / img.height)
  zoom.value = clamp(z, 0.05, 2)
  tx.value = (w - img.width * zoom.value) / 2
  ty.value = (h - img.height * zoom.value) / 2
}

function zoomAt(factor: number, sx: number, sy: number): void {
  const z = clamp(zoom.value * factor, 0.05, 8)
  const k = z / zoom.value
  tx.value = sx - (sx - tx.value) * k
  ty.value = sy - (sy - ty.value) * k
  zoom.value = z
  clampPan()
}

function zoomBy(factor: number): void {
  const { w, h } = view.value
  zoomAt(factor, w / 2, h / 2)
}

function localPoint(ev: { clientX: number; clientY: number }): { x: number; y: number } {
  const r = canvas.value!.getBoundingClientRect()
  return { x: ev.clientX - r.left, y: ev.clientY - r.top }
}

function toImage(p: { x: number; y: number }): { x: number; y: number } {
  return { x: (p.x - tx.value) / zoom.value, y: (p.y - ty.value) / zoom.value }
}

/** 画框、补检的起点与终点都必须在图像内，否则会得到页面外的坐标。 */
function toInside(p: { x: number; y: number }): { x: number; y: number } {
  const img = props.bitmap
  const q = toImage(p)
  if (!img) return q
  return { x: clamp(q.x, 0, img.width), y: clamp(q.y, 0, img.height) }
}

function cornerAt(b: Box, x: number, y: number, pad: number): Corner {
  const near = (v: number, t: number) => Math.abs(v - t) <= pad
  if (near(x, b.x0) && near(y, b.y0)) return 'nw'
  if (near(x, b.x1) && near(y, b.y0)) return 'ne'
  if (near(x, b.x0) && near(y, b.y1)) return 'sw'
  if (near(x, b.x1) && near(y, b.y1)) return 'se'
  return 'move'
}

function clampPan(): void {
  const img = props.bitmap
  if (!img) return
  const { w, h } = view.value
  const slack = 48
  const iw = img.width * zoom.value
  const ih = img.height * zoom.value
  const xLo = Math.min(w - iw - slack, slack)
  const xHi = Math.max(w - iw - slack, slack)
  const yLo = Math.min(h - ih - slack, slack)
  const yHi = Math.max(h - ih - slack, slack)
  tx.value = clamp(tx.value, xLo, xHi)
  ty.value = clamp(ty.value, yLo, yHi)
}

function onPointerDown(ev: PointerEvent): void {
  if (!props.bitmap) return
  const p = localPoint(ev)
  pointers.set(ev.pointerId, p)
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()]
    pinch = {
      dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
      mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      zoom: zoom.value,
      tx: tx.value,
      ty: ty.value,
    }
    pan = null
    drag = null
    pending = null
    render()
    return
  }
  if (ev.button === 1 || space.value) {
    panning.value = true
    pan = { x: p.x, y: p.y, tx: tx.value, ty: ty.value }
    canvas.value?.setPointerCapture(ev.pointerId)
    ev.preventDefault()
    return
  }
  if (ev.button !== 0) return
  const p0 = toImage(p)
  canvas.value?.setPointerCapture(ev.pointerId)
  ev.preventDefault()

  if (props.mode === 'draw') {
    emit('update:selected', null)
    const s = toInside(p)
    pending = { x0: s.x, y0: s.y, x1: s.x, y1: s.y, score: 0, cls: 0 }
    render()
    return
  }

  const hit = hitTest(props.boxes, p0.x, p0.y, 8 / zoom.value)
  if (hit) {
    emit('update:selected', hit.id)
    if (!props.editable || hit.id !== props.selected) {
      render()
      return
    }
    drag = {
      id: hit.id,
      corner: ev.shiftKey ? 'move' : cornerAt(hit.box, p0.x, p0.y, 10 / zoom.value),
      start: p0,
      origin: { ...hit.box },
      moved: false,
    }
    return
  }

  emit('update:selected', null)
  panning.value = true
  pan = { x: p.x, y: p.y, tx: tx.value, ty: ty.value }
  render()
}

function onPointerMove(ev: PointerEvent): void {
  const p = localPoint(ev)
  if (pointers.has(ev.pointerId)) pointers.set(ev.pointerId, p)
  if (pinch && pointers.size >= 2) {
    const [a, b] = [...pointers.values()]
    const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1
    const z = clamp(pinch.zoom * (dist / pinch.dist), 0.05, 8)
    const k = z / pinch.zoom
    tx.value = pinch.mid.x - (pinch.mid.x - pinch.tx) * k
    ty.value = pinch.mid.y - (pinch.mid.y - pinch.ty) * k
    zoom.value = z
    clampPan()
    return
  }
  if (pan) {
    tx.value = pan.tx + (p.x - pan.x)
    ty.value = pan.ty + (p.y - pan.y)
    clampPan()
    return
  }
  const p0 = toImage(p)
  emit('cursor', { x: Math.round(p0.x), y: Math.round(p0.y) })
  if (pending) {
    const q = toInside(p)
    pending = {
      ...pending,
      x0: Math.min(pending.x0, q.x),
      y0: Math.min(pending.y0, q.y),
      x1: Math.max(pending.x0, q.x),
      y1: Math.max(pending.y0, q.y),
    }
    render()
    return
  }
  if (drag) {
    const img = props.bitmap
    if (!img) return
    if (!drag.moved) {
      drag.moved = true
      emit('commit')
    }
    emit('move', drag.id, resizeBox(drag.origin, drag.corner, p0.x - drag.start.x, p0.y - drag.start.y, img.width, img.height))
    return
  }
  if (props.mode === 'view' && !space.value) {
    const hit = hitTest(props.boxes, p0.x, p0.y, 6 / zoom.value)
    hover.value = hit ? hit.id : null
  }
}

function onPointerUp(ev?: PointerEvent): void {
  if (ev) pointers.delete(ev.pointerId)
  if (pointers.size < 2) pinch = null
  panning.value = false
  pan = null
  if (pending) {
    const r = pending
    pending = null
    if (r.x1 - r.x0 >= minSide && r.y1 - r.y0 >= minSide) emit('draw', r)
    render()
  }
  drag = null
}

function onWheel(ev: WheelEvent): void {
  if (!props.bitmap) return
  ev.preventDefault()
  const p = localPoint(ev)
  zoomAt(ev.deltaY < 0 ? 1.12 : 1 / 1.12, p.x, p.y)
}

function onContextMenu(ev: MouseEvent): void {
  if (props.mode !== 'view') return
  emit('context', toImage(localPoint(ev)))
}

function onKeyDown(ev: KeyboardEvent): void {
  if (ev.code === 'Space' && !ev.repeat) {
    const el = ev.target as HTMLElement | null
    if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return
    space.value = true
  }
}

function onKeyUp(ev: KeyboardEvent): void {
  if (ev.code === 'Space') space.value = false
}

let observer: ResizeObserver | null = null

onMounted(() => {
  observer = new ResizeObserver(() => {
    const el = host.value
    if (!el) return
    view.value = { w: el.clientWidth, h: el.clientHeight }
    if (!fitted && props.bitmap) {
      fitted = true
      fit()
    }
    render()
  })
  if (host.value) observer.observe(host.value)
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
})

onBeforeUnmount(() => {
  observer?.disconnect()
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('keyup', onKeyUp)
})

watch(
  () => props.bitmap,
  () => {
    fitted = false
    if (view.value.w) {
      fitted = true
      fit()
    }
    render()
  },
)
watch(() => props.boxes, render, { deep: true })
watch(() => props.selected, render)
watch(hover, render)
watch([zoom, tx, ty], render)
watch(zoom, (z) => emit('zoom', z))

defineExpose({ zoom, fit, zoomBy, zoomIn: () => zoomBy(1.25), zoomOut: () => zoomBy(0.8) })
</script>

<template>
  <div ref="host" class="stage-grid relative size-full overflow-hidden" :style="{ cursor }">
    <canvas
      ref="canvas"
      class="absolute inset-0 size-full touch-none"
      role="img"
      :aria-label="label || undefined"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
      @pointerleave="emit('cursor', null)"
      @dblclick="fit"
      @wheel="onWheel"
      @contextmenu.prevent="onContextMenu"
    />
  </div>
</template>
