<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowRight, ImagePlus, Maximize, Minus, Plus, RotateCcw, Upload } from 'lucide-vue-next'
import CropThumb from '@/components/CropThumb.vue'
import ImageStage from '@/components/ImageStage.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Kbd from '@/components/ui/Kbd.vue'
import Tip from '@/components/ui/Tip.vue'
import { usePageBitmap } from '@/composables/pageBitmap'
import { useToast } from '@/lib/toast'
import { useModelStore } from '@/stores/model'
import { useSessionStore } from '@/stores/session'

const session = useSessionStore()
const model = useModelStore()
const toast = useToast()
const router = useRouter()

const bitmap = usePageBitmap(computed(() => session.file))
const stage = ref<InstanceType<typeof ImageStage> | null>(null)
const input = ref<HTMLInputElement | null>(null)
const dragging = ref(false)
const zoom = ref(1)
const cursor = ref<{ x: number; y: number } | null>(null)

const COLORS = ['#7cc4ff', '#93a0b4', '#c1a0ff']

const classNames = computed(() => {
  const names = model.manifest?.detect?.names
  if (!names) return ['装备格', '非装备格', '容器']
  return Object.keys(names)
    .sort((a, b) => Number(a) - Number(b))
    .map((k) => names[k])
})

const counts = computed(() => classNames.value.map((_, cls) => session.boxes.filter((b) => b.box.cls === cls).length))

const named = computed(() => session.boxes.filter((b) => b.box.cls === 0 && b.cell))

const stageText = computed(() => (session.stage === 'assets' ? '加载模型' : session.stage === 'detect' ? '检测与识别' : '处理中'))
const zoomPct = computed(() => Math.round(zoom.value * 100))

async function start(file: File): Promise<void> {
  if (!file.type.startsWith('image/')) {
    toast.error('不是图片文件')
    return
  }
  await session.run(file)
  if (session.error) toast.error(session.error)
  else if (session.active) toast.ok(`识别完成，共 ${session.boxes.length} 个框`)
}

async function onFile(ev: Event): Promise<void> {
  const file = (ev.target as HTMLInputElement).files?.[0]
  ;(ev.target as HTMLInputElement).value = ''
  if (file) await start(file)
}

async function onDrop(ev: DragEvent): Promise<void> {
  dragging.value = false
  const file = ev.dataTransfer?.files?.[0]
  if (file) await start(file)
}

function onPaste(ev: ClipboardEvent): void {
  const item = [...(ev.clipboardData?.items ?? [])].find((i) => i.type.startsWith('image/'))
  const file = item?.getAsFile()
  if (file) void start(file)
}

async function rerunPage(): Promise<void> {
  if (!session.file) return
  await session.run(session.file)
}

function select(id: number): void {
  session.selected = session.selected === id ? null : id
}

onMounted(() => window.addEventListener('paste', onPaste))
onBeforeUnmount(() => window.removeEventListener('paste', onPaste))
</script>

