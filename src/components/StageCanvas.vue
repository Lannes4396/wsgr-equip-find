<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { hitTest, resizeBox, type Corner } from '@/core/edit'
import type { Box, Frame, Slot } from '@/core/types'

const props = withDefaults(
  defineProps<{
    bitmap: ImageBitmap | null
    slots: Slot[]
    ships?: Array<{ key: string; rect: Box; n?: number }>
    /** 自定义装备不是船里的格，画框时要单独描边。 */
    looseIds?: ReadonlySet<string>
    selectedId?: string | null
    selectedShip?: string | null
    /** view 只点选；edit 可以拖动、改尺寸、空白拖出新框。 */
    mode?: 'view' | 'edit'
    drawable?: boolean
    pad?: number
    label?: string
    /** 列表那侧悬停的框，画布上同步加重描边。 */
    hot?: string | null
    /** 有选中框时把其余框压淡，让当前这一框跳出来。 */
    dimOthers?: boolean
    /** 不看分类结果，所有框同色；标注页只在修正检测，不该透出分类状态。 */
    plain?: boolean
  }>(),
  {
    ships: () => [],
    looseIds: () => new Set<string>(),
    selectedId: null,
    selectedShip: null,
    mode: 'view',
    drawable: false,
    pad: 56,
    label: '',
    hot: null,
    dimOthers: false,
    plain: false,
  },
)

const emit = defineEmits<{
  select: [string]
  selectShip: [string]
  blank: []
  draw: [Box]
  move: [string, Box]
  commit: [string]
  /** rect 是这一框在画布里的位置与尺寸（CSS 像素），给悬停浮层定位用。 */
  hover: [
    {
      id: string | null
      ship: string | null
      rect: { x: number; y: number; w: number; h: number } | null
      /** 这一格属于第一排就向上弹浮层，免得盖住同船的下一排。 */
      above: boolean
    },
  ]
}>()

const host = ref<HTMLDivElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
const view = ref({ w: 0, h: 0 })
const factor = ref(1)
const offset = ref({ x: 0, y: 0 })
const hoverId = ref<string | null>(null)
const hoverShip = ref<string | null>(null)

let drag: { id: string; corner: Corner; start: { x: number; y: number }; origin: Box; moved: boolean } | null = null
let pending: Box | null = null
let press: { x: number; y: number } | null = null

/** 按下的触点，用来判双指：两个点就是缩放加平移。 */
const pointers = new Map<number, { x: number; y: number }>()
let pinch: { dist: number; mid: { x: number; y: number }; factor: number; offset: { x: number; y: number } } | null = null
/** 触摸单指的这一次按下：挪开了就是平移画布，没挪开就是点一下选中。 */
let pan: { start: { x: number; y: number }; origin: { x: number; y: number }; moved: boolean } | null = null

const MIN_DRAW = 6
const MIN_SIDE = 4
const TAP_SLOP = 6
const MIN_ZOOM = 0.05
const MAX_ZOOM = 8

const cursor = computed(() => {
  if (hoverId.value) return props.mode === 'edit' ? 'move' : 'pointer'
  return props.drawable ? 'crosshair' : 'default'
})

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

