<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  Download,
  ImagePlus,
  ListOrdered,
  Maximize,
  Minus,
  Plus,
  Redo2,
  Share2,
  ShieldCheck,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-vue-next'
import CropThumb from '@/components/CropThumb.vue'
import EquipIcon from '@/components/EquipIcon.vue'
import ExampleShot from '@/components/ExampleShot.vue'
import ImageStage from '@/components/ImageStage.vue'
import ResultDetail from '@/components/ResultDetail.vue'
import Button from '@/components/ui/Button.vue'
import Kbd from '@/components/ui/Kbd.vue'
import Segmented from '@/components/ui/Segmented.vue'
import Tip from '@/components/ui/Tip.vue'
import { usePageBitmap } from '@/composables/pageBitmap'
import { useShare } from '@/composables/share'
import { useToast } from '@/lib/toast'
import type { Box } from '@/core/types'
import { shipClusters } from '@/core/ships'
import { useModelStore } from '@/stores/model'
import { useSessionStore } from '@/stores/session'

const session = useSessionStore()
const model = useModelStore()
const toast = useToast()
const router = useRouter()

const bitmap = usePageBitmap(computed(() => session.file))
const share = useShare(bitmap)

const stage = ref<InstanceType<typeof ImageStage> | null>(null)
const input = ref<HTMLInputElement | null>(null)
const dragging = ref(false)
const zoom = ref(1)
const mode = ref<string>('view')
const stageOpen = ref(false)
const stageMode = computed(() => (mode.value === 'draw' ? 'draw' : 'view') as 'view' | 'draw')
const MODES = [
  { value: 'view', label: '查看' },
  { value: 'draw', label: '补检' },
]
/** 手画框要精确拖拽，手指点的设备不提供这一项。 */
const coarse = ref(typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches)

const equipCount = computed(() => session.visible.filter((b) => b.box.cls === 0).length)

const labels = computed(() => {
  const map = new Map<number, { fleet: number; ship: number }>()
  shipClusters(session.boxes.map((b) => b.box)).forEach((cluster) => {
    cluster.boxes.forEach((i) => {
      const box = session.boxes[i]
      if (box) map.set(box.id, { fleet: cluster.fleet + 1, ship: cluster.ship + 1 })
    })
  })
  return map
})

const rows = computed(() =>
  session.visible.map((item, i) => ({
    item,
    n: i + 1,
    label: labels.value.get(item.id) ?? { fleet: 1, ship: 1 },
  })),
)

const multiFleet = computed(() => new Set(rows.value.map((row) => row.label.fleet)).size > 1)
const multiShip = computed(() => new Set(rows.value.map((row) => `${row.label.fleet}-${row.label.ship}`)).size > 1)

// 每艘船一节；图中不止一艘船时写节标题，不止一个舰队时连舰队序号一起写
const sections = computed(() => {
  const list: { key: string; title: string | null; rows: typeof rows.value }[] = []
  for (const row of rows.value) {
    const key = `${row.label.fleet}-${row.label.ship}`
    const last = list[list.length - 1]
    if (last && last.key === key) {
      last.rows.push(row)
      continue
    }
    const ship = `舰船${row.label.ship}`
    const title = multiShip.value
      ? multiFleet.value
        ? `舰队${row.label.fleet} · ${ship}`
        : ship
      : multiFleet.value
        ? `舰队${row.label.fleet}`
        : null
    list.push({ key, title, rows: [row] })
  }
  return list
})

// 画布画全部认出来的格子（阈值只管列表），编号沿用列表里的序号，没进列表的不标号
const stageItems = computed(() => {
  const no = new Map(rows.value.map((row) => [row.item.id, row.n]))
  return session.stageBoxes.map((item) => ({ ...item, n: no.get(item.id) ?? 0 }))
})
const namedCount = computed(
  () => session.visible.filter((b) => b.box.cls === 0 && b.cell?.name).length,
)

