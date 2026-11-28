<script setup lang="ts">
import { computed } from 'vue'
import { Download, Github, Images, MousePointer2, ScanSearch, Sparkles } from 'lucide-vue-next'
import Kbd from '@/components/ui/Kbd.vue'
import { useModelStore } from '@/stores/model'

const model = useModelStore()
const version = computed(() => model.manifest?.version.slice(0, 8) ?? '—')

const steps = [
  {
    icon: ScanSearch,
    title: '放截图',
    body: '拖入、粘贴或选择游戏截图。检测与分类都在本机浏览器完成，图片不会上传。',
  },
  {
    icon: Images,
    title: '看清单',
    body: '每行并排放截图抠图与该格匹配到的图鉴图标，名称与稀有度在右侧。点开条目可以改装备或隐藏这一格。',
  },
  {
    icon: Download,
    title: '发出去',
    body: '把原图、编号与名称合成一张图片。',
  },
]

const review = [
  '导入截图只把图读进来，不跑模型。',
  '第一步定框：点「检测这一页」，得到装备格、非装备格与容器三类框；框可以拖动、新建、删改类别。',
  '第二步核对装备：点「开始分类」，每格给出候选，点一下即改成那件；候选里含「空」与「不是装备」，分类模型的判断就在最前面。',
  '进入第二步后框就锁住了；要改框，点「回到检测」，这一轮的预标结果作废，改完重新开始分类。',
  '框与编队规则不一致时，工具条下面会列出来：缺了几格、哪个框里的格数不对、哪些装备格不在船里、哪一排超过 6 艘。缺的格子在画布上用虚线标出位置，在列表里点一下就会补上这个框。',
]

const mouse = [
  { keys: '左键', text: '选中列表里的框；空白处拖动平移画布' },
  { keys: '右键框', text: '隐藏这个框；再右键同一位置恢复（含被阈值滤掉的框）' },
  { keys: '右键空白', text: '在点击处补检一小块，补上漏掉的框' },
  { keys: '滚轮', text: '以指针为中心缩放' },
  { keys: 'Esc', text: '关闭当前详情或弹层' },
]

const touch = [
  { keys: '双指捏合', text: '缩放画布' },
  { keys: '单指拖空白', text: '平移画布' },
  { keys: '点条目', text: '打开详情，改装备或隐藏这一格' },
]

const shortcuts = [
  { keys: 'V', text: '选择' },
  { keys: 'D', text: '画框' },
  { keys: 'Del', text: '删除选中框' },
  { keys: 'Ctrl Z', text: '撤销' },
  { keys: 'Ctrl Shift Z', text: '重做（Ctrl Y 同）' },
  { keys: 'Space', text: '临时平移画布' },
]

const notes = [
  {
    title: '按舰船分节',
    body: '一艘船上的装备排成一节，节标题写「舰船N」。图中不止一个舰队时（换行即新舰队），节标题连舰队一起写「舰队M · 舰船N」；编号仍然整张图连续。',
  },
  {
    title: '阈值只管显示',
    body: '阈值只决定列表列哪些格，不改识别结果；被滤掉的框仍画在预测图上，右键可以单独显示。',
  },
  {
    title: '「手动」表示人工指定',
    body: '手动改过装备的格子标「手动」，之后不再给出候选。',
  },
  {
    title: '删除可撤销',
    body: '删掉的条目可以撤销（Ctrl Z），重做是 Ctrl Shift Z。',
  },
]

const layout = [
  { path: 'pages/<页名>.png', text: '原图，文件名保持不变' },
  { path: 'labels/<页名>.txt', text: '每行 cls cx cy w h，按整页宽高归一化' },
  { path: 'cells/<页名>/<序号>.png', text: '装备格裁剪' },
  { path: 'cells_gt.json', text: '每张抠图对应哪件装备' },
]

const repos = [
  {
    name: 'zjsnr-equip-find',
    href: 'https://github.com/Lannes4396/zjsnr-equip-find',
    body: '这个网页：识别、标注、数据集导出。',
  },
  {
    name: 'equip-find-model',
    href: 'https://github.com/Lannes4396/equip-find-model',
    body: '模型训练：数据、训练脚本与导出的权重。',
  },
]
</script>