/** 按分类结果上色：装备蓝、没有装备灰、无法装备紫、还没分类淡灰。 */
function colorOf(slot: Slot): string {
  const index = slot.cell?.index ?? null
  const name =
    index === null ? '--ink-faint' : index > 0 ? '--ink-blue' : index === -1 ? '--ink-slate' : '--ink-violet'
  const fallback: Record<string, string> = {
    '--ink-faint': '#94a3b8',
    '--ink-blue': '#2563eb',
    '--ink-slate': '#64748b',
    '--ink-violet': '#7c3aed',
  }
  const css = getComputedStyle(document.documentElement)
  return css.getPropertyValue(name).trim() || fallback[name]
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
  const ink = token('--stage-label', '#05121c')
  const accent = token('--accent', '#2563eb')
  const s = 1 / factor.value

  g.save()
  g.translate(offset.value.x, offset.value.y)
  g.scale(factor.value, factor.value)
  g.imageSmoothingEnabled = true
  g.imageSmoothingQuality = 'high'
  g.drawImage(img, 0, 0)
  g.lineWidth = s
  g.strokeStyle = stageLine
  g.strokeRect(0, 0, img.width, img.height)

  // 画框的单位是船：一艘船一个框（含格缝），常驻显示，选中或悬停时加粗。
  for (const ship of props.ships) {
    const r = ship.rect
    const on = ship.key === props.selectedShip || ship.key === hoverShip.value
    g.strokeStyle = accent
    g.lineWidth = (on ? 2.6 : 1.3) * s
    g.globalAlpha = on ? 1 : 0.62
    g.strokeRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0)
    g.globalAlpha = 1

    if (ship.n) {
      const fs = 11 * s
      const label = String(ship.n)
      g.font = `600 ${fs}px 'Cascadia Mono', Consolas, monospace`
      const tw = g.measureText(label).width
      const padX = 4 * s
      const hh = fs + 4 * s
      const bx = r.x0
      const by = Math.max(0, r.y0 - hh - 2 * s)
      g.fillStyle = accent
      g.globalAlpha = on ? 1 : 0.9
      g.beginPath()
      g.roundRect(bx, by, tw + padX * 2, hh, 2.5 * s)
      g.fill()
      g.globalAlpha = 1
      g.fillStyle = '#ffffff'
      g.textBaseline = 'middle'
      g.fillText(label, bx + padX, by + hh / 2 + 0.5 * s)
    }
  }

  for (const slot of props.slots) {
    const b = slot.box
    const active = slot.id === props.selectedId
    const hot = slot.id === (props.hot ?? hoverId.value)
    const color = props.plain ? accent : colorOf(slot)
    const outlined = props.mode === 'edit' || active || hot || props.looseIds.has(slot.id)
    const dim = props.dimOthers && props.selectedId != null && !active
    const pen = (active ? 2 : hot ? 1.6 : dim ? 0.8 : 1.1) * s
    const rim = Math.max(s, 1)
    if (outlined) {
      // 先铺深色衬底，亮截图上细边框不会被冲淡
      g.strokeStyle = ink
      g.lineWidth = pen + rim * 2
      g.globalAlpha = dim ? 0.2 : 0.55
      g.strokeRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0)
      g.strokeStyle = color
      g.lineWidth = pen
      g.globalAlpha = active ? 1 : dim ? 0.3 : hot ? 0.95 : 0.72
      g.strokeRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0)
      g.globalAlpha = 1
    }

    if (active && props.mode === 'edit') {
      const hs = Math.max(3.5 * s, 4)
      for (const [x, y] of [
        [b.x0, b.y0],
        [b.x1, b.y0],
        [b.x0, b.y1],
        [b.x1, b.y1],
      ]) {
        g.fillStyle = ink
        g.fillRect(x - hs - rim, y - hs - rim, hs * 2 + 2 * rim, hs * 2 + 2 * rim)
        g.fillStyle = '#ffffff'
        g.fillRect(x - hs, y - hs, hs * 2, hs * 2)
        g.strokeStyle = color
        g.lineWidth = Math.max(1.4 * s, 1)
        g.strokeRect(x - hs, y - hs, hs * 2, hs * 2)
      }
    }
  }

  if (pending) {
    g.strokeStyle = accent
    g.fillStyle = accent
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

function middle(a: { x: number; y: number }, b: { x: number; y: number }): { x: number; y: number } {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

function fit(): void {
  const img = props.bitmap
  const { w, h } = view.value
  if (!img || !w || !h) return
  const scale = clamp(Math.min((w - props.pad * 2) / img.width, (h - props.pad * 2) / img.height), 0.05, 2)
  factor.value = scale
  offset.value = { x: (w - img.width * scale) / 2, y: (h - img.height * scale) / 2 }
}

function localPoint(ev: { clientX: number; clientY: number }): { x: number; y: number } {
  const r = canvas.value!.getBoundingClientRect()
  return { x: ev.clientX - r.left, y: ev.clientY - r.top }
}

function toImage(p: { x: number; y: number }): { x: number; y: number } {
  return { x: (p.x - offset.value.x) / factor.value, y: (p.y - offset.value.y) / factor.value }
}

function toInside(p: { x: number; y: number }): { x: number; y: number } {
  const img = props.bitmap
  const q = toImage(p)
  if (!img) return q
  return { x: clamp(q.x, 0, img.width), y: clamp(q.y, 0, img.height) }
}

function onScreen(b: Box): { x: number; y: number; w: number; h: number } {
  return {
    x: offset.value.x + b.x0 * factor.value,
    y: offset.value.y + b.y0 * factor.value,
    w: (b.x1 - b.x0) * factor.value,
    h: (b.y1 - b.y0) * factor.value,
  }
}

function cornerAt(b: Box, x: number, y: number, pad: number): Corner {
  const near = (v: number, t: number) => Math.abs(v - t) <= pad
  if (near(x, b.x0) && near(y, b.y0)) return 'nw'
  if (near(x, b.x1) && near(y, b.y0)) return 'ne'
  if (near(x, b.x0) && near(y, b.y1)) return 'sw'
  if (near(x, b.x1) && near(y, b.y1)) return 'se'
  return 'move'
}

/** 点一下：命中格子就选中它，没命中就落到船、再落到空白。 */
function choose(p: { x: number; y: number }): Frame | null {
  const hit = hitTest(props.slots, p.x, p.y, 6 / factor.value)
  if (hit) {
    emit('select', hit.id)
    return hit
  }
  const ship = props.ships.find(
    (s) => p.x >= s.rect.x0 && p.x <= s.rect.x1 && p.y >= s.rect.y0 && p.y <= s.rect.y1,
  )
  if (ship) emit('selectShip', ship.key)
  else emit('blank')
  return null
}

function onPointerDown(ev: PointerEvent): void {
  if (!props.bitmap || ev.button !== 0) return
  const screen = localPoint(ev)
  pointers.set(ev.pointerId, screen)
  canvas.value?.setPointerCapture(ev.pointerId)
  ev.preventDefault()
  if (pointers.size === 2) {
    // 第二根手指落下就转成缩放、平移：正在拖的框按当前位置停住，不再跟着走。
    drag = null
    press = null
    pending = null
    pan = null
    const [a, b] = [...pointers.values()]
    pinch = {
      dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      mid: middle(a, b),
      factor: factor.value,
      offset: { ...offset.value },
    }
    render()
    return
  }
  if (pointers.size > 2) return
  const p = toImage(screen)
  if (ev.pointerType !== 'mouse') {
    // 触摸的单指只平移画布；抬手时没挪开才算点中了一格。
    pan = { start: screen, origin: { ...offset.value }, moved: false }
    return
  }
  const hit = choose(p)
  if (!hit) {
    press = p
    return
  }
  if (props.mode === 'edit') {
    drag = {
      id: hit.id,
      corner: cornerAt(hit.box, p.x, p.y, 8 / factor.value),
      start: p,
      origin: { ...hit.box },
      moved: false,
    }
  }
}

function onPointerMove(ev: PointerEvent): void {
  if (!props.bitmap) return
  const screen = localPoint(ev)
  if (pointers.has(ev.pointerId)) pointers.set(ev.pointerId, screen)
  if (pinch && pointers.size >= 2) {
    const [a, b] = [...pointers.values()]
    const k = Math.min(MAX_ZOOM / pinch.factor, Math.max(MIN_ZOOM / pinch.factor, Math.hypot(a.x - b.x, a.y - b.y) / pinch.dist))
    const mid = middle(a, b)
    // 起点中点下的那张图跟着中点走，同时按两指间距缩放
    offset.value = {
      x: mid.x - (pinch.mid.x - pinch.offset.x) * k,
      y: mid.y - (pinch.mid.y - pinch.offset.y) * k,
    }
    factor.value = pinch.factor * k
    render()
    return
  }
  if (pan && ev.pointerType !== 'mouse') {
    const dx = screen.x - pan.start.x
    const dy = screen.y - pan.start.y
    if (!pan.moved && Math.hypot(dx, dy) < TAP_SLOP) return
    pan.moved = true
    offset.value = { x: pan.origin.x + dx, y: pan.origin.y + dy }
    render()
    return
  }
  const p = toImage(screen)
  if (drag) {
    if (!drag.moved) {
      drag.moved = true
      emit('commit', drag.id)
    }
    const box = resizeBox(drag.origin, drag.corner, p.x - drag.start.x, p.y - drag.start.y, props.bitmap.width, props.bitmap.height)
    emit('move', drag.id, box)
    return
  }
  if (press && props.drawable) {
    if (!pending && Math.hypot(p.x - press.x, p.y - press.y) * factor.value < MIN_DRAW) return
    // 起点与终点都夹进图片，从留白里拖进来的框才会贴着图边生成
    const a = toInside({ x: offset.value.x + press.x * factor.value, y: offset.value.y + press.y * factor.value })
    const q = toInside(localPoint(ev))
    pending = {
      x0: Math.min(a.x, q.x),
      y0: Math.min(a.y, q.y),
      x1: Math.max(a.x, q.x),
      y1: Math.max(a.y, q.y),
      score: 1,
    }
    render()
    return
  }
  if (press) return
  // 浮层只服务鼠标：触摸抬手要开单件详情，不能让浮层跟着手指闪一下。
  if (ev.pointerType !== 'mouse') return
  const hit = hitTest(props.slots, p.x, p.y, 6 / factor.value)
  const id = hit?.id ?? null
  // 悬停在船里的格缝上也要让这艘船加重，所以船按位置找，不看有没有命中格
  const cluster = props.ships.find((s) => p.x >= s.rect.x0 && p.x <= s.rect.x1 && p.y >= s.rect.y0 && p.y <= s.rect.y1)
  const ship = cluster?.key ?? null
  // 船的装备最多两排：格心在船框中线之上就是第一排。自定义装备不挂在船上，一律往上弹。
  const above =
    hit && cluster ? (hit.box.y0 + hit.box.y1) / 2 < (cluster.rect.y0 + cluster.rect.y1) / 2 : true
  if (id !== hoverId.value || ship !== hoverShip.value) {
    hoverId.value = id
    hoverShip.value = ship
    emit('hover', { id, ship, rect: id && hit ? onScreen(hit.box) : null, above })
    render()
  }
}

function onPointerUp(ev?: PointerEvent): void {
  if (ev) {
    pointers.delete(ev.pointerId)
    canvas.value?.releasePointerCapture(ev.pointerId)
  }
  if (pointers.size < 2) pinch = null
  const tapped = pan && !pan.moved ? ev : null
  pan = null
  drag = null
  press = null
  // 触摸抬手且没挪开：这一下是点击，按命中结果选中。
  if (tapped) choose(toImage(localPoint(tapped)))
  if (pending) {
    const r = pending
    pending = null
    if (r.x1 - r.x0 >= MIN_SIDE && r.y1 - r.y0 >= MIN_SIDE) emit('draw', r)
  }
  render()
}

function onPointerLeave(): void {
  if (hoverId.value === null && hoverShip.value === null) return
  hoverId.value = null
  hoverShip.value = null
  emit('hover', { id: null, ship: null, rect: null, above: true })
  render()
}

let observer: ResizeObserver | null = null

onMounted(() => {
  observer = new ResizeObserver(() => {
    const el = host.value
    if (!el) return
    view.value = { w: el.clientWidth, h: el.clientHeight }
    fit()
    render()
  })
  if (host.value) observer.observe(host.value)
})

onBeforeUnmount(() => {
  observer?.disconnect()
  pointers.clear()
  pinch = null
})

watch(
  () => props.bitmap,
  () => {
    fit()
    render()
  },
)
watch(() => props.slots, render, { deep: true })
watch(() => props.ships, render, { deep: true })
watch(() => props.selectedId, render)
watch(() => props.selectedShip, render)
watch(() => props.hot, render)

defineExpose({ fit })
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
      @pointerleave="onPointerLeave"
      @contextmenu.prevent
    />
  </div>
</template>
