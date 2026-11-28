<script setup lang="ts">
import { computed } from 'vue'
import { Github } from 'lucide-vue-next'
import Kbd from '@/components/ui/Kbd.vue'
import { useModelStore } from '@/stores/model'

const model = useModelStore()
const version = computed(() => model.manifest?.version.slice(0, 8) ?? '—')

const errors = [
  {
    show: '「连不上资源站」「下载没完成（HTTP …）」「下载的文件不完整」',
    fix: '点「重新加载」。反复失败就换一个网络。',
  },
  { show: '「没找到 manifest.json」', fix: '联系维护者。' },
  { show: '「这个浏览器缺少 OffscreenCanvas」', fix: '换新版 Chrome、Edge 或 Safari。' },
  { show: '「这张图片打不开」', fix: '转成 PNG 或 JPG 再放。' },
  { show: '「这张图是 W×H，超过上限」', fix: '只截需要的那一块再放。' },
  {
    show: '清单里少了格，或混进不是装备的格',
    fix: '用没缩放过的原图。桌面可在预测图上右键补检，或切到「补检」拖出缺的那块重新识别。',
  },
  { show: '「改动没能存进这台设备」', fix: '先导出数据集，再清理浏览器存储。' },
]

const review = [
  '导入截图只读图，不跑模型；可一次导入多张，每张一页。',
  '点「检测这一页」得到装备格、非装备格与容器三类框；框可拖动、新建、删改类别。',
  '点「开始分类」，每格给出候选，点一下即改成那件；候选含「空」与「不是装备」。',
  '分类后框锁住。要改框就点「回到检测」，这一轮预标作废，改完重新分类。',
  '框与编队规则不一致时，工具条下面列出：缺了几格、哪个框里格数不对、哪些装备格不在船里、哪一排超过 6 艘。缺的格子在画布上用虚线标出，点列表里的「补这一格」即补上。',
]

const shortcuts = [
  { keys: 'V', text: '选择' },
  { keys: 'D', text: '画框' },
  { keys: 'Del', text: '删除选中框' },
  { keys: 'Ctrl Z', text: '撤销' },
  { keys: 'Ctrl Shift Z', text: '重做（Ctrl Y 同）' },
  { keys: 'Space', text: '临时平移画布' },
]

