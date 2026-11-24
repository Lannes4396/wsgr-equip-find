<script setup lang="ts">
import ModelStatus from './components/ModelStatus.vue'
</script>

<template>
  <nav class="topbar">
    <RouterLink to="/">识别</RouterLink>
    <RouterLink to="/review">复核</RouterLink>
    <RouterLink to="/help">帮助</RouterLink>
  </nav>
  <ModelStatus />
  <main>
    <RouterView />
  </main>
</template>

<style>
body {
  margin: 0;
  font-family: system-ui, "Microsoft YaHei", sans-serif;
}
.topbar {
  display: flex;
  gap: 16px;
  padding: 12px 16px;
  border-bottom: 1px solid #ddd;
}
</style>
