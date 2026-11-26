<script setup lang="ts">
import { cva, type VariantProps } from 'class-variance-authority'
import { computed } from 'vue'
import { cn } from '@/lib/utils'

const variants = cva(
  'inline-flex select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-md text-[13px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:ring-offset-bg active:opacity-90 disabled:pointer-events-none disabled:opacity-45 [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'bg-accent text-bg hover:bg-accent-2',
        secondary: 'border border-line bg-panel-2 text-fg hover:border-line-2 hover:bg-panel-3',
        outline: 'border border-line-2 text-fg-2 hover:bg-panel-2 hover:text-fg',
        ghost: 'text-fg-2 hover:bg-panel-2 hover:text-fg',
        danger: 'border border-danger/35 bg-danger/10 text-danger hover:bg-danger/15',
      },
      size: {
        sm: 'h-8 px-2.5 text-[13px]',
        default: 'h-9 px-3.5',
        icon: 'size-9',
        'icon-sm': 'size-8',
        'icon-xs': 'size-7 rounded-md',
      },
    },
    defaultVariants: { variant: 'secondary', size: 'default' },
  },
)

const props = defineProps<{
  variant?: VariantProps<typeof variants>['variant']
  size?: VariantProps<typeof variants>['size']
  class?: string
  type?: 'button' | 'submit'
  disabled?: boolean
}>()

const cls = computed(() => cn(variants({ variant: props.variant, size: props.size }), props.class))
</script>

<template>
  <button :type="type ?? 'button'" :disabled="disabled" :class="cls">
    <slot />
  </button>
</template>