function stars(index?: number | null): string {
  const equip = index == null ? null : (model.byIndex.get(index) ?? null)
  return equip ? '★'.repeat(equip.rarity) : ''
}
const zoomPct = computed(() => Math.round(zoom.value * 100))
const hiddenCount = computed(() => session.boxes.filter((b) => b.hidden).length)
const hasDisabledVisible = computed(() => session.visible.some((b) => b.box.cls === 1))
const progressPct = computed(() => Math.round(model.progress * 100))
const selectedItem = computed(() => session.visible.find((b) => b.id === session.selected) ?? null)
const modelMb = computed(() => (model.totalBytes ? Math.round(model.totalBytes / 2 ** 20) : null))
const errorText = computed(() => session.error ?? model.error ?? null)

const emptyHint = computed(() => {
  const manual = coarse.value ? '右键点可疑位置可强制显示低分框。' : '右键点可疑位置可强制显示低分框，或切到「补检」手动画框。'
  if (!session.boxes.length) return { lead: '这张图里没有找到装备格。', tail: manual }
  if (session.boxes.every((b) => b.hidden))
    return { lead: `这 ${session.boxes.length} 个框都被隐藏了。`, tail: '点上面的「全部显示」即可恢复。' }
  return {
    lead: `这 ${session.boxes.length} 个框都没到显示阈值。`,
    tail: '它们仍画在预测图上；把阈值调低即可在列表里看到。',
  }
})

const announce = computed(() => {
  if (errorText.value) return ''
  if (session.running) return '正在识别这张截图'
  if (!session.active) return ''
  const total = session.visible.filter((b) => b.box.cls === 0).length
  if (total) return `识别完成，共 ${namedCount.value} 件装备`
  return session.boxes.length ? `识别完成，${emptyHint.value.lead}` : '识别完成，没有找到装备格'
})

function clearError(): void {
  session.error = null
  if (model.error) model.error = null
}

const selectedIndex = computed(() => session.visible.findIndex((b) => b.id === session.selected) + 1)

function applyPick(index: number): void {
  if (selectedItem.value) session.setEquip(selectedItem.value.id, index)
}

function applyDisable(): void {
  if (selectedItem.value) session.setDisabled(selectedItem.value.id)
}

function applyHide(): void {
  if (selectedItem.value) session.hide(selectedItem.value.id)
}

const busyText = computed(() => {
  if (session.stage === 'assets') return '准备识别'
  if (session.progress?.phase === 'classify') return '比对图鉴'
  if (session.stage === 'detect') return '分析截图'
  return '处理中'
})

const busyNote = computed(() => {
  if (session.stage === 'assets') return `正在下载，首次需要一次，已完成 ${progressPct.value}%`
  const p = session.progress
  if (p?.phase === 'detect') return `已分析 ${Math.round((p.done / Math.max(p.total, 1)) * 100)}%`
  if (p?.phase === 'classify') return `已比对 ${p.done} / ${p.total} 个装备格`
  return '先找出装备格，再逐格比对图鉴'
})

async function start(file: File): Promise<void> {
  if (!file.type.startsWith('image/')) {
    toast.error('这个文件不是图片')
    return
  }
  if (session.running) {
    toast.info('正在识别，等这张处理完再换')
    return
  }
  if (file.size > 20 * 1024 * 1024) toast.info('图片比较大，识别会慢一些')
  await session.run(file, null, false, true)
}

async function onFile(ev: Event): Promise<void> {
  const el = ev.target as HTMLInputElement
  const file = el.files?.[0]
  el.value = ''
  if (file) await start(file)
}

async function onDrop(ev: DragEvent): Promise<void> {
  dragging.value = false
  const files = [...(ev.dataTransfer?.files ?? [])]
  if (files.length > 1) toast.info(`一次看一张，先用「${files[0].name}」`)
  const file = files[0]
  if (file) await start(file)
  else toast.error('没有读到文件，请重新选择')
}

function onPaste(ev: ClipboardEvent): void {
  const item = [...(ev.clipboardData?.items ?? [])].find((i) => i.type.startsWith('image/'))
  const file = item?.getAsFile()
  if (file) void start(file)
}

