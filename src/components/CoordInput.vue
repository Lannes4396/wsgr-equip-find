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

function commit(): void {
  const n = Number(text.value)
  if (!Number.isFinite(n)) {
    text.value = String(Math.round(props.value))
    return
  }
  let v = Math.round(n)
  if (props.min !== undefined) v = Math.max(props.min, v)
  if (props.max !== undefined) v = Math.min(props.max, v)
  text.value = String(v)
  emit('commit', v)
}
</script>

<template>
  <input
    :value="text"
    type="number"
    :aria-label="label"
    :step="step ?? 1"
    class="h-8 w-full min-w-0 rounded-md border border-line bg-panel-2 px-2 font-mono text-[12px] text-fg outline-none transition-colors [appearance:textfield] hover:border-line-2 focus:border-accent focus:bg-panel focus:ring-2 focus:ring-accent/25 coarse:h-9 [&::-webkit-inner-spin-button]:appearance-none"
    @focus="focused = true"
    @blur="focused = false; commit()"
    @keydown.enter="($event.target as HTMLInputElement).blur()"
    @input="text = ($event.target as HTMLInputElement).value"
  />
</template>
