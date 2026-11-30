<script setup lang="ts">
import type { SlotNode } from './slotTree'
import SlotRow from './SlotRow.vue'
import TreeItem from './ui/tree/TreeItem.vue'

const props = defineProps<{
  node: SlotNode
  level: number
  bitmap: ImageBitmap | null
  selectedId: string | null
  openFor: string | null
  hoverId?: string | null
}>()

const emit = defineEmits<{
  select: [string]
  remove: [string]
  toggle: [string]
  pick: [string, number]
  browse: [string]
  closeDrop: []
  hover: [string | null]
}>()

/** 选中由外面的 store 决定，这里只把树的选择事件转成选中，免得两处各存一份。 */
function pick(event: Event): void {
  event.preventDefault()
  emit('select', props.node.key)
}
</script>

<template>
  <TreeItem :value="node" :level="level" :data-slot="node.key" @select="pick">
    <SlotRow
      :slot="node.slot"
      :bitmap="bitmap"
      :n="node.index"
      :selected="node.key === selectedId"
      :open="openFor === node.key"
      :hovered="hoverId === node.key"
      :shallow="level < 3"
      @select="emit('select', node.key)"
      @remove="emit('remove', node.key)"
      @toggle="emit('toggle', node.key)"
      @pick="emit('pick', node.key, $event)"
      @browse="emit('browse', node.key)"
      @close="emit('closeDrop')"
      @hover="emit('hover', $event)"
    />
  </TreeItem>
</template>
