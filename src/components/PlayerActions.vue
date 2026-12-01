<script setup lang="ts">
import { computed } from 'vue'
import { ImagePlus, LayoutGrid, RotateCcw, Trash2, X } from 'lucide-vue-next'
import { useSessionStore } from '@/stores/session'
import Button from '@/components/ui/Button.vue'

const emit = defineEmits<{
  open: []
}>()

const session = useSessionStore()

const THRESHOLD_TIP = '低于这个值的格子不列出；按游戏布局修正后不再按置信度筛选，撤回全部改动可恢复'

const percent = computed(() => Math.round(session.threshold * 100))

function onSlide(e: Event): void {
  session.threshold = Number((e.target as HTMLInputElement).value)
}

function reset(): void {
  void session.resetEdits()
}

function fixLayout(): void {
  void session.applyLayout()
}
</script>

<template>
  <div class="flex h-full flex-col gap-3 p-3">
    <div class="flex gap-2">
      <Button variant="default" size="sm" class="flex-1" @click="emit('open')">
        <ImagePlus />
        打开图片
      </Button>
      <Button v-if="session.active" variant="outline" size="sm" class="flex-1" @click="session.closeImage()">
        <X />
        关闭图片
      </Button>
    </div>

    <label class="block" :title="THRESHOLD_TIP">
      <span
        class="flex items-baseline justify-between text-[12px]"
        :class="session.layoutFixed ? 'text-fg-3' : 'text-fg-2'"
      >
        置信度
        <span class="font-mono tabular-nums">{{ percent }}%</span>
      </span>
      <input
        type="range"
        min="0.05"
        max="1"
        step="0.01"
        class="mt-1 w-full accent-accent disabled:opacity-45"
        :value="session.threshold"
        :disabled="session.layoutFixed"
        aria-label="置信度"
        :aria-valuetext="`${percent}%`"
        @input="onSlide"
      />
    </label>

    <div class="grid grid-cols-2 gap-2">
      <Button
        class="col-span-2"
        size="sm"
        :variant="session.layoutFixed ? 'default' : 'outline'"
        :aria-pressed="session.layoutFixed"
        :disabled="session.running || !session.active || session.layoutFixed"
        @click="fixLayout"
      >
        <LayoutGrid />
        按游戏布局修正
      </Button>
      <Button
        variant="outline"
        size="sm"
        :disabled="session.running || !session.nonEquipCount"
        @click="session.cleanNonEquip()"
      >
        <Trash2 />
        删除空格（{{ session.nonEquipCount }}）
      </Button>
      <Button variant="ghost" size="sm" :disabled="session.running || !session.active" @click="reset">
        <RotateCcw />
        撤回全部改动
      </Button>
    </div>
  </div>
</template>
