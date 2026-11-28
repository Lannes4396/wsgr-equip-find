<script setup lang="ts">
import { computed } from 'vue'
import { Loader2, RotateCw, TriangleAlert } from 'lucide-vue-next'
import { useModelStore } from '@/stores/model'

const model = useModelStore()
const pct = computed(() => Math.round(model.progress * 100))
const size = computed(() => (model.totalBytes ? (model.totalBytes / 2 ** 20).toFixed(0) : ''))
</script>

<template>
  <Transition name="gate">
    <div
      v-if="model.state !== 'ready'"
      class="fixed inset-0 z-60 flex items-center justify-center bg-bg px-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="boot-title"
    >
      <div class="w-full max-w-95">
        <div class="flex items-center gap-3">
          <span class="grid size-11 shrink-0 place-items-center rounded-2xl bg-accent text-white shadow-raise">
            <svg viewBox="0 0 16 16" class="size-5" fill="currentColor" aria-hidden="true">
              <rect x="2" y="2" width="5" height="5" rx="1.2" />
              <rect x="9" y="2" width="5" height="5" rx="1.2" opacity=".55" />
              <rect x="2" y="9" width="5" height="5" rx="1.2" opacity=".55" />
              <rect x="9" y="9" width="5" height="5" rx="1.2" />
            </svg>
          </span>
          <h1 id="boot-title" class="text-[19px] font-semibold tracking-tight">装备识别</h1>
        </div>

        <template v-if="model.state === 'error'">
          <div class="mt-6 flex items-start gap-2.5 rounded-xl border border-danger/30 bg-danger/8 p-3.5">
            <TriangleAlert class="mt-0.5 size-4 shrink-0 text-danger" />
            <p class="text-[13px] leading-relaxed text-fg-2">{{ model.error }}</p>
          </div>
          <button
            class="mt-4 inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3.5 text-[13px] font-medium text-white transition-opacity active:opacity-90"
            @click="model.load()"
          >
            <RotateCw class="size-3.5" />重新加载
          </button>
        </template>

        <template v-else>
          <p class="mt-6 flex items-center gap-2 text-[13px] text-fg-2" aria-live="polite">
            <Loader2 class="size-3.5 shrink-0 animate-spin text-accent" />
            {{ model.state === 'loading' ? model.stage : '准备中' }}
          </p>
          <div class="mt-3 h-1.5 overflow-hidden rounded-full bg-line">
            <div class="h-full rounded-full bg-accent transition-[width] duration-300" :style="{ width: pct + '%' }" />
          </div>
          <div class="mt-2 flex items-center justify-between font-mono text-[11px] text-fg-3">
            <span>{{ size ? size + ' MB' : '' }}</span>
            <span>{{ pct }}%</span>
          </div>
          <p class="mt-6 text-[12px] leading-relaxed text-fg-3">
            模型与图鉴要在本机加载，下载后存在浏览器缓存里，之后打开不再下载。
          </p>
        </template>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.gate-leave-active {
  transition: opacity 0.18s ease;
}
.gate-leave-to {
  opacity: 0;
}
</style>
