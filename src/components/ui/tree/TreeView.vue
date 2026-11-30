<script setup lang="ts" generic="T extends Record<string, unknown>">
import { TreeRoot } from 'reka-ui'
import { cn } from '@/lib/utils'

const props = withDefaults(
  defineProps<{
    /** 整棵树的数据，键盘的↑↓与首字母检索都走它。 */
    items: T[]
    getKey: (item: T) => string
    getChildren?: (item: T) => T[] | undefined
    expanded?: string[]
    modelValue?: T
    class?: string
  }>(),
  { expanded: () => [] },
)

const emit = defineEmits<{
  'update:modelValue': [T | null]
  'update:expanded': [string[]]
}>()
</script>

<template>
  <TreeRoot
    :model-value="modelValue"
    :items="items"
    :get-key="getKey"
    :get-children="getChildren"
    :expanded="expanded"
    selection-behavior="replace"
    :class="cn('outline-none', props.class)"
    @update:model-value="(value) => emit('update:modelValue', (value ?? null) as T | null)"
    @update:expanded="(keys) => emit('update:expanded', keys as string[])"
  >
    <slot />
  </TreeRoot>
</template>
