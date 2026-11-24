<script setup lang="ts">
import { CheckCircle2, Info, XCircle } from 'lucide-vue-next'
import { useToast } from '@/lib/toast'

const { items } = useToast()
</script>

<template>
  <div class="pointer-events-none fixed bottom-5 right-5 z-100 flex flex-col items-end gap-2">
    <TransitionGroup name="toast">
      <div
        v-for="t in items"
        :key="t.id"
        class="flex max-w-90 items-center gap-2 rounded-lg border px-3 py-2 text-[13px] shadow-xl shadow-black/50 backdrop-blur"
        :class="{
          'border-line-2 bg-panel-2/95 text-fg-2': t.kind === 'info',
          'border-ok/30 bg-[#0f1c19]/95 text-ok': t.kind === 'ok',
          'border-danger/35 bg-[#1d1213]/95 text-danger': t.kind === 'error',
        }"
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