const layout = [
  { path: 'pages/<页名>.png', text: '原图' },
  { path: 'labels/<页名>.txt', text: '每行 cls cx cy w h，按整页宽高归一化' },
  { path: 'cells/<页名>/<序号>.png', text: '装备格抠图' },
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
    <h1 class="text-[26px] font-semibold tracking-tight">使用说明</h1>

    <section class="mt-8">
      <h2 class="text-[13px] font-semibold">识别</h2>
      <ul class="mt-2 max-w-140 space-y-1.5 text-[13px] leading-relaxed text-fg-2">
        <li>放图：拖进页面、按 <Kbd keys="Ctrl V" /> 粘贴，或点「选择图片」。手机点「选择图片」从相册选。PNG、JPG、WebP。</li>
        <li>不用点开始，图放进来就跑；页面中间显示进度，可以取消。</li>
        <li>一次一张；多张图用标注页导入。</li>
      </ul>
    </section>

    <section class="mt-7">
      <h2 class="text-[13px] font-semibold">改错</h2>
      <ul class="mt-2 max-w-140 space-y-1.5 text-[13px] leading-relaxed text-fg-2">
        <li>点清单里的一行，详情里点候选即改；候选里没有，按名称搜，或按星级筛。</li>
        <li>不是装备点「不是装备」，空槽点「空」。</li>
        <li>点「隐藏这一格」清单里不再列；点「已隐藏 N 格 · 全部显示」恢复。</li>
        <li>按 <Kbd keys="Ctrl Z" /> 撤销，<Kbd keys="Ctrl Shift Z" /> 重做（<Kbd keys="Ctrl Y" /> 同）。</li>
        <li>「保存清单图」把原图、框、编号与名称存成 PNG；手机上这个按钮叫「分享图片」。</li>
      </ul>
    </section>

    <section class="mt-7">
      <h2 class="text-[13px] font-semibold">预测图</h2>
      <ul class="mt-2 max-w-140 space-y-1.5 text-[13px] leading-relaxed text-fg-2">
        <li>右键框：隐藏这一格；右键同一位置：恢复。</li>
        <li>滚轮或双指缩放，拖空白处平移，<Kbd keys="Esc" /> 关详情。</li>
      </ul>
    </section>

    <section class="mt-7">
      <h2 class="text-[13px] font-semibold">首次打开</h2>
      <p class="mt-2 max-w-140 text-[13px] leading-relaxed text-fg-2">
        首次打开要先下载模型与图鉴，之后走浏览器缓存。下载失败点「重新加载」。
      </p>
    </section>

    <section class="mt-7">
      <h2 class="text-[13px] font-semibold">出错怎么办</h2>
      <div class="mt-2 overflow-hidden rounded-xl border border-line">
        <table class="w-full border-collapse text-[13px]">
          <thead class="bg-panel-2/60 text-[12px] text-fg-3">
            <tr>
              <th class="w-[45%] px-3 py-2 text-left font-medium">页面显示</th>
              <th class="px-3 py-2 text-left font-medium">处理</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-line/60 bg-panel/70">
            <tr v-for="e in errors" :key="e.show">
              <td class="px-3 py-2 align-top text-fg-2">{{ e.show }}</td>
              <td class="px-3 py-2 align-top text-fg-3">{{ e.fix }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="mt-10 border-t border-line pt-8">
      <h2 class="text-[13px] font-semibold text-warn">标注页（维护者）</h2>
      <ol class="mt-2 space-y-1.5 text-[13px] leading-relaxed text-fg-2">
        <li v-for="(step, i) in review" :key="step" class="flex gap-2">
          <span class="font-mono text-[11px] text-accent">{{ i + 1 }}</span>
          <span>{{ step }}</span>
        </li>
      </ol>
      <div class="mt-5 grid gap-6 sm:grid-cols-2">
        <section>
          <h3 class="text-[12px] font-medium text-fg-3">按键</h3>
          <div class="mt-2 divide-y divide-line/60 rounded-xl border border-line bg-panel/70">
            <div v-for="s in shortcuts" :key="s.keys" class="flex items-center justify-between px-3.5 py-2">
              <span class="text-[13px] text-fg-2">{{ s.text }}</span>
              <Kbd :keys="s.keys" />
            </div>
          </div>
          <p class="mt-1.5 text-[12px] leading-relaxed text-fg-3">V、D 需指针在画布上；Del 需先选中框。</p>
        </section>

        <section>
          <h3 class="text-[12px] font-medium text-fg-3">导出结构</h3>
          <div class="mt-2 grid gap-2 rounded-xl border border-line bg-panel/70 p-3.5">
            <div v-for="row in layout" :key="row.path">
              <code class="font-mono text-[12px] text-accent">{{ row.path }}</code>
              <p class="mt-0.5 text-[12px] leading-relaxed text-fg-3">{{ row.text }}</p>
            </div>
          </div>
          <p class="mt-1.5 text-[12px] leading-relaxed text-fg-3">
            类别索引 0 为装备格，1 为非装备格，2 为容器。装备格都指定了装备才能导出。
          </p>
        </section>
      </div>
    </section>

    <section class="mt-10 border-t border-line pt-8">
      <h2 class="flex items-center gap-1.5 text-[13px] font-semibold">
        <Github class="size-3.5" />源码与模型
      </h2>
      <p class="mt-2 max-w-140 text-[13px] leading-relaxed text-fg-3">
        网页与模型是两个仓库，都在 GitHub 上公开。用得上就在仓库页面点一下 Star。
      </p>
      <div class="mt-3 grid gap-3 sm:grid-cols-2">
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
    </footer>
  </div>
</template>
