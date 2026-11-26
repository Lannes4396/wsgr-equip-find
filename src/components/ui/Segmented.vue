<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { cn } from '@/lib/utils'

export interface Segment {
  value: string
  label: string
}

const props = defineProps<{
  modelValue: string
  options: Segment[]
  class?: string
  size?: 'sm' | 'default'
}>()

const emit = defineEmits<{ 'update:modelValue': [string] }>()

const root = ref<HTMLElement | null>(null)

const cls = computed(() => cn('inline-flex items-center gap-0.5 rounded-lg border border-line bg-panel p-0.5', props.class))

function onKey(e: KeyboardEvent): void {
  const n = props.options.length
  const i = props.options.findIndex((o) => o.value === props.modelValue)
  if (i < 0) return
  let next = i
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (i + 1) % n
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (i - 1 + n) % n
  else if (e.key === 'Home') next = 0
  else if (e.key === 'End') next = n - 1
  else return
  e.preventDefault()
  emit('update:modelValue', props.options[next].value)
  void nextTick(() => {
    const buttons = root.value?.querySelectorAll('button')
    buttons?.[next]?.focus()
  })
}
</script>

<template>
  <div ref="root" :class="cls" role="tablist" @keydown="onKey">
    <button
      v-for="opt in options"
      :key="opt.value"
      role="tab"
      :aria-selected="opt.value === modelValue"
      :tabindex="opt.value === modelValue ? 0 : -1"
      :class="
        cn(
          'rounded-md px-2.5 font-medium transition-colors',
          size === 'sm' ? 'h-6 text-[12px]' : 'h-7 text-[13px]',
          opt.value === modelValue
            ? 'bg-panel-2 text-fg shadow-raise'
            : 'text-fg-3 hover:text-fg-2',
        )
      "
      @click="emit('update:modelValue', opt.value)"
    >
      {{ opt.label }}
    </button>
  </div>
</template>
