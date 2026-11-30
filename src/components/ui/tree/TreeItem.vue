<script setup lang="ts" generic="T extends Record<string, unknown>">
import { TreeItem } from 'reka-ui'

defineProps<{
  value: T
  /** 层级，从 1 起；键盘的左右键按它找父子。 */
  level: number
}>()

const emit = defineEmits<{
  select: [Event]
  toggle: [Event]
}>()
</script>

<template>
  <TreeItem
    :value="value"
    :level="level"
    class="outline-none focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:ring-inset"
    @select="(event) => emit('select', event)"
    @toggle="(event) => emit('toggle', event)"
  >
    <template #default="scope">
      <slot v-bind="scope" />
    </template>
  </TreeItem>
</template>
