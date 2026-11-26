<script setup lang="ts">
import { computed, ref } from 'vue'
import { Check, EyeOff } from 'lucide-vue-next'
import CropThumb from '@/components/CropThumb.vue'
import EquipIcon from '@/components/EquipIcon.vue'
import EquipPicker from '@/components/EquipPicker.vue'
import type { Box, EditBox } from '@/core/types'
import { useModelStore } from '@/stores/model'

const props = defineProps<{ item: EditBox; bitmap: ImageBitmap | null }>()
const emit = defineEmits<{ pick: [index: number]; disable: []; hide: [] }>()

const model = useModelStore()
const pickerOpen = ref(false)

function detailEquip(index?: number | null) {
  return index == null ? null : (model.byIndex.get(index) ?? null)
}

function stars(index?: number | null): string {
  const item = detailEquip(index)
  return item ? '★'.repeat(item.rarity) : ''
}

function candidateClass(index: number): string {
  return props.item.cell?.index === index
    ? 'bg-accent/8 text-fg ring-1 ring-accent'
    : 'text-fg-2 hover:bg-panel-2 hover:text-fg'
}

function cropHeight(box: Box): number {
  const w = Math.max(1, box.x1 - box.x0)
  const h = Math.max(1, box.y1 - box.y0)
  return w > h ? Math.max(24, Math.round((84 * h) / w)) : 84
}

function choose(index: number): void {
  pickerOpen.value = false
  emit('pick', index)
}

/** 图鉴里与当前装备最像的几件，给不认识装备的人一个横向参照。 */
const similar = computed(() => {
  const index = props.item.cell?.index
  return index == null ? [] : model.similarTo(index, 6)
})
</script>

<template>
  <div class="rounded-xl border border-line bg-panel-2/40 p-2.5 @[560px]:grid @[560px]:grid-cols-2 @[560px]:items-start @[560px]:gap-x-4">
    <div class="min-w-0">
      <div class="flex flex-wrap gap-2.5">
        <figure class="shrink-0">
          <div class="grid size-[84px] place-items-center overflow-hidden rounded-xl bg-panel ring-1 ring-line">
            <EquipIcon :index="item.cell?.index" :name="item.cell?.name" :size="76" :radius="14" />
          </div>
          <figcaption class="mt-1 text-center text-[11px] text-fg-3">图鉴</figcaption>
        </figure>
        <figure class="shrink-0">
          <div class="grid size-[84px] place-items-center overflow-hidden rounded-xl bg-panel ring-1 ring-line">
            <CropThumb :bitmap="bitmap" :box="item.box" :height="cropHeight(item.box)" />
          </div>
          <figcaption class="mt-1 text-center text-[11px] text-fg-3">截图</figcaption>
        </figure>
        <div class="min-w-28 flex-1">
          <template v-if="item.box.cls === 0">
            <p v-if="stars(item.cell?.index)" class="whitespace-nowrap text-[11px] text-fg-3">{{ stars(item.cell?.index) }}</p>
            <p v-if="item.cell?.manual" class="mt-1 font-mono text-[11px] text-fg-3">从图鉴手动指定</p>
            <p v-if="!item.cell?.name" class="mt-1 text-[11px] leading-relaxed text-fg-3">
              没匹配到装备：从下面挑一件，或从图鉴里选；这格不是装备就点「不是装备」。
            </p>
          </template>
          <template v-else>
            <p class="text-[13px] font-medium text-fg-2">不是装备</p>
          </template>
        </div>
      </div>

      <div class="-ml-2 mt-1.5 flex flex-wrap items-center gap-0.5">
        <button
          class="inline-flex h-7 items-center rounded-md px-2 text-[12px] font-medium text-accent transition-colors hover:bg-accent/8 coarse:h-9"
          @click="pickerOpen = true"
        >
          从图鉴选择
        </button>
        <button
          class="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[12px] text-fg-3 transition-colors hover:bg-panel-2 hover:text-fg coarse:h-9"
          @click="emit('hide')"
        >
          <EyeOff class="size-3" />
          隐藏这一格
        </button>
      </div>

      <p v-if="item.box.cls === 0" class="mt-2 text-[13px] font-medium leading-snug break-words">
        {{ item.cell?.name ?? '未匹配' }}
      </p>
    </div>

    <div class="min-w-0">
      <div class="mt-2 space-y-0.5 @[560px]:mt-0">
        <button
          class="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] transition-colors"
          :class="item.box.cls === 1 ? 'bg-accent/8 text-fg ring-1 ring-accent' : 'text-fg-2 hover:bg-panel-2 hover:text-fg'"
          @click="emit('disable')"
        >
          <span class="grid size-6 shrink-0 place-items-center rounded-md bg-panel text-fg-3 ring-1 ring-line">×</span>
          <span class="flex-1 truncate text-left">不是装备</span>
          <Check v-if="item.box.cls === 1" class="size-3 shrink-0 text-accent" />
        </button>
        <button
          v-for="cand in item.cell?.top5 ?? []"
          :key="cand.index"
          :title="cand.name"
          class="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] transition-colors"
          :class="candidateClass(cand.index)"
          @click="choose(cand.index)"
        >
          <EquipIcon :index="cand.index" :name="cand.name" :size="24" />
          <span class="min-w-0 flex-1 truncate text-left">{{ cand.name }}</span>
        </button>
      </div>

      <div v-if="similar.length" class="mt-2.5">
        <p class="text-[11px] text-fg-3">相近装备</p>
        <div class="mt-1 flex flex-wrap gap-1">
          <button
            v-for="s in similar"
            :key="s.index"
            data-similar
            :title="s.name"
            class="flex items-center gap-1 rounded-lg border px-1 py-0.5 text-[11px] transition-colors coarse:min-h-7"
            :class="item.cell?.index === s.index ? 'border-accent bg-accent/8 text-fg' : 'border-line text-fg-2 hover:border-line-2 hover:text-fg'"
            @click="choose(s.index)"
          >
            <EquipIcon :index="s.index" :name="s.name" :size="18" />
            <span class="max-w-40 truncate">{{ s.name }}</span>
          </button>
        </div>
      </div>
    </div>

    <EquipPicker :open="pickerOpen" :current="item.cell?.index ?? null" @close="pickerOpen = false" @pick="choose" />
  </div>
</template>