<template>
  <div
    class="relative h-full"
    @dragover.prevent="dragging = true"
    @dragleave.self="dragging = false"
    @drop.prevent="onDrop"
  >
    <input ref="input" type="file" accept="image/*" class="hidden" @change="onFile" />

    <div v-if="!session.active" class="grid h-full place-items-center p-8">
      <div class="w-full max-w-130 text-center">
        <div
          class="mx-auto grid size-16 place-items-center rounded-2xl border border-line bg-panel shadow-[0_24px_60px_-24px_rgb(124_196_255/0.45)]"
        >
          <ImagePlus class="size-7 text-accent" />
        </div>
        <h1 class="mt-6 text-[22px] font-semibold tracking-tight">把截图拖进来</h1>
        <p class="mx-auto mt-2 max-w-95 text-[13.5px] leading-relaxed text-fg-3">
          识别装备格并匹配图鉴名称。全部推理在本机浏览器完成，图片不会上传。
        </p>
        <div class="mt-6 flex items-center justify-center gap-3">
          <Button variant="default" @click="input?.click()"><Upload />选择图片</Button>
          <span class="text-[12px] text-fg-3">或按 <Kbd keys="Ctrl V" /> 粘贴</span>
        </div>
        <div class="mt-8 flex items-center justify-center gap-3 text-[12px] text-fg-3">
          <span>PNG · JPG · WebP</span>
          <span class="size-1 rounded-full bg-line-2" />
          <span>支持多页，逐张复核</span>
          <span class="size-1 rounded-full bg-line-2" />
          <span>{{ model.equip.length }} 件装备</span>
        </div>
      </div>
    </div>

    <div v-else class="grid h-full grid-cols-[minmax(0,1fr)_340px]">
      <div class="relative min-w-0 overflow-hidden">
        <ImageStage
          ref="stage"
          v-model:selected="session.selected"
          :bitmap="bitmap"
          :boxes="session.boxes"
          :colors="COLORS"
          mode="view"
          @zoom="zoom = $event"
          @cursor="cursor = $event"
        />

        <div class="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-3">
          <div class="pointer-events-auto flex items-center gap-1 rounded-lg border border-line bg-panel/85 p-1 shadow-lg shadow-black/30 backdrop-blur">
            <Tip text="适应窗口">
              <Button variant="ghost" size="icon-xs" @click="stage?.fit()"><Maximize /></Button>
            </Tip>
            <span class="mx-0.5 h-4 w-px bg-line" />
            <Tip text="缩小">
              <Button variant="ghost" size="icon-xs" @click="stage?.zoomOut()"><Minus /></Button>
            </Tip>
            <span class="w-10 text-center font-mono text-[11px] text-fg-3">{{ zoomPct }}%</span>
            <Tip text="放大">
              <Button variant="ghost" size="icon-xs" @click="stage?.zoomIn()"><Plus /></Button>
            </Tip>
          </div>

          <div class="pointer-events-auto flex items-center gap-2">
            <span class="max-w-55 truncate rounded-lg border border-line bg-panel/85 px-2.5 py-1.5 text-[12px] text-fg-3 backdrop-blur">
              {{ session.file?.name }}
            </span>
            <Tip text="换一张图片">
              <Button variant="secondary" size="icon-sm" @click="input?.click()"><Upload /></Button>
            </Tip>
          </div>
        </div>

        <div class="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between p-3">
          <div class="flex items-center gap-3 rounded-lg border border-line bg-panel/85 px-2.5 py-1.5 text-[11.5px] backdrop-blur">
            <span v-for="(name, cls) in classNames" :key="cls" class="flex items-center gap-1.5 text-fg-3">
              <span class="size-1.5 rounded-full" :style="{ background: COLORS[cls] }" />
              {{ name }}
              <span class="font-mono text-fg-2">{{ counts[cls] }}</span>
            </span>
          </div>
          <span v-if="cursor" class="rounded-md bg-panel/85 px-2 py-1 font-mono text-[11px] text-fg-3 backdrop-blur">
            {{ cursor.x }}, {{ cursor.y }}
          </span>
        </div>

        <div
          v-if="session.running"
          class="absolute inset-0 grid place-items-center bg-bg/55 backdrop-blur-[2px]"
        >
          <div class="flex items-center gap-3 rounded-xl border border-line bg-panel/95 px-4 py-3 shadow-2xl shadow-black/50">
            <span class="size-4 animate-spin rounded-full border-2 border-line-2 border-t-accent" />
            <span class="text-[13px] text-fg-2">{{ stageText }}…</span>
          </div>
        </div>
      </div>

      <aside class="flex min-h-0 flex-col border-l border-line bg-panel/40">
        <div class="flex h-11 shrink-0 items-center gap-2 border-b border-line px-4">
          <span class="text-[12px] font-medium tracking-[0.08em] text-fg-3">识别结果</span>
          <Badge variant="accent">{{ session.boxes.length }}</Badge>
          <span class="ml-auto font-mono text-[11px] text-fg-3">{{ session.width }}×{{ session.height }}</span>
        </div>

        <div class="shrink-0 space-y-2.5 border-b border-line px-4 py-3">
          <label class="flex items-center gap-3 text-[12px] text-fg-3">
            <span class="w-12 shrink-0">置信度</span>
            <input v-model.number="session.conf" type="range" min="0.05" max="0.95" step="0.05" class="min-w-0 flex-1" />
            <span class="w-8 text-right font-mono text-fg-2">{{ session.conf.toFixed(2) }}</span>
          </label>
          <label class="flex items-center gap-3 text-[12px] text-fg-3">
            <span class="w-12 shrink-0">IoU</span>
            <input v-model.number="session.iou" type="range" min="0.1" max="0.9" step="0.05" class="min-w-0 flex-1" />
            <span class="w-8 text-right font-mono text-fg-2">{{ session.iou.toFixed(2) }}</span>
          </label>
          <Button variant="outline" size="sm" class="w-full" :disabled="session.running" @click="rerunPage">
            <RotateCcw />按当前参数重跑
          </Button>
        </div>

        <div class="min-h-0 flex-1 overflow-y-auto">
          <button
            v-for="(item, i) in session.boxes"
            :key="item.id"
            class="flex w-full items-center gap-2.5 border-b border-line/60 px-3 py-2 text-left transition-colors hover:bg-panel-2/60"
            :class="item.id === session.selected && 'bg-panel-2/80'"
            @click="select(item.id)"
          >
            <span class="w-4 shrink-0 text-right font-mono text-[11px] text-fg-3">{{ i + 1 }}</span>
            <span class="size-1.5 shrink-0 rounded-full" :style="{ background: COLORS[item.box.cls] }" />
            <CropThumb v-if="item.box.cls === 0" :bitmap="bitmap" :box="item.box" :height="26" class="shrink-0" />
            <span class="min-w-0 flex-1 truncate text-[12.5px]" :class="item.cell ? 'text-fg' : 'text-fg-3'">
              {{ item.box.cls === 0 ? (item.cell?.name ?? '未匹配') : classNames[item.box.cls] }}
            </span>
            <span v-if="item.cell" class="shrink-0 font-mono text-[11px] text-fg-3">{{ item.cell.score.toFixed(2) }}</span>
          </button>

          <p v-if="!session.boxes.length" class="px-4 py-8 text-center text-[12.5px] text-fg-3">
            没有检测到目标，可以降低置信度后重跑。
          </p>
        </div>

        <div class="shrink-0 border-t border-line p-3">
          <Button variant="default" class="w-full" @click="router.push('/review')">
            去复核与标注<ArrowRight />
          </Button>
          <p class="mt-2 text-center text-[11px] text-fg-3">
            已匹配 <span class="font-mono text-fg-2">{{ named.length }}</span> / {{ counts[0] }} 个装备格
          </p>
        </div>
      </aside>
    </div>

    <div
      v-if="dragging"
      class="pointer-events-none absolute inset-0 z-20 grid place-items-center bg-bg/70 backdrop-blur-sm"
    >
      <div class="rounded-2xl border-2 border-dashed border-accent/50 px-10 py-8 text-center">
        <Upload class="mx-auto size-6 text-accent" />
        <p class="mt-3 text-[13.5px] text-fg-2">松开即可识别</p>
      </div>
    </div>
  </div>
</template>
