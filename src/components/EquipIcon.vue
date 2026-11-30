<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useModelStore } from '@/stores/model'

const props = withDefaults(
  defineProps<{ index?: number | null; name?: string; size?: number; radius?: number; fill?: boolean }>(),
  { index: null, name: '', size: 40, radius: 0, fill: false },
)

const model = useModelStore()
const failed = ref(false)
const src = computed(() => (props.index == null ? null : model.iconUrl(props.index)))
/** 圆角跟着图标尺寸走，小图标不会被圆成胶囊。 */
const corner = computed(() => (props.radius || Math.max(4, Math.round(props.size * 0.2))) + 'px')
/** fill 交给外层格子定尺寸，图标自己不去争宽度。 */
const box = computed(() =>
  props.fill
    ? { borderRadius: corner.value }
    : { width: `${props.size}px`, height: `${props.size}px`, borderRadius: corner.value },
)

watch(src, () => {
  failed.value = false
})
</script>

<template>
  <span
    class="grid shrink-0 place-items-center overflow-hidden bg-panel-2 text-fg-3 ring-1 ring-line"
    :class="fill ? 'size-full' : ''"
    :style="box"
  >
    <img
      v-if="src && !failed"
      :src="src"
      :alt="name"
      loading="lazy"
      decoding="async"
      class="size-full object-contain"
      @error="failed = true"
    />
    <span v-else class="text-[11px]">{{ name.slice(0, 1) || '?' }}</span>
  </span>
</template>
