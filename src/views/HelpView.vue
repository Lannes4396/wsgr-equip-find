<script setup lang="ts">
import { Download, MousePointer2, ScanSearch, Sparkles } from 'lucide-vue-next'
import Kbd from '@/components/ui/Kbd.vue'

const steps = [
  {
    icon: ScanSearch,
    title: '识别',
    body: '拖入或粘贴游戏截图，模型会在本机浏览器里切块检测装备格，再把每一格匹配到图鉴。不上传任何图片。',
  },
  {
    icon: MousePointer2,
    title: '复核',
    body: '拖动、缩放或新建框；改类别；从候选里挑装备。支持多页、撤销重做与选区局部重检。',
  },
  {
    icon: Download,
    title: '导出',
    body: '导出训练用的测试集 zip：原图、检测标注、每格裁剪与分类真值，读取端可直接消费。',
  },
]

const shortcuts = [
  { keys: 'V', text: '选择' },
  { keys: 'D', text: '画框' },
  { keys: 'R', text: '选区重检' },
  { keys: 'Del', text: '删除选中框' },
  { keys: 'Ctrl Z', text: '撤销' },
  { keys: 'Ctrl Y', text: '重做' },
  { keys: 'Space', text: '临时平移画布' },
  { keys: '滚轮', text: '以指针为中心缩放' },
]

const layout = [
  { path: 'pages/<页名>.png', text: '原图，文件名保持不变' },
  { path: 'labels/<页名>.txt', text: '每行 cls cx cy w h，按整页宽高归一化' },
  { path: 'cells/<页名>/<序号>.png', text: '装备格裁剪，供分类评估' },
  { path: 'cells_gt.json', text: '裁剪与图鉴行的对应关系' },
]
</script>

<template>
  <div class="mx-auto h-full max-w-190 overflow-y-auto px-8 py-10">
    <div class="flex items-center gap-2 text-[12px] text-fg-3">
      <Sparkles class="size-3.5 text-accent" />
      全部推理在本机完成
    </div>
    <h1 class="mt-2 text-[26px] font-semibold tracking-tight">装备识别与测试集标注</h1>
    <p class="mt-2 max-w-140 text-[13.5px] leading-relaxed text-fg-3">
      把游戏截图里的装备格识别出来、匹配到图鉴名称，并把结果整理成训练侧可直接读取的测试集。
    </p>

    <div class="mt-8 grid gap-3 sm:grid-cols-3">
      <div v-for="step in steps" :key="step.title" class="rounded-xl border border-line bg-panel/50 p-4">
        <div class="grid size-8 place-items-center rounded-lg border border-line bg-panel">
          <component :is="step.icon" class="size-4 text-accent" />
        </div>
        <p class="mt-3 text-[13px] font-medium">{{ step.title }}</p>
        <p class="mt-1.5 text-[12.5px] leading-relaxed text-fg-3">{{ step.body }}</p>
      </div>
    </div>

    <div class="mt-8 grid gap-6 sm:grid-cols-[1fr_1.1fr]">
      <section>
        <h2 class="text-[12px] font-medium tracking-[0.08em] text-fg-3">快捷键</h2>
        <div class="mt-3 divide-y divide-line/60 rounded-xl border border-line bg-panel/40">
          <div v-for="s in shortcuts" :key="s.keys" class="flex items-center justify-between px-3.5 py-2">
            <span class="text-[12.5px] text-fg-2">{{ s.text }}</span>
            <Kbd :keys="s.keys" />
          </div>
        </div>
      </section>

      <section>
        <h2 class="text-[12px] font-medium tracking-[0.08em] text-fg-3">导出结构</h2>
        <div class="mt-3 space-y-2 rounded-xl border border-line bg-panel/40 p-3.5">
          <div v-for="row in layout" :key="row.path">
            <code class="font-mono text-[12px] text-accent">{{ row.path }}</code>
            <p class="mt-0.5 text-[11.5px] leading-relaxed text-fg-3">{{ row.text }}</p>
          </div>
          <p class="border-t border-line/60 pt-2 text-[11.5px] leading-relaxed text-fg-3">
            类别索引 0 为装备格，1 为非装备格，2 为容器；只有装备格会写入分类真值。
          </p>
        </div>
      </section>
    </div>
  </div>
</template>
