<script setup lang="ts">
import { CheckCircle2, Info, XCircle } from 'lucide-vue-next'
import { useToast } from '@/lib/toast'

const { items, dismiss } = useToast()
</script>

<template>
  <div class="pointer-events-none fixed bottom-24 right-5 z-100 flex flex-col items-end gap-2" role="status" aria-live="polite">
    <TransitionGroup name="toast">
      <div
        v-for="t in items"
        :key="t.id"
        class="pointer-events-auto flex max-w-90 cursor-pointer items-center gap-2 rounded-lg border bg-panel/95 px-3 py-2 text-[13px] shadow-float backdrop-blur"
        :class="{
          'border-line-2 text-fg-2': t.kind === 'info',
          'border-ok/40 text-ok': t.kind === 'ok',
          'border-danger/40 text-danger': t.kind === 'error',
        }"
        @click="dismiss(t.id)"
      >
        <CheckCircle2 v-if="t.kind === 'ok'" class="size-4 shrink-0" />
        <XCircle v-else-if="t.kind === 'error'" class="size-4 shrink-0" />
        <Info v-else class="size-4 shrink-0 opacity-70" />
        <span>{{ t.text }}</span>
      </div>
    </TransitionGroup>
  </div>
</template>

<style scoped>
.toast-enter-active,
.toast-leave-active {
  transition:
    opacity 160ms ease,
    transform 160ms ease;
}
.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateY(6px);
}
</style>
