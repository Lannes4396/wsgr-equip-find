<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, type CSSProperties } from 'vue'
import { BookOpen, Check } from 'lucide-vue-next'
import type { Candidate } from '@/core/types'
import EquipIcon from './EquipIcon.vue'

const props = defineProps<{
  /** 往上还是往下弹，只在贴父元素排的时候用。 */
  side?: 'top' | 'bottom'
  /**
   * 触发按钮。给了就按它的视口位置 fixed 定位，并在滚动、缩放后重新量：
   * 标注页的格子不在同一个定位容器里，只能走这条路。
   */
  anchor?: HTMLElement | null
  candidates: Candidate[]
  current?: number | null
}>()

const emit = defineEmits<{
  close: []
  pick: [number]
  browse: []
}>()

const panel = ref<HTMLElement | null>(null)
const WIDTH = 320
const pos = ref<{ left: number; top: number; up: boolean } | null>(null)
const listEl = ref<HTMLElement | null>(null)
const active = ref(0)

const items = computed(() => props.candidates.length + 1)

function move(step: number): void {
  active.value = (active.value + step + items.value) % items.value
}

/** 面板是 fixed 的，量一次不跟着滚动就会飘走，所以滚动、缩放后都重量一次。 */
function measure(): void {
  const anchor = props.anchor
  if (!anchor) return
  const r = anchor.getBoundingClientRect()
  const up = window.innerHeight - r.bottom < 340
  pos.value = {
    left: Math.min(Math.max(8, r.left), Math.max(8, window.innerWidth - WIDTH - 8)),
    top: up ? r.top - 6 : r.bottom + 6,
    up,
  }
}

watch(() => props.anchor, measure)

const panelStyle = computed<CSSProperties | undefined>(() => {
  if (!props.anchor) return undefined
  const p = pos.value
  return {
    left: `${p?.left ?? 0}px`,
    top: `${p?.top ?? 0}px`,
    transform: p?.up ? 'translateY(-100%)' : undefined,
    visibility: p ? 'visible' : 'hidden',
  }
})

function choose(index = active.value): void {
  if (index >= props.candidates.length) emit('browse')
  else emit('pick', props.candidates[index].index)
}

function onKey(ev: KeyboardEvent): void {
  if (ev.key === 'ArrowDown') {
    ev.preventDefault()
    move(1)
  } else if (ev.key === 'ArrowUp') {
    ev.preventDefault()
    move(-1)
  } else if (ev.key === 'Enter') {
    ev.preventDefault()
    choose()
  } else if (ev.key === 'Escape') {
    ev.preventDefault()
    emit('close')
  } else if (ev.key === 'Tab') {
    emit('close')
  }
}

/** 点心外面就收起。触发按钮本身不算外面——点它还是开着的。 */
function onOutside(ev: PointerEvent): void {
  const target = ev.target as Node | null
  if (!target) return
  if (panel.value?.contains(target)) return
  const anchor = props.anchor
  // 贴父元素排的时候，父元素里那圈（按钮、角标）都算里面；fixed 排的时候只看触发按钮。
  if (anchor ? anchor.contains(target) : panel.value?.parentElement?.contains(target)) return
  emit('close')
}

onMounted(async () => {
  active.value = Math.max(
    0,
    props.candidates.findIndex((c) => c.index === props.current),
  )
  window.addEventListener('pointerdown', onOutside, true)
  window.addEventListener('scroll', measure, true)
  window.addEventListener('resize', measure)
  measure()
  await nextTick()
  panel.value?.focus()
})

onBeforeUnmount(() => {
  window.removeEventListener('pointerdown', onOutside, true)
  window.removeEventListener('scroll', measure, true)
  window.removeEventListener('resize', measure)
})

/** 键盘一路按下去时，当前项自己滚进视野，不靠鼠标。 */
watch(active, (i) => {
  listEl.value?.children[i]?.scrollIntoView({ block: 'nearest' })
})
</script>

<template>
  <div
    ref="panel"
    class="z-40 flex w-[320px] flex-col overflow-hidden rounded-xl border border-line bg-panel shadow-raise outline-none"
    :class="anchor ? 'fixed' : ['absolute left-0', side === 'top' ? 'bottom-full mb-1.5' : 'top-full mt-1.5']"
    :style="panelStyle"
    role="listbox"
    tabindex="-1"
    aria-label="换成这件装备"
    @keydown="onKey"
  >
    <div ref="listEl" class="max-h-[min(60vh,432px)] overflow-y-auto overscroll-contain">
      <button
        v-for="(c, i) in candidates"
        :key="c.index"
        type="button"
        role="option"
        :aria-selected="c.index === current"
        class="flex h-11 w-full items-center gap-2.5 px-2.5 text-left transition-colors"
        :class="i === active ? 'bg-panel-2' : 'hover:bg-panel-2'"
        @pointerenter="active = i"
        @click="choose(i)"
      >
        <EquipIcon :index="c.index" :name="c.name" :size="28" :radius="6" />
        <span class="min-w-0 flex-1 truncate text-[13px]">{{ c.name }}</span>
        <Check v-if="c.index === current" class="size-3.5 shrink-0 text-accent" />
        <span class="shrink-0 font-mono text-[12px] tabular-nums text-fg-3">{{ (c.score * 100).toFixed(0) }}</span>
      </button>
    </div>
    <button
      type="button"
      role="option"
      :aria-selected="false"
      class="flex h-11 w-full shrink-0 items-center gap-2.5 border-t border-line px-2.5 text-left text-[13px] text-fg-2 transition-colors"
      :class="active === candidates.length ? 'bg-panel-2' : 'hover:bg-panel-2'"
      @pointerenter="active = candidates.length"
      @click="choose(candidates.length)"
    >
      <BookOpen class="size-4 shrink-0" />
      <span class="flex-1">在图鉴里选</span>
    </button>
  </div>
</template>