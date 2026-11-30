<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { BookOpen, Check } from 'lucide-vue-next'
import type { Candidate } from '@/core/types'
import EquipIcon from './EquipIcon.vue'

const props = defineProps<{
  /** 挂靠的分类图元素；位置按它算。 */
  anchor: HTMLElement | null
  candidates: Candidate[]
  current?: number | null
}>()

const emit = defineEmits<{
  close: []
  pick: [number]
  browse: []
}>()

const panel = ref<HTMLElement | null>(null)
const listEl = ref<HTMLElement | null>(null)
const active = ref(0)
const place = ref({ left: 0, top: 0 })

const items = computed(() => props.candidates.length + 1)
const WIDTH = 320

function measure(): void {
  const el = props.anchor
  const panelEl = panel.value
  if (!el) return
  const r = el.getBoundingClientRect()
  const height = panelEl?.offsetHeight ?? 44 * items.value + 8
  const left = Math.min(Math.max(8, r.left), window.innerWidth - WIDTH - 8)
  const below = r.bottom + 6
  const up = below + height > window.innerHeight - 8 && r.top - height - 6 >= 8
  place.value = { left, top: up ? r.top - height - 6 : below }
}

function move(step: number): void {
  active.value = (active.value + step + items.value) % items.value
}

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

function onOutside(ev: PointerEvent): void {
  const target = ev.target as Node | null
  if (!target) return
  if (panel.value?.contains(target)) return
  if (props.anchor?.contains(target)) return
  emit('close')
}

onMounted(async () => {
  active.value = Math.max(
    0,
    props.candidates.findIndex((c) => c.index === props.current),
  )
  window.addEventListener('pointerdown', onOutside, true)
  window.addEventListener('resize', measure)
  window.addEventListener('scroll', measure, true)
  await nextTick()
  measure()
  panel.value?.focus()
})

onBeforeUnmount(() => {
  window.removeEventListener('pointerdown', onOutside, true)
  window.removeEventListener('resize', measure)
  window.removeEventListener('scroll', measure, true)
})

watch(() => props.candidates, () => void nextTick(measure), { deep: true })

/** 键盘一路按下去时，当前项自己滚进视野，不靠鼠标。 */
watch(active, (i) => {
  listEl.value?.children[i]?.scrollIntoView({ block: 'nearest' })
})
</script>

<template>
  <Teleport to="body">
    <div
      ref="panel"
      class="fixed z-50 flex flex-col overflow-hidden rounded-xl border border-line bg-panel shadow-raise outline-none"
      :style="{ left: place.left + 'px', top: place.top + 'px', width: WIDTH + 'px' }"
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
  </Teleport>
</template>
