<script setup lang="ts">
import { onMounted } from 'vue'
import { useModelStore } from '@/stores/model'

const model = useModelStore()

onMounted(() => {
  void model.load()
})
</script>

<template>
  <div class="model-status">
    <template v-if="model.state === 'loading'">
      加载模型 {{ Math.round(model.progress * 100) }}%
    </template>
    <template v-else-if="model.state === 'ready'">
      模型就绪（{{ model.manifest?.version }}）
    </template>
    <template v-else-if="model.state === 'error'">
      <span class="err">模型加载失败：{{ model.error }}</span>
      <button @click="model.load()">重试</button>
    </template>
    <template v-else>模型未加载</template>
  </div>
</template>

<style scoped>
.model-status {
  padding: 8px 16px;
  font-size: 13px;
  color: #555;
}
.err {
  color: #b3261e;
}
</style>
