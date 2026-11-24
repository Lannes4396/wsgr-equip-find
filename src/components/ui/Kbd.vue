<script setup lang="ts">
defineProps<{ keys: string }>()
</script>

<template>
  <kbd
    class="inline-flex h-5 min-w-5 items-center justify-center rounded-[5px] border border-line-2 bg-panel px-1 font-mono text-[11px] text-fg-2"
  >
    {{ keys }}
  </kbd>
</template>
