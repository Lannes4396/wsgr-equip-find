<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { Loader2, RotateCw, TriangleAlert } from 'lucide-vue-next'
import { useToast } from '@/lib/toast'
import { useModelStore } from '@/stores/model'

const model = useModelStore()
const toast = useToast()
const pct = computed(() => Math.round(model.progress * 100))
const size = computed(() => (model.totalBytes ? `${(model.totalBytes / 2 ** 20).toFixed(1)}MB` : ''))

/** 窄屏放不下失败原因，点一下用提示条说出来。 */
function explain(): void {
  if (model.state === 'error') toast.error(model.error ?? '模型加载失败')
}

onMounted(() => {
  void model.load()
})
</script>

<template>
  <div
    class="flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full border border-line bg-panel-2/50 py-1 pl-2.5 pr-2 text-[12px]"
    :class="model.state === 'error' ? 'max-sm:gap-1.5 max-sm:pl-2 max-sm:pr-1.5' : ''"
  >
    <template v-if="model.state === 'loading'">
      <Loader2 class="size-3.5 shrink-0 animate-spin text-accent" />
      <span class="hidden text-fg-2 sm:inline">{{ model.stage }}</span>
      <span class="font-mono text-[11px] text-fg-3">{{ pct }}%</span>
      <div class="hidden h-1 w-14 overflow-hidden rounded-full bg-line sm:block">
        <div class="h-full rounded-full bg-accent transition-[width] duration-300" :style="{ width: pct + '%' }" />
      </div>
    </template>
    <template v-else-if="model.state === 'ready'">
      <span class="size-1.5 rounded-full bg-ok shadow-[0_0_6px_var(--color-ok)]" />
      <span class="text-fg-2 sm:hidden">就绪</span>
      <span class="hidden text-fg-2 sm:inline">模型就绪</span>
      <span class="hidden font-mono text-[11px] text-fg-3 sm:inline">{{ size }}</span>
    </template>
    <template v-else-if="model.state === 'error'">
      <button
        class="-ml-1 grid size-5 shrink-0 place-items-center rounded-full text-danger transition-colors hover:bg-danger/10 coarse:size-7"
        aria-label="查看失败原因"
        :title="model.error ?? '模型加载失败'"
        @click="explain"
      >
        <TriangleAlert class="size-3.5" />
      </button>
      <span class="hidden max-w-56 truncate text-danger sm:inline" :title="model.error ?? ''">模型加载失败</span>
      <button
        class="ml-1 inline-flex items-center gap-1 rounded-full border border-line-2 px-2 py-0.5 text-fg-2 transition-colors hover:border-danger/40 hover:text-fg max-sm:ml-0 max-sm:px-1.5"
        aria-label="重试加载模型"
        :title="model.error ?? '模型加载失败'"
        @click="model.load()"
      >
        <RotateCw class="size-3" /><span class="hidden sm:inline">重试</span>
      </button>
    </template>
    <template v-else>
      <span class="size-1.5 rounded-full bg-fg-3" />
      <span class="text-fg-3 sm:hidden">等待</span>
      <span class="hidden text-fg-3 sm:inline">等待加载</span>
    </template>
  </div>
</template>
