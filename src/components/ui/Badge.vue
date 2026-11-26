<script setup lang="ts">
import { computed } from 'vue'
import { cn } from '@/lib/utils'

const props = defineProps<{
  variant?: 'neutral' | 'accent' | 'ok' | 'warn' | 'danger' | 'outline'
  class?: string
}>()

const cls = computed(() =>
  cn(
    'inline-flex h-5 items-center gap-1 rounded-full px-2 text-[11px] font-medium tabular-nums',
    {
      neutral: 'bg-white/6 text-fg-2',
      accent: 'bg-accent/12 text-accent-2',
      ok: 'bg-ok/12 text-ok',
      warn: 'bg-warn/12 text-warn',
      danger: 'bg-danger/12 text-danger',
      outline: 'border border-line-2 text-fg-3',
    }[props.variant ?? 'neutral'],
    props.class,
  ),
)
</script>

<template>
  <span :class="cls"><slot /></span>
</template>