<template>
  <div class="mx-auto h-full max-w-190 overflow-y-auto px-8 py-10">
    <div class="flex items-center gap-2 text-[12px] text-fg-3">
      <Sparkles class="size-3.5 text-accent" />
      全部推理在本机完成
    </div>
    <h1 class="mt-2 text-[26px] font-semibold tracking-tight">使用说明</h1>
    <p class="mt-2 max-w-140 text-[13px] leading-relaxed text-fg-3">
      清单按格子顺序编号，与预测图上的数字对应。清单图可以直接发给别人，对方不需要打开本页。
    </p>

    <section class="mt-10">
      <h2 class="text-[12px] font-medium tracking-[0.08em] text-accent">给使用者</h2>
      <div class="mt-3 grid gap-3 sm:grid-cols-3">
        <div v-for="step in steps" :key="step.title" class="rounded-xl border border-line bg-panel/70 p-4">
          <div class="grid size-8 place-items-center rounded-lg border border-line bg-panel">
            <component :is="step.icon" class="size-4 text-accent" />
          </div>
          <p class="mt-3 text-[13px] font-medium">{{ step.title }}</p>
          <p class="mt-1.5 text-[13px] leading-relaxed text-fg-3">{{ step.body }}</p>
        </div>
      </div>

      <div class="mt-6 grid gap-6 sm:grid-cols-[1fr_1.1fr]">
        <section>
          <h3 class="text-[12px] font-medium tracking-[0.08em] text-fg-3">鼠标</h3>
          <div class="mt-3 divide-y divide-line/60 rounded-xl border border-line bg-panel/70">
            <div v-for="s in mouse" :key="s.keys" class="flex items-center justify-between gap-3 px-3.5 py-2">
              <span class="text-[13px] text-fg-2">{{ s.text }}</span>
              <span class="shrink-0 font-mono text-[11px] text-fg-3">{{ s.keys }}</span>
            </div>
          </div>
        </section>

        <section>
          <h3 class="text-[12px] font-medium tracking-[0.08em] text-fg-3">触屏</h3>
          <div class="mt-3 divide-y divide-line/60 rounded-xl border border-line bg-panel/70">
            <div v-for="s in touch" :key="s.keys" class="flex items-center justify-between gap-3 px-3.5 py-2">
              <span class="text-[13px] text-fg-2">{{ s.text }}</span>
              <span class="shrink-0 font-mono text-[11px] text-fg-3">{{ s.keys }}</span>
            </div>
          </div>
        </section>
      </div>

      <h3 class="mt-6 text-[12px] font-medium tracking-[0.08em] text-fg-3">结果页怎么读</h3>
      <div class="mt-3 grid gap-2 rounded-xl border border-line bg-panel/70 p-3.5 sm:grid-cols-2">
        <div v-for="note in notes" :key="note.title">
          <p class="text-[13px] font-medium text-fg-2">{{ note.title }}</p>
          <p class="mt-0.5 text-[12px] leading-relaxed text-fg-3">{{ note.body }}</p>
        </div>
      </div>
    </section>

    <section class="mt-10 border-t border-line pt-8">
      <h2 class="text-[12px] font-medium tracking-[0.08em] text-warn">给维护者</h2>
      <p class="mt-3 max-w-140 text-[13px] leading-relaxed text-fg-3">
        标注页面向维护者：三类框都可见可编辑，可整文件夹导入，用来检查漏框、多余框与类别错。
      </p>
      <div class="mt-6 grid gap-6 sm:grid-cols-[1fr_1.1fr]">
        <section>
          <h3 class="text-[12px] font-medium tracking-[0.08em] text-fg-3">标注页的两步</h3>
          <ol class="mt-3 space-y-2 rounded-xl border border-line bg-panel/70 p-3.5">
            <li v-for="(step, i) in review" :key="step" class="flex gap-2 text-[13px] leading-relaxed text-fg-2">
              <span class="font-mono text-[11px] text-accent">{{ i + 1 }}</span>
              <span>{{ step }}</span>
            </li>
          </ol>
          <div class="mt-3 divide-y divide-line/60 rounded-xl border border-line bg-panel/70">
            <div v-for="s in shortcuts" :key="s.keys" class="flex items-center justify-between px-3.5 py-2">
              <span class="text-[13px] text-fg-2">{{ s.text }}</span>
              <Kbd :keys="s.keys" />
            </div>
          </div>
          <p class="mt-2 text-[12px] leading-relaxed text-fg-3">
            V、D、R 需指针在画布上；Del 需先选中框。
          </p>
        </section>

        <section>
          <h3 class="flex items-center gap-1.5 text-[12px] font-medium tracking-[0.08em] text-fg-3">
            <MousePointer2 class="size-3.5" />测试集导出结构
          </h3>
          <div class="mt-3 grid gap-2 rounded-xl border border-line bg-panel/70 p-3.5">
            <div v-for="row in layout" :key="row.path">
              <code class="font-mono text-[12px] text-accent">{{ row.path }}</code>
              <p class="mt-0.5 text-[12px] leading-relaxed text-fg-3">{{ row.text }}</p>
            </div>
          </div>
          <p class="mt-2 text-[12px] leading-relaxed text-fg-3">
            类别索引 0 为装备格，1 为非装备格，2 为容器。一个包里同时有这两组：pages 与 labels 训练检测模型，cells 与 cells_gt.json 训练匹配模型。装备格都指定了装备才能导出。
          </p>
        </section>
      </div>
    </section>

    <section class="mt-10 border-t border-line pt-8">
      <h2 class="flex items-center gap-1.5 text-[12px] font-medium tracking-[0.08em] text-fg-3">
        <Github class="size-3.5" />源码与模型
      </h2>
      <p class="mt-3 max-w-140 text-[13px] leading-relaxed text-fg-3">
        网页与模型是两个仓库，都在 GitHub 上公开。用得上就在仓库页面点一下 Star。
      </p>
      <div class="mt-4 grid gap-3 sm:grid-cols-2">
        <a
          v-for="repo in repos"
          :key="repo.name"
          :href="repo.href"
          target="_blank"
          rel="noreferrer"
          class="rounded-xl border border-line bg-panel/70 p-3.5 transition-colors hover:border-accent/40 hover:bg-panel coarse:min-h-14"
        >
          <p class="font-mono text-[12px] text-accent">{{ repo.name }}</p>
          <p class="mt-1 text-[12px] leading-relaxed text-fg-3">{{ repo.body }}</p>
        </a>
      </div>
    </section>

    <footer class="mt-10 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line pt-4 text-[11px] text-fg-3">
      <span>模型版本 {{ version }}</span>
      <span class="text-fg-3/40">·</span>
      <span>图鉴 {{ model.equip.length }} 件</span>
      <span class="text-fg-3/40">·</span>
      <span>识别与分类均在浏览器本地完成</span>
    </footer>
  </div>
</template>
