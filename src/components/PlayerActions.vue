<script setup lang="ts">
import { Download, ImagePlus, Images, LayoutGrid, RotateCcw, Trash2, X } from 'lucide-vue-next'
import { useSessionStore } from '@/stores/session'
import Button from '@/components/ui/Button.vue'

const props = defineProps<{
  bitmap: ImageBitmap | null
  single: boolean
  compact?: boolean
}>()

const emit = defineEmits<{
  open: []
  all: []
  save: []
}>()

const session = useSessionStore()

const REPO = 'https://github.com/Lannes4396/zjsnr-equip-find'
const MODEL_REPO = 'https://github.com/Lannes4396/equip-find-model'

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
  <div class="flex flex-col gap-2.5 p-3">
    <div class="flex flex-wrap gap-2">
      <Button variant="default" size="sm" @click="emit('open')">
        <ImagePlus />
        打开图片
      </Button>
      <Button v-if="session.active" variant="outline" size="sm" @click="session.closeImage()">
        <X />
        关闭图片
      </Button>
      <Button v-if="props.single" variant="outline" size="sm" @click="emit('all')">
        <Images />
        全部结果
      </Button>
    </div>

    <label class="block">
      <span class="flex items-baseline justify-between text-[12px] text-fg-2">
        置信度
        <span class="font-mono tabular-nums text-fg-2">{{ Math.round(session.threshold * 100) }}%</span>
      </span>
      <input
        type="range"
        min="0.05"
        max="1"
        step="0.01"
        class="mt-1 w-full accent-accent"
        :value="session.threshold"
        aria-label="置信度"`n        :aria-valuetext="`${Math.round(session.threshold * 100)}%`"
        @input="onSlide"
      />
    </label>

    <div class="flex flex-wrap gap-2">
      <Button variant="secondary" size="sm" :disabled="!props.bitmap" @click="emit('save')">
        <Download />
        保存结果
      </Button>
      <Button
        v-if="session.nonEquipCount"
        variant="outline"
        size="sm"
        :disabled="session.running"
        @click="session.cleanNonEquip()"
      >
        <Trash2 />
        清理非装备项（{{ session.nonEquipCount }}）
      </Button>
      <Button variant="outline" size="sm" :disabled="session.running || !session.active" @click="fixLayout">
        <LayoutGrid />
        按游戏布局修正
      </Button>
      <Button variant="ghost" size="sm" :disabled="session.running || !session.active" @click="reset">
        <RotateCcw />
        重置编辑
      </Button>
    </div>

    <template v-if="!props.compact">
      <p class="text-[12px] leading-relaxed text-fg-3">
        点截图里的船选中四格，点某一格看这一格；点列表里那一格的图鉴图，可以换成别的装备。空白处拖出一个矩形就是加一件自定义装备，选中后按 Delete 删掉。拖动置信度只影响列出哪些格子，不改检测结果。
      </p>
      <div class="flex flex-wrap gap-x-3 gap-y-1 text-[12px] text-fg-3">
        <a class="underline decoration-line-2 underline-offset-2 hover:text-fg-2" :href="REPO" target="_blank" rel="noopener">
          网页仓库
        </a>
        <a class="underline decoration-line-2 underline-offset-2 hover:text-fg-2" :href="MODEL_REPO" target="_blank" rel="noopener">
          模型仓库
        </a>
      </div>
    </template>
  </div>
</template>
