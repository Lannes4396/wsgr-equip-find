<script setup lang="ts">
import { computed } from 'vue'
import { ChevronRight } from 'lucide-vue-next'
import type { ShipNode } from './slotTree'
import EquipIcon from './EquipIcon.vue'
import SlotTreeItem from './SlotTreeItem.vue'
import TreeItem from './ui/tree/TreeItem.vue'

const props = defineProps<{
  node: ShipNode
  bitmap: ImageBitmap | null
  selectedId: string | null
  selectedShip: { fleet: number; ship: number } | null
  openFor: string | null
  hoverId?: string | null
}>()

const emit = defineEmits<{
  select: [string]
  selectShip: [number, number]
  remove: [string]
  toggle: [string]
  pick: [string, number]
  browse: [string]
  closeDrop: []
  hover: [string | null]
}>()

const active = computed(
  () => props.selectedShip?.fleet === props.node.fleet && props.selectedShip?.ship === props.node.ship,
)

/** 摘要一格对一张图，只画列出来的格子；空槽与非装备格在库里也有图，不能因为编号为负就漏掉。 */
const icons = computed(() =>
  props.node.children
    .filter((cell) => cell.slot.cell !== null)
    .map((cell) => ({
      key: cell.key,
      index: cell.slot.cell?.index ?? -1,
      name: cell.slot.cell?.name ?? '',
    })),
)
</script>

<template>
  <TreeItem :value="node" :level="2" @select="emit('selectShip', node.fleet, node.ship)">
    <template #default="{ isExpanded }">
      <div
        class="flex w-full items-center gap-2 pr-2 pl-7 text-left hover:bg-panel-2"
        :class="[isExpanded ? 'py-2' : 'py-1.5', active ? 'bg-accent/8' : '']"
        :data-ship="node.key"
      >
        <ChevronRight
          class="size-4 shrink-0 text-fg-3 transition-transform"
          :class="isExpanded ? 'rotate-90' : ''"
        />
        <span class="min-w-0 truncate text-[13px] font-medium">{{ node.label }}</span>
        <!-- 折叠时缩小图：只画认出来的格子，边长固定 44，行高就由它定。展开后下面就是大图，不再画。 -->
        <span v-if="!isExpanded && icons.length" class="ml-auto flex shrink-0 items-center gap-1.5">
          <span v-for="icon in icons" :key="icon.key" class="size-11 shrink-0 overflow-hidden rounded-md">
            <EquipIcon :index="icon.index" :name="icon.name" fill :radius="6" />
          </span>
        </span>
      </div>
      <ul v-if="isExpanded" role="group">
        <SlotTreeItem
          v-for="cell in node.children"
          :key="cell.key"
          :node="cell"
          :level="3"
          :bitmap="bitmap"
          :selected-id="selectedId"
          :open-for="openFor"
          :hover-id="hoverId"
          @select="emit('select', $event)"
          @remove="emit('remove', $event)"
          @toggle="emit('toggle', $event)"
          @pick="(id, index) => emit('pick', id, index)"
          @browse="emit('browse', $event)"
          @close-drop="emit('closeDrop')"
          @hover="emit('hover', $event)"
        />
      </ul>
    </template>
  </TreeItem>
</template>
