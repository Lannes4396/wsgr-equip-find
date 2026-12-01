<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { Search, X } from 'lucide-vue-next'
import EquipFacts from '@/components/EquipFacts.vue'
import EquipIcon from '@/components/EquipIcon.vue'
import { useModelStore } from '@/stores/model'

const props = defineProps<{ open: boolean; current?: number | null }>()
const emit = defineEmits<{ close: []; pick: [index: number] }>()

const model = useModelStore()
const query = ref('')
const rarity = ref(0)
const searchEl = ref<HTMLInputElement | null>(null)
const listEl = ref<HTMLElement | null>(null)
const rootEl = ref<HTMLElement | null>(null)
let restoreTo: HTMLElement | null = null

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

function onTab(ev: KeyboardEvent): void {
  const root = rootEl.value
  if (!root) return
  const items = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null)
  if (!items.length) return
  const first = items[0]
  const last = items[items.length - 1]
  const active = document.activeElement
  const outside = !(active instanceof HTMLElement) || !root.contains(active)
  if (ev.shiftKey) {
    if (outside || active === first) {
      ev.preventDefault()
      last.focus()
    }
    return
  }
  if (outside || active === last) {
    ev.preventDefault()
    first.focus()
  }
}

watch(
  () => props.open,
  (open, wasOpen) => {
    if (!open) {
      if (wasOpen && restoreTo?.isConnected) restoreTo.focus()
      restoreTo = null
      return
    }
    query.value = ''
    rarity.value = 0
    restoreTo = document.activeElement instanceof HTMLElement ? document.activeElement : null
    void nextTick(() => {
      searchEl.value?.focus()
      listEl.value?.querySelector('[data-current="true"]')?.scrollIntoView({ block: 'center' })
    })
  },
)

const rows = computed(() => {
  const q = query.value.trim()
  return model.equip.filter(
    (e) => (!rarity.value || e.rarity === rarity.value) && (!q || e.name.includes(q)),
  )
})

const statOrder = computed(() => model.equipMeta?.statOrder ?? [])
const types = computed(() => model.equipMeta?.types ?? {})
const tiers = computed(() => model.equipMeta?.tiers ?? {})
/** 图鉴来自公开 wiki 与 NGA 指南，按许可要求把署名放在图鉴底部。 */
const attribution = computed(() => {
  const meta = model.equipMeta
  if (!meta) return ''
  const names = meta.sources.map((s) => (s.edition ? `${s.name}（${s.edition}）` : s.name)).join('、')
  return `数据来自 ${names}。${meta.licenseNote}`
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      ref="rootEl"
      class="fixed inset-0 z-50 grid place-items-center bg-fg/25 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="选择装备"
      @click.self="emit('close')"
      @keydown.esc.stop="emit('close')"
      @keydown.tab="onTab"
    >
      <div class="flex max-h-[84vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-line bg-panel shadow-overlay">
        <div class="flex shrink-0 flex-col gap-2 border-b border-line px-4 py-3 sm:flex-row sm:items-center">
          <label class="flex h-8 w-full min-w-0 items-center gap-2 rounded-md border border-line bg-panel-2 px-2.5 transition-colors focus-within:border-accent focus-within:bg-panel focus-within:ring-2 focus-within:ring-accent/25 sm:w-auto sm:flex-1 coarse:h-9">
            <Search class="size-4 shrink-0 text-fg-3" />
            <input
              ref="searchEl"
              v-model="query"
              placeholder="搜索装备名称"
              aria-label="搜索装备名称"
              class="min-w-0 flex-1 self-stretch bg-transparent text-[13px] outline-none placeholder:text-fg-3"
            />
          </label>
          <div class="flex items-center gap-2">
            <select v-model.number="rarity" aria-label="按星级筛选" class="h-8 max-w-44 flex-1 rounded-md border border-line bg-panel-2 px-2 py-0 text-[12px] text-fg-2 transition-colors hover:border-line-2 sm:max-w-none sm:flex-none coarse:h-9">
              <option :value="0">全部星级</option>
              <option v-for="r in 6" :key="r" :value="r">{{ '★'.repeat(r) }}</option>
            </select>
            <button class="ml-auto grid size-7 shrink-0 place-items-center rounded-lg text-fg-3 transition-colors hover:bg-panel-2 hover:text-fg sm:ml-0 coarse:size-9" aria-label="关闭图鉴" @click="emit('close')">
              <X class="size-4" />
            </button>
          </div>
        </div>

        <div ref="listEl" class="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          <p class="pb-2 text-[12px] text-fg-3">{{ rows.length }} 件</p>
          <p v-if="!rows.length" class="py-10 text-center text-[12px] text-fg-3">没有匹配的装备，换个关键词或星级。</p>
          <div v-else class="flex flex-col gap-1">
            <button
              v-for="e in rows"
              :key="e.index"
              class="flex w-full items-start gap-3 rounded-xl border px-2.5 py-2.5 text-left transition-colors"
              :class="e.index === current ? 'border-accent bg-accent/6' : 'border-transparent hover:border-line hover:bg-panel-2'"
              :data-current="e.index === current"
              :aria-current="e.index === current ? 'true' : undefined"
              @click="emit('pick', e.index)"
            >
              <EquipIcon :index="e.index" :name="e.name" :size="64" />
              <div class="min-w-0 flex-1">
                <EquipFacts :record="e" :name="e.name" :order="statOrder" :types="types" :tiers="tiers" />
              </div>
            </button>
          </div>
        </div>
        <p v-if="attribution" class="shrink-0 border-t border-line px-4 py-2 text-[11px] leading-4 text-fg-3">
          {{ attribution }}
        </p>
      </div>
    </div>
  </Teleport>
</template>
