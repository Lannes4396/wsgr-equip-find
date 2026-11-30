<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { ChevronRight } from 'lucide-vue-next'
import type { Grouped } from '@/core/ships'
import type { ShipNode, TreeNode } from './slotTree'
import { buildSlotTree, shipKey } from './slotTree'
import ShipTreeItem from './ShipTreeItem.vue'
import SlotTreeItem from './SlotTreeItem.vue'
import TreeItem from './ui/tree/TreeItem.vue'
import TreeView from './ui/tree/TreeView.vue'

const props = defineProps<{
  bitmap: ImageBitmap | null
  groups: Grouped
  shownIds: Set<string>
  selectedId: string | null
  selectedShip: { fleet: number; ship: number } | null
  openFor: string | null
  hoverId?: string | null
  emptyText?: string
}>()

const emit = defineEmits<{
  select: [string]
  selectShip: [fleet: number, ship: number]
  remove: [string]
  toggle: [string]
  pick: [string, number]
  browse: [string]
  closeDrop: []
  hover: [string | null]
}>()

const scroller = ref<HTMLElement | null>(null)
/** 树里只记「开着」的船与「收着」的舰队，其余按默认来，切页不用重新对账。 */
const openShips = ref<string[]>([])
const closedFleets = ref<string[]>([])

const nodes = computed(() => buildSlotTree(props.groups, props.shownIds))

const expanded = computed(() => [
  ...nodes.value.filter((node) => !closedFleets.value.includes(node.key)).map((node) => node.key),
  ...openShips.value,
])

const selectedNode = computed<TreeNode | undefined>(() => {
  const ships: ShipNode[] = []
  for (const fleet of nodes.value) {
    for (const child of fleet.children) {
      if (child.kind === 'slot') {
        if (child.key === props.selectedId) return child
        continue
      }
      ships.push(child)
      const hit = child.children.find((cell) => cell.key === props.selectedId)
      if (hit) return hit
    }
  }
  // 点过格子之后船还是选中的，但树的选中要落在格子上，所以格子先匹配。
  return ships.find((ship) => props.selectedShip?.fleet === ship.fleet && props.selectedShip.ship === ship.ship)
})

const keyOf = (node: TreeNode): string => node.key

const childrenOf = (node: TreeNode): TreeNode[] | undefined => {
  if (node.kind === 'fleet') return node.children
  if (node.kind === 'ship') return node.children
  return undefined
}

function onExpanded(keys: string[]): void {
  closedFleets.value = nodes.value.map((node) => node.key).filter((key) => !keys.includes(key))
  openShips.value = keys.filter((key) => key.startsWith('s'))
}

/** 点舰队标题只折叠它自己，不动选中；选中由画布或格子决定。 */
function stay(event: Event): void {
  event.preventDefault()
}

function reveal(key: string): void {
  const fleet = nodes.value.find((node) => node.children.some((child) => child.key === key))
  if (fleet && closedFleets.value.includes(fleet.key)) {
    closedFleets.value = closedFleets.value.filter((item) => item !== fleet.key)
  }
  if (!openShips.value.includes(key)) openShips.value = [...openShips.value, key]
}

/** 在树上点船时先选中、再折叠，别让选中把刚收起的船又展开。 */
let fromTree = false

function pickShip(fleet: number, ship: number): void {
  fromTree = true
  emit('selectShip', fleet, ship)
}

function scrollTo(id: string): void {
  void nextTick(() => {
    scroller.value?.querySelector(`[data-slot="${id}"]`)?.scrollIntoView({ block: 'nearest' })
  })
}

watch(
  () => props.selectedId,
  (id) => {
    if (!id) return
    const at = props.groups.numbers.get(id)
    if (at) reveal(shipKey(at.fleet, at.ship))
    scrollTo(id)
  },
)

watch(
  () => props.selectedShip,
  (ship) => {
    if (fromTree) {
      fromTree = false
      return
    }
    if (!ship) return
    const key = shipKey(ship.fleet, ship.ship)
    reveal(key)
    void nextTick(() => {
      scroller.value?.querySelector(`[data-ship="${key}"]`)?.scrollIntoView({ block: 'nearest' })
    })
  },
)
</script>

<template>
  <div ref="scroller" class="h-full overflow-y-auto overscroll-contain">
    <p v-if="!nodes.length" class="px-3 py-10 text-center text-[13px] leading-relaxed text-fg-3">
      {{ emptyText ?? '这一页没有识别出装备格' }}
    </p>

    <TreeView
      v-else
      aria-label="装备格列表"
      :items="nodes"
      :get-key="keyOf"
      :get-children="childrenOf"
      :model-value="selectedNode"
      :expanded="expanded"
      @update:expanded="onExpanded"
    >
      <TreeItem v-for="fleet in nodes" :key="fleet.key" :value="fleet" :level="1" @select="stay">
        <template #default="{ isExpanded }">
          <div
            class="sticky top-0 z-1 flex items-center gap-1 border-b border-line bg-panel px-3 pt-3 pb-1.5 text-[12px] font-medium text-fg-3"
          >
            <ChevronRight
              class="size-3.5 shrink-0 transition-transform"
              :class="isExpanded ? 'rotate-90' : ''"
            />
            {{ fleet.label }}
          </div>
          <ul v-if="isExpanded" role="group">
            <template v-for="child in fleet.children" :key="child.key">
              <ShipTreeItem
                v-if="child.kind === 'ship'"
                :node="child"
                :bitmap="bitmap"
                :selected-id="selectedId"
                :selected-ship="selectedShip"
                :open-for="openFor"
                :hover-id="hoverId"
                @select="emit('select', $event)"
                @select-ship="pickShip"
                @remove="emit('remove', $event)"
                @toggle="emit('toggle', $event)"
                @pick="(id, index) => emit('pick', id, index)"
                @browse="emit('browse', $event)"
                @close-drop="emit('closeDrop')"
                @hover="emit('hover', $event)"
              />
              <SlotTreeItem
                v-else
                :node="child"
                :level="2"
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
            </template>
          </ul>
        </template>
      </TreeItem>
    </TreeView>
  </div>
</template>
