<script setup lang="ts">
import { computed, ref } from 'vue'
import { cn } from '@/lib/utils'

const props = defineProps<{
  modelValue?: string | number | null
  class?: string
  type?: string
  placeholder?: string
  min?: number
  max?: number
  step?: number | string
  mono?: boolean
  disabled?: boolean
  label?: string
}>()

const emit = defineEmits<{ 'update:modelValue': [string | number] }>()
const el = ref<HTMLInputElement | null>(null)

const cls = computed(() =>
  cn(
    'h-8 w-full rounded-md border border-line bg-panel-2 px-2.5 text-[13px] text-fg outline-none transition-colors placeholder:text-fg-3 hover:border-line-2 focus:border-accent focus:bg-panel focus:ring-2 focus:ring-accent/25 disabled:opacity-50 coarse:h-9',
    props.mono && 'font-mono tabular-nums',
    props.class,
  ),
)

function onInput(ev: Event) {
  const raw = (ev.target as HTMLInputElement).value
  if (props.type === 'number') emit('update:modelValue', raw === '' ? '' : Number(raw))
  else emit('update:modelValue', raw)
}

defineExpose({ focus: () => el.value?.focus(), select: () => el.value?.select(), el })
</script>

<template>
  <input
    ref="el"
    :class="cls"
    :type="type ?? 'text'"
    :value="modelValue ?? ''"
    :placeholder="placeholder"
    :aria-label="label"
    :min="min"
    :max="max"
    :step="step"
    :disabled="disabled"
    @input="onInput"
  />
</template>
