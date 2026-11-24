<script setup lang="ts">
import { useRoute } from 'vue-router'
import ModelStatus from './components/ModelStatus.vue'
import ToastHost from './components/ui/ToastHost.vue'

const route = useRoute()
const nav = [
  { to: '/', label: '识别' },
  { to: '/review', label: '复核' },
  { to: '/help', label: '帮助' },
]
</script>

<template>
  <div class="flex h-full flex-col">
    <header class="flex h-14 shrink-0 items-center gap-6 border-b border-line bg-panel/60 px-4">
      <RouterLink to="/" class="flex items-center gap-2.5">
        <span class="grid size-7 place-items-center rounded-[8px] bg-accent/12 ring-1 ring-accent/25 ring-inset">
          <svg viewBox="0 0 16 16" class="size-4 text-accent" fill="currentColor">
            <rect x="2" y="2" width="5" height="5" rx="1.2" />
            <rect x="9" y="2" width="5" height="5" rx="1.2" opacity=".55" />
            <rect x="2" y="9" width="5" height="5" rx="1.2" opacity=".55" />
            <rect x="9" y="9" width="5" height="5" rx="1.2" />
          </svg>
        </span>
        <span class="text-[13.5px] font-semibold tracking-tight">装备识别</span>
        <span class="rounded-[4px] border border-line px-1 py-px text-[10px] tracking-[0.14em] text-fg-3">WSGR</span>
      </RouterLink>

      <nav class="flex items-center gap-1">
        <RouterLink
          v-for="n in nav"
          :key="n.to"
          :to="n.to"
          class="rounded-md px-3 py-1.5 text-[13px] transition-colors hover:text-fg"
          :class="route.path === n.to ? 'bg-panel-2 text-fg' : 'text-fg-3'"
        >
          {{ n.label }}
        </RouterLink>
      </nav>

      <div class="ml-auto flex items-center gap-3">
        <ModelStatus />
      </div>
    </header>

    <main class="min-h-0 flex-1">
      <RouterView />
    </main>
    <ToastHost />
  </div>
</template>
