<script setup lang="ts">
import { computed } from 'vue'
import { ChevronRight } from 'lucide-vue-next'
import type { ShipNode, SlotNode } from './slotTree'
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

/** 摘要小图标只对认出装备的格子显示图鉴图，其余留空框。 */
function iconOf(cell: SlotNode): number {
  const index = cell.slot.cell?.index ?? -1
  return index >= 0 ? index : -1
}

function nameOf(cell: SlotNode): string {
  return cell.slot.cell?.name ?? ''
}
</script>

<template>
  <TreeItem :value="node" :level="2" @select="emit('selectShip', node.fleet, node.ship)">
    <template #default="{ isExpanded }">
      <div
        class="flex h-9 w-full items-center gap-1.5 pr-2 pl-7 text-left hover:bg-panel-2"
        :class="active ? 'bg-accent/8' : ''"
        :data-ship="node.key"
      >
        <ChevronRight
          class="size-3.5 shrink-0 text-fg-3 transition-transform"
          :class="isExpanded ? 'rotate-90' : ''"
        />
        <span class="text-[12.5px] font-medium">{{ node.label }}</span>
        <span class="ml-auto flex items-center gap-0.5">
          <span
            v-for="cell in node.children"
            :key="cell.key"
            class="grid size-5 place-items-center rounded border border-line/70 bg-panel-2"
          >
            <EquipIcon
              v-if="iconOf(cell) >= 0"
              :index="iconOf(cell)"
              :name="nameOf(cell)"
              :size="18"
              :radius="3"
            />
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
