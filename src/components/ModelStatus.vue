<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { Loader2, RotateCw, TriangleAlert } from 'lucide-vue-next'
import { useModelStore } from '@/stores/model'

const model = useModelStore()
const pct = computed(() => Math.round(model.progress * 100))

onMounted(() => {
  void model.load()
})
</script>

<template>
  <div class="flex items-center gap-2 rounded-full border border-line bg-panel-2/50 py-1 pl-2.5 pr-2 text-[12px]">
    <template v-if="model.state === 'loading'">
      <Loader2 class="size-3.5 animate-spin text-accent" />
      <span class="text-fg-2">模型 {{ pct }}%</span>
      <div class="h-1 w-16 overflow-hidden rounded-full bg-line">
        <div class="h-full rounded-full bg-accent transition-[width] duration-300" :style="{ width: pct + '%' }" />
      </div>
    </template>
    <template v-else-if="model.state === 'ready'">
      <span class="size-1.5 rounded-full bg-ok shadow-[0_0_6px_var(--color-ok)]" />
      <span class="text-fg-2">模型就绪</span>
      <span class="font-mono text-[11px] text-fg-3">{{ model.manifest?.version }}</span>
    </template>
    <template v-else-if="model.state === 'error'">
      <TriangleAlert class="size-3.5 text-danger" />
      <span class="max-w-56 truncate text-danger">模型加载失败</span>
      <button
        class="ml-1 inline-flex items-center gap-1 rounded-full border border-line-2 px-2 py-0.5 text-fg-2 transition-colors hover:border-danger/40 hover:text-fg"
        @click="model.load()"
      >
        <RotateCw class="size-3" />重试
      </button>
    </template>
    <template v-else>
      <span class="size-1.5 rounded-full bg-fg-3" />
      <span class="text-fg-3">等待加载</span>
    </template>
  </div>
</template>
