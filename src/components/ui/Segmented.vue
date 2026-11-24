<script setup lang="ts">
import { computed } from 'vue'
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

const cls = computed(() => cn('inline-flex items-center gap-0.5 rounded-lg border border-line bg-panel p-0.5', props.class))
</script>

<template>
  <div :class="cls" role="tablist">
    <button
      v-for="opt in options"
      :key="opt.value"
      role="tab"
      :aria-selected="opt.value === modelValue"
      :class="
        cn(
          'rounded-[7px] px-2.5 font-medium transition-colors',
          size === 'sm' ? 'h-6 text-[12px]' : 'h-7 text-[12.5px]',
          opt.value === modelValue
            ? 'bg-panel-2 text-fg shadow-[inset_0_1px_0_rgb(255_255_255/0.05),0_1px_2px_rgb(0_0_0/0.4)]'
            : 'text-fg-3 hover:text-fg-2',
        )
      "
      @click="emit('update:modelValue', opt.value)"
    >
      {{ opt.label }}
    </button>
  </div>
</template>
