<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { Github, PenLine } from 'lucide-vue-next'
import BootGate from './components/BootGate.vue'
import ModelStatus from './components/ModelStatus.vue'
import ToastHost from './components/ui/ToastHost.vue'
import { useModelStore } from './stores/model'
import { useSessionStore } from './stores/session'

const route = useRoute()
const session = useSessionStore()
const model = useModelStore()
/** 资源没就绪时整页挡在开屏后面，键盘与指针都进不来。 */
const busy = computed(() => model.state !== 'ready')
const REPO = 'https://github.com/Lannes4396/zjsnr-equip-find'
const nav = [
  { to: '/', label: '识别' },
  { to: '/help', label: '帮助' },
]

onMounted(() => {
  void session.restore()
})
</script>

<template>
  <div class="flex h-full flex-col">
    <header
      :inert="busy"
      class="flex h-15 shrink-0 items-center gap-4 border-b border-line bg-panel px-4 sm:gap-8 sm:px-6"
    >
      <RouterLink to="/" class="flex shrink-0 items-center gap-3">
        <span class="grid size-8 shrink-0 place-items-center rounded-xl bg-accent text-white shadow-raise">
          <svg viewBox="0 0 16 16" class="size-4" fill="currentColor" aria-hidden="true">
            <rect x="2" y="2" width="5" height="5" rx="1.2" />
            <rect x="9" y="2" width="5" height="5" rx="1.2" opacity=".55" />
            <rect x="2" y="9" width="5" height="5" rx="1.2" opacity=".55" />
            <rect x="9" y="9" width="5" height="5" rx="1.2" />
          </svg>
        </span>
        <span class="hidden text-[15px] font-semibold tracking-tight whitespace-nowrap min-[380px]:inline">装备识别</span>
        <span class="hidden rounded-md border border-line px-1.5 py-0.5 text-[11px] tracking-[0.12em] text-fg-3 sm:inline">WSGR</span>
      </RouterLink>

      <nav class="flex shrink-0 items-center gap-0.5 rounded-xl bg-panel-2 p-1">
        <RouterLink
          v-for="n in nav"
          :key="n.to"
          :to="n.to"
          class="rounded-lg px-2.5 py-1 text-[13px] whitespace-nowrap transition-colors active:opacity-90 sm:px-3.5 coarse:min-h-9"
          :class="route.path === n.to ? 'bg-panel text-fg shadow-raise' : 'text-fg-3 hover:text-fg-2'"
        >
          {{ n.label }}
        </RouterLink>
      </nav>

      <div class="ml-auto flex items-center gap-2 sm:gap-3">
        <a
          class="hidden size-9 shrink-0 place-items-center rounded-lg text-fg-3 transition-colors hover:bg-panel-2 hover:text-fg-2 sm:grid"
          :href="REPO"
          target="_blank"
          rel="noreferrer"
          aria-label="在 GitHub 上打开网页仓库"
          title="网页仓库，点 Star 可以让更多人看到"
        >
          <Github class="size-3.5" />
        </a>
        <RouterLink
          to="/review"
          class="grid size-9 shrink-0 place-items-center rounded-lg text-[13px] transition-colors hover:bg-panel-2 hover:text-fg-2 active:opacity-90 sm:flex sm:size-auto sm:items-center sm:gap-1.5 sm:px-2 sm:py-1"
          :class="route.path === '/review' ? 'bg-panel-2 text-fg-2' : 'text-fg-3'"
        >
          <PenLine class="size-3.5" />
          <span class="hidden sm:inline">标注</span>
        </RouterLink>
        <span class="hidden h-4 w-px bg-line sm:block" />
        <ModelStatus />
      </div>
    </header>

    <main :inert="busy" class="min-h-0 flex-1">
      <RouterView />
    </main>
    <ToastHost />
    <BootGate />
  </div>
</template>