function onKey(ev: KeyboardEvent): void {
  const el = ev.target as HTMLElement | null
  const tag = el?.tagName
  const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el?.isContentEditable === true
  if (!typing && (ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') {
    ev.preventDefault()
    if (ev.shiftKey) session.redo()
    else session.undo()
    return
  }
  if (!typing && (ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'y') {
    ev.preventDefault()
    session.redo()
    return
  }
  if (ev.key !== 'Escape' || session.selected === null) return
  if (typing) return
  session.selected = null
}

function select(id: number): void {
  session.selected = session.selected === id ? null : id
}

watch(
  () => session.selected,
  (id) => {
    if (id === null) return
    void nextTick(() => {
      document.querySelector(`[data-box="${id}"]`)?.scrollIntoView({ block: 'nearest' })
    })
  },
)

function remove(id: number): void {
  const viaKeyboard = (document.activeElement as HTMLElement | null)?.matches(':focus-visible') ?? false
  const index = rows.value.findIndex((row) => row.item.id === id)
  session.removeBox(id)
  if (!viaKeyboard) return
  void nextTick(() => {
    const next = rows.value[Math.min(index, rows.value.length - 1)]
    const target = next
      ? document.querySelector<HTMLButtonElement>(`[data-box="${next.item.id}"] > button:not([aria-label])`)
      : document.querySelector<HTMLButtonElement>('button[aria-label="换一张图"]')
    target?.focus()
  })
}

async function onContext(p: { x: number; y: number }): Promise<void> {
  const result = session.contextAction(p.x, p.y)
  if (result === 'hidden') {
    toast.info('已隐藏这个框，右键同一位置可以恢复')
    return
  }
  if (result === 'shown') return
  const n = await session.localDetect(p.x, p.y)
  if (n === 0) {
    mode.value = 'draw'
    toast.info('这里没找到装备，已切到「补检」，拖出一块区域重试')
  }
}

async function onDraw(box: Box): Promise<void> {
  mode.value = 'view'
  if (!session.file) return
  const n = await session.run(session.file, box, true)
  if (n === 0) toast.info('这块区域没有识别到装备')
}

const sheetClose = ref<HTMLButtonElement | null>(null)
let sheetReturnTo: HTMLElement | null = null

function narrowScreen(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(max-width: 767px) and (min-height: 521px)').matches
}

watch(
  () => session.selected,
  (id) => {
    if (id !== null) {
      if (!narrowScreen()) return
      const active = document.activeElement
      sheetReturnTo = active instanceof HTMLElement ? active : null
      void nextTick(() => sheetClose.value?.focus())
      return
    }
    const target = sheetReturnTo
    sheetReturnTo = null
    if (target?.isConnected) void nextTick(() => target.focus())
  },
)

onMounted(() => {
  window.addEventListener('paste', onPaste)
  window.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  window.removeEventListener('paste', onPaste)
  window.removeEventListener('keydown', onKey)
})
</script>

<template>
  <div
    class="relative h-full"
    @dragover.prevent="dragging = true"
    @dragleave.self="dragging = false"
    @drop.prevent="onDrop"
  >
    <input ref="input" type="file" accept="image/*" class="hidden" @change="onFile" />
    <p class="sr-only" role="status" aria-live="polite">{{ announce }}</p>

    <div
      v-if="errorText || session.storageWarning"
      class="absolute inset-x-0 top-0 z-20 mx-auto flex max-w-2xl flex-col gap-1"
    >
      <div
        v-if="errorText"
        role="alert"
        class="flex items-start gap-2.5 rounded-xl border border-danger/35 bg-panel px-3.5 py-2.5 shadow-float"
      >
        <AlertTriangle class="mt-0.5 size-4 shrink-0 text-danger" />
        <p class="min-w-0 flex-1 text-[13px] leading-relaxed text-danger">{{ errorText }}</p>
        <button class="inline-flex shrink-0 items-center rounded-md px-1.5 py-0.5 text-[12px] text-danger hover:bg-danger/10 coarse:min-h-8" aria-label="关闭错误提示" @click="clearError">
          关闭
        </button>
      </div>

      <div
        v-if="session.storageWarning"
        role="alert"
        class="flex items-start gap-2.5 rounded-xl border border-warn/35 bg-panel px-3.5 py-2.5 shadow-float"
      >
        <AlertTriangle class="mt-0.5 size-4 shrink-0 text-warn" />
        <p class="min-w-0 flex-1 text-[13px] leading-relaxed text-fg-2">{{ session.storageWarning }}</p>
      </div>
    </div>

    <div
      v-if="session.running"
      class="absolute inset-0 z-30 grid place-items-center bg-bg/60 backdrop-blur-[2px]"
    >
      <div class="flex items-center gap-3 rounded-xl border border-line bg-panel px-5 py-4 shadow-overlay">
        <span class="size-4 animate-spin rounded-full border-2 border-line-2 border-t-accent" />
        <div>
          <p class="text-[13px] font-medium">{{ busyText }}</p>
          <p class="mt-0.5 text-[12px] text-fg-3">{{ busyNote }}</p>
        </div>
        <Button variant="ghost" size="sm" class="ml-3" @click="session.cancel()">取消</Button>
      </div>
    </div>

    <div v-if="!session.active" class="relative h-full">
      <div class="pointer-events-none absolute inset-0 overflow-hidden">
        <div class="absolute -top-32 right-[-10%] size-[520px] rounded-full bg-accent/8 blur-3xl" />
        <div class="absolute bottom-[-20%] left-[-8%] size-[420px] rounded-full bg-cls2/6 blur-3xl" />
      </div>

      <div class="relative h-full overflow-y-auto">
        <div class="mx-auto flex min-h-full max-w-3xl flex-col items-center justify-center px-8 py-10">
        <span class="text-[11px] font-medium tracking-[0.24em] text-fg-3">WSGR 装备识别</span>
        <h1 class="mt-4 text-center text-[34px] font-semibold leading-tight tracking-tight">装备清单识别</h1>
        <p class="mt-3 max-w-lg text-center text-[15px] leading-relaxed text-fg-2">
          按格子顺序编号，列出每格装备名。截图不上传。
        </p>

        <button
          class="group mt-8 w-full rounded-2xl border-2 border-dashed border-line-2 bg-panel/85 px-5 py-10 text-center transition hover:-translate-y-0.5 hover:border-accent/55 hover:bg-panel hover:shadow-drop sm:px-10 sm:py-12"
          @click="input?.click()"
        >
          <ExampleShot :width="208" class="mx-auto max-w-full transition-transform duration-200 group-hover:scale-[1.03]" />
          <span class="mt-3 block text-[12px] text-fg-3">支持编队界面的截图</span>
          <span class="mt-4 flex items-center justify-center gap-2 text-[15px] font-medium">
            <ImagePlus class="size-4 text-accent" />拖入截图，或点击选择
          </span>
          <span class="mt-1.5 block text-[13px] text-fg-3">PNG、JPG、WebP</span>
          <span class="mt-1 block text-[12px] text-fg-3">
            {{ modelMb ? `首次打开需要下载约 ${modelMb} MB，之后从缓存读取` : '首次打开需要下载模型与图鉴，之后从缓存读取' }}
          </span>
        </button>

        <div class="mt-5 flex items-center gap-3 text-[13px] text-fg-3">
          <Button variant="secondary" size="sm" @click="input?.click()"><Upload />选择图片</Button>
          <span class="coarse:hidden">也可以按 <Kbd keys="Ctrl V" /> 粘贴</span>
        </div>

        <div class="mt-8 grid w-full grid-cols-1 gap-3 sm:mt-12 sm:grid-cols-3">
          <div class="rounded-xl border border-line bg-panel/70 px-4 py-3.5">
            <ShieldCheck class="size-4 text-accent" />
            <p class="mt-2 text-[13px] font-medium">不上传截图</p>
            <p class="mt-0.5 text-[12px] leading-relaxed text-fg-3">识别在这台设备上完成，图片不出本机</p>
          </div>
          <div class="rounded-xl border border-line bg-panel/70 px-4 py-3.5">
            <ListOrdered class="size-4 text-accent" />
            <p class="mt-2 text-[13px] font-medium">按格子编号</p>
            <p class="mt-0.5 text-[12px] leading-relaxed text-fg-3">与游戏内的格子顺序一致</p>
          </div>
          <div class="rounded-xl border border-line bg-panel/70 px-4 py-3.5">
            <Share2 class="size-4 text-accent" />
            <p class="mt-2 text-[13px] font-medium">导出清单图</p>
            <p class="mt-0.5 text-[12px] leading-relaxed text-fg-3">另存为带编号与名称的图片</p>
          </div>
        </div>
        </div>
      </div>
    </div>

    <div
      v-else
      class="flex h-full flex-col lg:grid lg:grid-cols-[minmax(520px,min(58%,720px))_minmax(0,1fr)]"
    >
      <section
        class="relative min-h-0 shrink-0 overflow-hidden border-b border-line bg-bg lg:order-2 lg:h-full lg:border-b-0 lg:border-l @container"
      >
        <button
          class="flex w-full items-center gap-1.5 px-4 py-2 text-left text-[12px] text-fg-3 transition-colors hover:text-fg-2 lg:hidden"
          :aria-expanded="stageOpen"
          aria-controls="stage-preview"
          @click="stageOpen = !stageOpen"
        >
          <ChevronDown class="size-3.5 transition-transform" :class="stageOpen ? 'rotate-180' : ''" />
          预测图 · 共 {{ stageItems.length }} 个框
        </button>

        <div
          id="stage-preview"
          class="relative h-[40vh] lg:h-full"
          :class="stageOpen ? '' : 'hidden lg:block'"
        >
        <ImageStage
          ref="stage"
          v-model:selected="session.selected"
          :bitmap="bitmap"
          :boxes="stageItems"
          :mode="stageMode"
          :editable="false"
          :label="`预测图，共 ${namedCount} 件装备`"
          @zoom="zoom = $event"
          @context="onContext"
          @draw="onDraw"
        />

        <div class="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-start justify-between gap-3 p-3">
          <div class="pointer-events-auto flex items-center gap-1.5 rounded-xl border border-line bg-panel/90 p-1 shadow-float backdrop-blur">
            <Segmented v-if="!coarse" v-model="mode" :options="MODES" />
            <span v-if="!coarse" class="mx-0.5 h-4 w-px bg-line" />
            <Tip text="适应窗口">
              <Button variant="ghost" size="icon-xs" aria-label="适应窗口" @click="stage?.fit()"><Maximize /></Button>
            </Tip>
            <Tip text="缩小">
              <Button variant="ghost" size="icon-xs" aria-label="缩小" @click="stage?.zoomOut()"><Minus /></Button>
            </Tip>
            <span class="w-10 text-center font-mono text-[11px] text-fg-3 max-sm:hidden">{{ zoomPct }}%</span>
            <Tip text="放大">
              <Button variant="ghost" size="icon-xs" aria-label="放大" @click="stage?.zoomIn()"><Plus /></Button>
            </Tip>
          </div>

          <div class="pointer-events-auto ml-auto flex min-w-0 items-center gap-2">
            <span
              class="hidden min-w-0 max-w-60 truncate rounded-xl border border-line bg-panel/90 px-2.5 py-1.5 text-[12px] text-fg-3 backdrop-blur @[640px]:block @[900px]:max-w-72"
              :title="session.file?.name"
            >{{ session.file?.name }}
            </span>
            <Button variant="secondary" size="sm" aria-label="换一张图" @click="input?.click()">
              <Upload />
              <span class="hidden @[640px]:inline">换一张</span>
            </Button>
          </div>
        </div>

        <div class="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between p-3 [@media(max-height:360px)]:hidden coarse:hidden">
          <div class="flex items-center gap-3 rounded-xl border border-line bg-panel/90 px-2.5 py-1.5 text-[12px] text-fg-3 backdrop-blur">
            <span class="flex items-center gap-1.5"><span class="size-1.5 rounded-full bg-cls0" />装备格 <span class="font-mono text-fg-2">{{ equipCount }}</span></span>
            <span v-if="hasDisabledVisible" class="flex items-center gap-1.5"><span class="size-1.5 rounded-full bg-cls1" />不是装备</span>
            <span>右键隐藏或显示这一格</span>
          </div>
        </div>

        <div v-if="mode === 'draw'" class="pointer-events-none absolute inset-0 grid place-items-center">
          <div class="rounded-full border border-accent/40 bg-panel/95 px-4 py-2 text-[12px] text-fg-2 shadow-float">
            拖出一块区域，重新识别这里
          </div>
        </div>
        </div>
      </section>

      <aside
        class="flex min-h-0 flex-1 flex-col border-t border-line bg-panel lg:order-1 lg:h-full lg:border-r lg:border-t-0"
      >
        <div class="flex min-h-0 w-full flex-1 flex-col overflow-y-auto">
        <div class="flex shrink-0 items-center gap-2 px-4 pt-4">
          <h1 class="text-[15px] font-semibold">识别结果</h1>
          <span class="text-[13px] text-fg-2">共 <span class="font-mono text-fg">{{ namedCount }}</span> 件装备</span>
          <span class="ml-auto flex min-h-7 shrink-0 items-center gap-1">
            <Tip v-if="session.canUndo" text="撤销">
              <Button variant="ghost" size="icon-xs" aria-label="撤销" @click="session.undo()"><Undo2 /></Button>
            </Tip>
            <Tip v-if="session.canRedo" text="重做">
              <Button variant="ghost" size="icon-xs" aria-label="重做" @click="session.redo()"><Redo2 /></Button>
            </Tip>
            <Button variant="secondary" size="sm" :disabled="share.sharing.value" @click="share.native()">
              <Share2 />{{ share.canNative ? '分享图片' : '保存清单图' }}
            </Button>
            <Tip text="保存 PNG">
              <Button variant="ghost" size="icon-xs" aria-label="保存清单图" :disabled="share.sharing.value" @click="share.download()"><Download /></Button>
            </Tip>
            <Tip text="换一张图">
              <Button variant="ghost" size="icon-xs" aria-label="换一张图" @click="input?.click()"><Upload /></Button>
            </Tip>
          </span>
        </div>

        <div class="flex shrink-0 items-center gap-3 px-4 pb-1 pt-3">
          <span class="text-[12px] text-fg-3">显示多少</span>
          <input v-model.number="session.displayThreshold" type="range" min="0.05" max="0.95" step="0.05" aria-label="显示多少" aria-describedby="threshold-note" class="min-w-0 flex-1 coarse:h-6" />
          <span class="w-12 shrink-0 text-right font-mono text-[12px] text-fg-2">{{ rows.length }} 件</span>
        </div>
        <p class="shrink-0 px-4 pb-2 text-[11px] leading-relaxed text-fg-3">
          <span id="threshold-note" class="[@media(max-height:360px)]:sr-only">只决定列表里列哪些格，不改识别结果；没进列表的框仍然画在右侧预测图上。</span>
          <button
            v-if="hiddenCount"
            class="mt-1 block font-medium text-accent transition-colors hover:text-accent-2 coarse:min-h-6"
            @click="session.revealAll()"
          >
            已隐藏 {{ hiddenCount }} 格 · 全部显示
          </button>
        </p>

        <div class="px-2 pb-2">
          <template v-for="section in sections" :key="section.key">
            <p v-if="section.title" class="px-2 pb-1 pt-3 text-[11px] font-medium tracking-wide text-fg-3">
              {{ section.title }}
            </p>
            <template v-for="row in section.rows" :key="row.item.id">
            <div
              :data-box="row.item.id"
              class="group relative rounded-xl transition-colors"
              :class="row.item.id === session.selected ? 'bg-accent/8 ring-1 ring-accent' : 'hover:bg-panel-2'"
            >
              <button
                class="flex w-full items-center gap-2.5 px-2 py-2 pr-10 text-left"
                :aria-current="row.item.id === session.selected ? 'true' : undefined"
                @click="select(row.item.id)"
              >
                <span class="w-5 shrink-0 text-right font-mono text-[12px] text-fg-3">{{ row.n }}</span>
                <CropThumb :bitmap="bitmap" :box="row.item.box" :height="56" class="shrink-0" />
                <EquipIcon
                  v-if="row.item.cell && row.item.box.cls === 0"
                  :index="row.item.cell.index"
                  :name="row.item.cell.name"
                  :size="56"
                  :radius="11"
                  :title="row.item.cell.name"
                />
                <span
                  v-else
                  class="grid size-14 shrink-0 place-items-center rounded-[11px] border border-dashed border-line text-[11px] text-fg-3"
                  aria-hidden="true"
                >
                  {{ row.item.box.cls === 1 ? '—' : '?' }}
                </span>
                <span class="min-w-0 flex-1">
                  <span class="flex items-center gap-1.5">
                    <span
                      class="truncate text-[15px] font-medium"
                      :class="row.item.box.cls === 1 ? 'text-fg-2' : 'text-fg'"
                      :title="row.item.box.cls === 1 ? '不是装备' : (row.item.cell?.name ?? '未匹配')"
                    >
                      {{ row.item.box.cls === 1 ? '不是装备' : (row.item.cell?.name ?? '未匹配') }}
                    </span>
                    <span
                      v-if="row.item.box.cls === 0 && row.item.cell?.manual"
                      class="shrink-0 rounded-sm bg-panel-2 px-1.5 py-0.5 text-[11px] font-medium text-fg-3"
                    >
                      手动
                    </span>
                  </span>
                  <span v-if="stars(row.item.cell?.index)" class="mt-0.5 block text-[12px] text-warn">{{ stars(row.item.cell?.index) }}</span>
                  <span v-if="row.item.box.cls === 0 && row.item.cell?.manual" class="mt-0.5 block truncate text-[11px] text-fg-3">
                    从图鉴手动指定
                  </span>
                </span>
              </button>

              <button
                class="absolute right-1.5 top-1.5 grid size-7 place-items-center rounded-md text-fg-3 opacity-0 transition-opacity hover:bg-danger/10 hover:text-danger focus-visible:opacity-100 group-hover:opacity-100 max-md:opacity-100 coarse:opacity-100"
                aria-label="删除这一条"
                @click.stop="remove(row.item.id)"
              >
                <Trash2 class="size-3.5" />
              </button>

              <div
                v-if="row.item.id === session.selected"
                class="hidden px-2 pb-3 pl-9 md:block stage-split:block @container"
              >
                <ResultDetail
                  :item="row.item"
                  :bitmap="bitmap"
                  @pick="applyPick"
                  @disable="applyDisable"
                  @hide="applyHide"
                />
              </div>
            </div>
            </template>
          </template>

          <p v-if="!session.visible.length" class="px-4 py-10 text-center text-[13px] leading-relaxed text-fg-3">
            {{ emptyHint.lead }}<br />{{ emptyHint.tail }}
          </p>
        </div>

        </div>

        <div class="shrink-0 border-t border-line px-3 py-2">
          <div class="flex items-center justify-between gap-2">
            <span class="hidden font-mono text-[11px] text-fg-3 min-[360px]:inline">{{ session.width }}×{{ session.height }}</span>
            <button class="ml-auto flex items-center gap-1 text-[12px] text-fg-3 transition-colors hover:text-fg-2 coarse:min-h-6" @click="router.push('/review')">
              标注测试集<ArrowRight class="size-3" />
            </button>
          </div>
        </div>
      </aside>
    </div>

    <div v-if="dragging" class="pointer-events-none absolute inset-0 z-20 grid place-items-center bg-bg/70 backdrop-blur-sm">
      <div class="rounded-2xl border-2 border-dashed border-accent/50 px-12 py-10 text-center">
        <Upload class="mx-auto size-6 text-accent" />
        <p class="mt-3 text-[13px] text-fg-2">松开即可识别</p>
      </div>
    </div>

    <div v-if="selectedItem" class="md:hidden stage-split:hidden">
      <div class="fixed inset-0 z-30 bg-bg/55" aria-hidden="true" @click="session.selected = null" />
      <div
        class="fixed inset-x-0 bottom-0 z-40 max-h-[72vh] overflow-y-auto rounded-t-2xl border-t border-line bg-panel px-3 pb-4 pt-2 shadow-sheet @container"
        role="dialog"
        aria-label="框的详情"
      >
        <div class="mb-2 flex items-center justify-between">
          <p class="text-[12px] text-fg-3">
            第 {{ selectedIndex }} 个 · {{ selectedItem.box.cls === 1 ? '不是装备' : '装备格' }}
          </p>
          <button
            ref="sheetClose"
            class="grid size-8 place-items-center rounded-lg text-fg-3 transition-colors hover:bg-panel-2 hover:text-fg-2"
            aria-label="关闭详情"
            @click="session.selected = null"
          >
            <X class="size-4" />
          </button>
        </div>
        <ResultDetail
          :item="selectedItem"
          :bitmap="bitmap"
          @pick="applyPick"
          @disable="applyDisable"
          @hide="applyHide"
        />
      </div>
    </div>
  </div>
</template>
