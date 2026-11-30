<script setup lang="ts">
import { ref, watch } from 'vue'

const props = defineProps<{ value: number; label: string; min?: number; max?: number; step?: number }>()
const emit = defineEmits<{ commit: [number] }>()

const text = ref(String(Math.round(props.value)))
const focused = ref(false)

watch(
  () => props.value,
  (v) => {
    if (!focused.value) text.value = String(Math.round(v))
  },
)

function clamp(n: number): number {
  let v = Math.round(n)
  if (props.min !== undefined) v = Math.max(props.min, v)
  if (props.max !== undefined) v = Math.min(props.max, v)
  return v
}

function write(v: number): void {
  text.value = String(v)
  emit('commit', v)
}

function commit(): void {
  const n = Number(text.value)
  if (!Number.isFinite(n)) {
    text.value = String(Math.round(props.value))
    return
  }
  write(clamp(n))
}

function current(): number {
  const n = Number(text.value)
  return Number.isFinite(n) ? n : props.value
}

/** 滚轮改一像素，按住 Shift 一次十像素：挪框、调大小时不用离开画布。 */
function onWheel(e: WheelEvent): void {
  e.preventDefault()
  const step = e.shiftKey ? 10 : (props.step ?? 1)
  write(clamp(current() + (e.deltaY < 0 ? step : -step)))
}
</script>

<template>
  <label class="flex min-w-0 items-center gap-1">
    <span class="shrink-0 text-[10.5px] leading-none text-fg-3">{{ label }}</span>
    <input
      :value="text"
      type="number"
      :aria-label="label"
      :step="step ?? 1"
      class="h-7 w-full min-w-0 rounded-md border border-line bg-panel-2 px-1 text-center font-mono text-[12px] tabular-nums text-fg outline-none transition-colors [appearance:textfield] hover:border-line-2 focus:border-accent focus:bg-panel focus:ring-2 focus:ring-accent/25 [&::-webkit-inner-spin-button]:appearance-none"
      @focus="focused = true"
      @blur="focused = false; commit()"
      @keydown.enter="($event.target as HTMLInputElement).blur()"
      @wheel="onWheel"
      @input="text = ($event.target as HTMLInputElement).value"
    />
  </label>
</template>
