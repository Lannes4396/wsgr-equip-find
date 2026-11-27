<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Download,
  FolderOpen,
  ImagePlus,
  List,
  Maximize,
  Minus,
  MousePointer2,
  Plus,
  Redo2,
  ScanSearch,
  Search,
  SlidersHorizontal,
  Sparkles,
  SquareDashed,
  Trash2,
  Undo2,
  X,
} from 'lucide-vue-next'
import CropThumb from '@/components/CropThumb.vue'
import EquipIcon from '@/components/EquipIcon.vue'
import EquipPicker from '@/components/EquipPicker.vue'
import ImageStage from '@/components/ImageStage.vue'
import PageThumb from '@/components/PageThumb.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import CoordInput from '@/components/CoordInput.vue'
import Input from '@/components/ui/Input.vue'
import Kbd from '@/components/ui/Kbd.vue'
import Segmented from '@/components/ui/Segmented.vue'
import Tip from '@/components/ui/Tip.vue'
import { useExport } from '@/composables/export'
import { usePageBitmap } from '@/composables/pageBitmap'
import { hintSummary, priorHints, type PriorHint } from '@/core/prior'
import { SPECIAL_SLOTS } from '@/core/library'
import { useToast } from '@/lib/toast'
import type { Box, EditBox } from '@/core/types'
import { useModelStore } from '@/stores/model'
import { useSessionStore } from '@/stores/session'

const session = useSessionStore()
const model = useModelStore()
const toast = useToast()

const bitmap = usePageBitmap(computed(() => session.file))
const { exporting, note, lastExport, failure, classNames, problems, exportDataset, locate } = useExport()

const stage = ref<InstanceType<typeof ImageStage> | null>(null)
const input = ref<HTMLInputElement | null>(null)
const folderInput = ref<HTMLInputElement | null>(null)
const mode = ref<string>('select')
const panelOpen = ref(false)
const zoom = ref(1)
const cursor = ref<{ x: number; y: number } | null>(null)
const dragging = ref(false)
const stageHot = ref(false)
const query = ref('')
const pickerOpen = ref(false)

function pickEquip(index: number): void {
  if (sel.value) session.setEquip(sel.value.id, index)
  pickerOpen.value = false
}

/** 拖动框时状态栏才报坐标，平时不跟着鼠标闪。 */
function onMove(id: number, box: Box): void {
  dragging.value = true
  session.setBox(id, box)
}

const COLORS = ['#7cc4ff', '#93a0b4', '#c1a0ff']
/** 空格与非装备格：没有装备原图，靠分类模型的这两行认。 */
const SLOT_MARKS = Object.entries(SPECIAL_SLOTS).map(([index, name]) => ({ index: Number(index), name }))
/** 手指点的设备没有精确拖拽，画框只在桌面出现。 */
const coarse = ref(typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches)
const MODES = [
  { value: 'select', label: '选择' },
  { value: 'draw', label: '画框' },
]

const listOpen = ref(false)
const listEl = ref<HTMLElement | null>(null)
const filter = ref<number | null>(null)
const pickNote = ref<string | null>(null)

const shown = computed(() =>
  filter.value === null ? session.boxes : session.boxes.filter((b) => b.box.cls === filter.value),
)
const clsCounts = computed(() => [0, 1, 2].map((c) => session.boxes.filter((b) => b.box.cls === c).length))

function labelOf(item: EditBox): string {
  return item.cell?.name ?? (item.box.cls === 0 ? '未匹配装备' : model.clsLabel(item.box.cls))
}


const sel = computed(() => session.boxes.find((b) => b.id === session.selected) ?? null)
const stageMode = computed(() => (locked.value || mode.value === 'select' ? 'view' : 'draw'))

const busyText = computed(() => {
  if (pickNote.value) return pickNote.value
  const p = session.progress
  if (p) {
    const pct = Math.round((p.done / Math.max(p.total, 1)) * 100)
    return p.phase === 'detect' ? `正在分析截图 ${pct}%` : `正在比对图鉴 ${pct}%`
  }
  return '识别中…'
})
const named = computed(() => session.boxes.filter((b) => b.box.cls === 0 && b.cell).length)
const equipCount = computed(() => session.boxes.filter((b) => b.box.cls === 0).length)
const needDetect = computed(() => !!session.file && session.boxes.length === 0)

/** 标注页分两步：detect 只改框，classify 只核对装备，进第二步后框锁死 */
const locked = computed(() => session.active?.phase === 'classify')

/** 按编队规则查一遍框：缺格、一格多余、不在船里、一排超过 6 艘。 */
const priorList = computed<PriorHint[]>(() => {
  const byBox = new Map<Box, number>()
  for (const item of session.boxes) byBox.set(item.box, item.id)
  return priorHints(
    session.boxes.map((item) => item.box),
    (b) => byBox.get(b),
  )
})
const priorText = computed(() => hintSummary(priorList.value))
const priorRects = computed(() => priorList.value.flatMap((h) => (h.rect ? [{ rect: h.rect, label: '缺格' }] : [])))
const hintsOpen = ref(false)

function focusHint(hint: PriorHint): void {
  if (hint.boxId === undefined) return
  session.selected = hint.boxId
  void nextTick(() => stage.value?.fit())
}

/** 缺格的位置是先验算出来的，直接按它建一个框，比手动拖准。 */
function fillHint(hint: PriorHint): void {
  if (!hint.rect) return
  const id = session.addBox(hint.rect)
  if (id < 0) return
  session.selected = id
}

async function runDetect(): Promise<void> {
  if (session.running) return
  const n = await session.detect()
  if (session.error) return
  toast.ok(n ? `检测到 ${n} 个框，接下来核对装备` : '这一页没找到框，可以自己画')
}

async function runClassify(): Promise<void> {
  if (session.running) return
  const n = await session.classify()
  if (session.error) return
  toast.ok(n ? `已给 ${n} 个格子预标装备，框已锁死` : '没有需要预标的格子')
}

function backToDetect(): void {
  session.backToDetect()
  toast.ok('已回到定框，这一轮的预标结果作废')
}

const announce = ref('')
watch(
  () => session.pages.length,
  (count, was) => {
    if (count > was) announce.value = count === 1 ? '已导入 1 页' : `已导入，共 ${count} 页`
    else if (count < was) announce.value = count ? `还剩 ${count} 页` : '已经没有页面了'
  },
)

const found = computed(() => {
  const q = query.value.trim()
  if (!q) return []
  return model.equip.filter((e) => e.name.includes(q)).slice(0, 8)
})

function patch(key: keyof Box, value: number | string): void {
  if (value === '' || Number.isNaN(Number(value))) return
  const b = sel.value?.box
  if (!b) return
  const v = Math.round(Number(value))
  session.snapshot()
  const next: Partial<Box> = {}
  if (key === 'x0') next.x0 = Math.min(Math.max(0, v), b.x1 - 4)
  else if (key === 'y0') next.y0 = Math.min(Math.max(0, v), b.y1 - 4)
  else if (key === 'x1') next.x1 = Math.max(v, b.x0 + 4)
  else if (key === 'y1') next.y1 = Math.max(v, b.y0 + 4)
  session.setBox(sel.value!.id, next)
}

function setSize(axis: 'w' | 'h', value: number | string): void {
  const b = sel.value?.box
  if (!b || value === '' || Number.isNaN(Number(value))) return
  const v = Math.max(4, Math.round(Number(value)))
  session.snapshot()
  session.setBox(
    sel.value!.id,
    axis === 'w' ? { x1: Math.min(b.x0 + v, session.width) } : { y1: Math.min(b.y0 + v, session.height) },
  )
}

async function pick(files: FileList | null): Promise<void> {
  if (!files?.length) return
  if (session.running) {
    toast.info('正在处理这一页，等它跑完再导入')
    return
  }
  const images = [...files].filter((file) => file.type.startsWith('image/'))
  if (!images.length) return
  pickNote.value = images.length > 1 ? `正在读入 ${images.length} 张` : null
  const opened = await session.open(images)
  pickNote.value = null
  if (session.error) return
  if (opened) toast.ok(images.length > 1 ? `已读入 ${opened} 页，逐页检测` : '已读入，先点「检测这一页」')
}

function onDraw(box: Box): void {
  const id = session.addBox(box)
  session.selected = id
}

function jumpTo(text: string): void {
  const hit = locate(text)
  if (!hit) return
  session.activeId = hit.pageId
  session.selected = hit.boxId
  void nextTick(() => stage.value?.fit())
}

function dismissExport(): void {
  lastExport.value = null
  failure.value = null
}

function removeSelected(): void {
  const id = session.selected
  if (id === null) return
  const inList = listOpen.value && (listEl.value?.contains(document.activeElement) ?? false)
  const index = shown.value.findIndex((item) => item.id === id)
  session.removeBox(id)
  if (!inList) return
  void nextTick(() => {
    const next = shown.value[Math.min(index, shown.value.length - 1)]
    const target = next ? listEl.value?.querySelector<HTMLButtonElement>(`[data-box="${next.id}"]`) : null
    ;(target ?? listEl.value)?.focus()
  })
}

function revealSelected(): void {
  const id = session.selected
  if (id === null) return
  void nextTick(() => {
    document.querySelector(`[data-box="${id}"]`)?.scrollIntoView({ block: 'nearest' })
  })
}

watch(() => session.selected, revealSelected)
watch([listOpen, filter], () => {
  if (listOpen.value) revealSelected()
})
watch(panelOpen, (open) => {
  if (open) return
  void nextTick(() => document.querySelector<HTMLButtonElement>('button[aria-label="属性面板"]')?.focus())
})

function togglePanel(): void {
  panelOpen.value = !panelOpen.value
  if (panelOpen.value) listOpen.value = false
}

function toggleList(): void {
  listOpen.value = !listOpen.value
  if (!listOpen.value) return
  panelOpen.value = false
  void nextTick(() => listEl.value?.focus({ preventScroll: true }))
}

function closeList(): void {
  listOpen.value = false
  void nextTick(() => document.querySelector<HTMLButtonElement>('button[aria-label="框列表"]')?.focus())
}

function onKey(ev: KeyboardEvent): void {
  const el = ev.target as HTMLElement | null
  if (el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable)) return
  const mod = ev.ctrlKey || ev.metaKey
  if (mod && ev.key.toLowerCase() === 'z') {
    ev.preventDefault()
    ev.shiftKey ? session.redo() : session.undo()
  } else if (mod && ev.key.toLowerCase() === 'y') {
    ev.preventDefault()
    session.redo()
  } else if ((ev.key === 'Delete' || ev.key === 'Backspace') && session.selected !== null) {
    ev.preventDefault()
    removeSelected()
  } else if (ev.key === 'Escape') {
    if (listOpen.value) {
      closeList()
      return
    }
    if (panelOpen.value) {
      panelOpen.value = false
      return
    }
    session.selected = null
    mode.value = 'select'
  } else if (stageHot.value && !coarse.value && (ev.key === 'v' || ev.key === 'd')) {
    mode.value = ev.key === 'v' ? 'select' : 'draw'
  }
}

onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <input ref="input" type="file" accept="image/*" multiple class="hidden" @change="pick(($event.target as HTMLInputElement).files)" />
  <input ref="folderInput" type="file" accept="image/*" multiple webkitdirectory class="hidden" @change="pick(($event.target as HTMLInputElement).files)" />
  <p class="sr-only" role="status" aria-live="polite">{{ session.running ? '正在识别这些截图' : announce }}</p>
  <h1 class="sr-only">标注测试集</h1>

  <div
    v-if="session.error || session.storageWarning"
    class="fixed left-1/2 top-17 z-40 flex w-[min(560px,calc(100vw-24px))] -translate-x-1/2 flex-col gap-1"
  >
    <div
      v-if="session.error"
      role="alert"
      class="flex items-start gap-2.5 rounded-xl border border-danger/35 bg-panel px-3.5 py-2.5 shadow-float"
    >
      <AlertTriangle class="mt-0.5 size-4 shrink-0 text-danger" />
      <p class="min-w-0 flex-1 text-[13px] leading-relaxed text-danger">{{ session.error }}</p>
      <button
        class="inline-flex shrink-0 items-center rounded-md px-1.5 py-0.5 text-[12px] text-danger hover:bg-danger/10 coarse:min-h-8"
        aria-label="关闭错误提示"
        @click="session.error = null"
      >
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

  <div class="flex h-full flex-col">
    <div class="flex shrink-0 items-center gap-2 border-b border-warn/25 bg-warn/8 px-3 py-1.5 text-[12px]">
      <AlertTriangle class="size-3.5 shrink-0 text-warn" />
      <p class="min-w-0 flex-1 text-fg-2">
        维护者页面 ·
        {{
          locked
            ? '第 2 步 核对装备：框已锁死，要改框先点「回到检测」。'
            : '第 1 步 定框：拖动、新建、删框、改类别都在这一步。'
        }}
      </p>
      <RouterLink to="/" class="shrink-0 text-accent transition-colors hover:text-accent-2 coarse:min-h-6">
        去识别页
      </RouterLink>
    </div>

    <div v-if="!session.pages.length" class="grid min-h-0 flex-1 place-items-center overflow-y-auto p-8">
    <div class="w-full max-w-110 rounded-2xl border border-line bg-panel/70 px-8 py-10 text-center shadow-raise">
      <div class="mx-auto grid size-14 place-items-center rounded-xl border border-accent/25 bg-accent/8">
        <SquareDashed class="size-6 text-accent" />
      </div>
      <h2 class="mt-5 text-[18px] font-semibold tracking-tight">还没有要标注的图片</h2>
      <p class="mt-2 text-[13px] leading-relaxed text-fg-3">
        添加后自动检测编号，在这里改类别、拖动框、指定装备。
      </p>
      <div class="mt-6 flex flex-wrap items-center justify-center gap-2">
        <Button @click="input?.click()"><ImagePlus />添加图片</Button>
        <Button variant="secondary" @click="folderInput?.click()"><FolderOpen />导入文件夹</Button>
      </div>
      <RouterLink
        to="/"
        class="mt-4 inline-flex items-center gap-1.5 text-[13px] text-fg-3 transition-colors hover:text-accent"
      >
        <ArrowLeft class="size-3.5" />先去识别页上传
      </RouterLink>
    </div>
  </div>

  <div v-else class="relative grid min-h-0 flex-1 grid-cols-[64px_minmax(0,1fr)] lg:grid-cols-[68px_minmax(0,1fr)_336px]">
    <div class="flex min-h-0 flex-col items-center gap-1.5 overflow-x-hidden overflow-y-auto border-r border-line bg-panel py-2">
      <Tip v-for="page in session.pages" :key="page.id" :text="`${page.file.name} · ${page.boxes.length} 个框`">
        <div class="group relative">
          <button
            class="relative rounded-lg border p-0.5 transition-colors"
            :class="page.id === session.activeId ? 'border-accent bg-accent/8' : 'border-transparent hover:border-line-2'"
            :aria-label="`第 ${session.pages.indexOf(page) + 1} 页，${page.boxes.length} 个框`"
            :aria-current="page.id === session.activeId ? 'page' : undefined"
            @click="session.activeId = page.id"
          >
            <PageThumb :file="page.file" :height="36" :max-width="52" />
            <span
              class="absolute -bottom-1 -right-0.5 rounded-full bg-panel px-1 font-mono text-[11px] leading-3 text-fg-3 ring-1 ring-line"
              >{{ page.boxes.length }}<span class="ml-px font-sans text-[9px]">框</span></span
            >
          </button>
          <button
            class="absolute left-0 top-0 hidden size-4 place-items-center rounded-full bg-panel text-fg-3 ring-1 ring-line transition-colors hover:text-danger group-hover:grid group-focus-within:grid max-md:grid coarse:grid coarse:size-6"
            aria-label="删除页面"
            @click.stop="session.removePage(page.id)"
          >
            <X class="size-2.5" />
          </button>
        </div>
      </Tip>
      <Tip text="添加图片">
        <button class="grid size-8 place-items-center rounded-lg border border-dashed border-line-2 text-fg-3 transition-colors hover:border-accent/50 hover:text-accent" aria-label="添加图片" @click="input?.click()">
          <Plus class="size-3.5" />
        </button>
      </Tip>
      <Tip text="导入文件夹">
        <button class="grid size-8 place-items-center rounded-lg border border-dashed border-line-2 text-fg-3 transition-colors hover:border-accent/50 hover:text-accent" aria-label="导入文件夹" @click="folderInput?.click()">
          <FolderOpen class="size-3.5" />
        </button>
      </Tip>

      <span class="mt-1 h-px w-6 shrink-0 bg-line" />
      <div class="flex shrink-0 flex-col items-center gap-1.5" role="group" aria-label="按类别过滤">
        <Tip text="显示全部类别">
          <button
            class="grid size-7 place-items-center rounded-md border text-[11px] font-medium transition-colors coarse:size-9"
            :class="filter === null ? 'border-accent bg-accent/10 text-accent' : 'border-line text-fg-3 hover:text-fg-2'"
            aria-label="显示全部类别"
            :aria-pressed="filter === null"
            @click="filter = null"
          >
            全
          </button>
        </Tip>
        <Tip v-for="(_, c) in classNames" :key="c" :text="`只看${model.clsLabel(c)}（${clsCounts[c]}）`">
          <button
            class="grid size-7 place-items-center rounded-md border transition-colors coarse:size-9"
            :class="filter === c ? 'border-accent bg-accent/10' : 'border-line hover:border-line-2'"
            :aria-label="`只看${model.clsLabel(c)}`"
            :aria-pressed="filter === c"
            @click="filter = filter === c ? null : c"
          >
            <span class="size-2 rounded-full" :style="{ background: COLORS[c] }" />
          </button>
        </Tip>
      </div>
    </div>

    <div class="flex min-w-0 flex-col">
      <div class="flex min-h-11 shrink-0 flex-wrap items-center gap-1.5 border-b border-line px-3 [&>*]:shrink-0 lg:gap-2">
        <Segmented v-if="!locked && !coarse" v-model="mode" :options="MODES" />
        <Button v-if="needDetect" size="sm" aria-label="检测这一页" :disabled="session.running" @click="runDetect()">
          <ScanSearch /><span class="max-sm:hidden">检测</span>
        </Button>
        <Button
          v-else-if="locked"
          variant="secondary"
          size="sm"
          aria-label="回到检测"
          :disabled="session.running"
          @click="backToDetect()"
        >
          <ScanSearch /><span class="max-sm:hidden">回到检测</span>
        </Button>
        <Button
          v-else
          variant="secondary"
          size="sm"
          aria-label="开始分类"
          :disabled="session.running"
          @click="runClassify()"
        >
          <Sparkles /><span class="max-sm:hidden">开始分类</span>
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          class="lg:hidden"
          :class="panelOpen ? 'bg-panel-2 text-fg' : ''"
          aria-label="属性面板"
          :aria-expanded="panelOpen"
          aria-controls="box-panel"
          @click="togglePanel()"
        >
          <SlidersHorizontal />
        </Button>
        <span class="mx-1 h-4 w-px bg-line max-md:hidden" />
        <Tip text="撤销 (Ctrl Z)">
          <Button variant="ghost" size="icon-sm" aria-label="撤销" :disabled="!session.canUndo" @click="session.undo()"><Undo2 /></Button>
        </Tip>
        <Tip text="重做 (Ctrl Y)">
          <Button variant="ghost" size="icon-sm" aria-label="重做" :disabled="!session.canRedo" @click="session.redo()"><Redo2 /></Button>
        </Tip>
        <Tip text="删除选中框 (Del)">
          <Button variant="ghost" size="icon-sm" aria-label="删除选中框" :disabled="session.selected === null || locked" @click="removeSelected"><Trash2 /></Button>
        </Tip>

        <Button
          variant="ghost"
          size="icon-sm"
          class="md:ml-auto"
          :class="listOpen ? 'bg-panel-2 text-fg' : ''"
          :aria-expanded="listOpen"
          aria-controls="box-list"
          aria-label="框列表"
          @click="toggleList()"
        >
          <List />
        </Button>

        <RouterLink
          to="/"
          class="inline-flex h-8 items-center rounded-lg px-2.5 text-[12px] text-fg-3 transition-colors hover:bg-panel-2 hover:text-fg max-lg:hidden"
        >
          回到识别
        </RouterLink>
        <RouterLink
          to="/"
          class="grid size-8 place-items-center rounded-lg text-fg-3 transition-colors hover:bg-panel-2 hover:text-fg lg:hidden"
          aria-label="回到识别"
        >
          <ArrowLeft class="size-4" />
        </RouterLink>


        <div class="hidden items-center gap-1 rounded-lg border border-line bg-panel p-0.5 coarse:flex md:flex">
          <Tip text="适应窗口">
            <Button variant="ghost" size="icon-xs" aria-label="适应窗口" @click="stage?.fit()"><Maximize /></Button>
          </Tip>
          <Tip text="缩小">
            <Button variant="ghost" size="icon-xs" class="max-[340px]:hidden" aria-label="缩小" @click="stage?.zoomOut()"><Minus /></Button>
          </Tip>
          <span class="hidden w-10 text-center font-mono text-[11px] text-fg-3 lg:block">{{ Math.round(zoom * 100) }}%</span>
          <Tip text="放大">
            <Button variant="ghost" size="icon-xs" class="max-[340px]:hidden" aria-label="放大" @click="stage?.zoomIn()"><Plus /></Button>
          </Tip>
        </div>
      </div>

      <div
        v-if="!locked && priorList.length"
        class="flex shrink-0 items-center gap-2 border-b border-line bg-warn/8 px-3 py-1.5 text-[12px] text-warn"
      >
        <AlertTriangle class="size-3.5 shrink-0" />
        <span class="min-w-0 flex-1 truncate">{{ priorText }}</span>
        <button
          class="shrink-0 rounded-md px-1.5 py-0.5 font-medium transition-colors hover:bg-warn/12"
          :aria-expanded="hintsOpen"
          @click="hintsOpen = !hintsOpen"
        >
          {{ hintsOpen ? '收起' : '查看' }}
        </button>
      </div>
      <ul
        v-if="!locked && hintsOpen && priorList.length"
        class="max-h-[132px] shrink-0 overflow-y-auto border-b border-line bg-panel px-2 py-1 text-[12px]"
      >
        <li v-for="(h, i) in priorList" :key="i">
          <button
            class="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-fg-2 transition-colors hover:bg-panel-2"
            @click="h.rect ? fillHint(h) : focusHint(h)"
          >
            <span class="size-1.5 shrink-0 rounded-full" :class="h.kind === 'missing' ? 'bg-warn' : 'bg-fg-3'" />
            <span class="min-w-0 flex-1 truncate">{{ h.text }}</span>
            <span v-if="h.rect" class="shrink-0 text-[11px] text-warn">补这一格</span>
          </button>
        </li>
      </ul>

      <div
        class="relative min-h-0 flex-1"
        @pointerenter="stageHot = true"
        @pointerleave="stageHot = false"
        @focusin="stageHot = true"
        @focusout="stageHot = false"
        @pointerup="dragging = false"
        @pointercancel="dragging = false"
      >
        <ImageStage
          ref="stage"
          v-model:selected="session.selected"
          :bitmap="bitmap"
          :boxes="shown"
          :colors="COLORS"
          :mode="stageMode"
          :editable="!locked"
          :hints="priorRects"
          :label="`${session.active?.file.name ?? '截图'}，共 ${session.active?.boxes.length ?? 0} 个框`"
          @commit="session.snapshot()"
          @move="onMove"
          @draw="onDraw"
          @cursor="cursor = $event"
          @zoom="zoom = $event"
        />

        <div v-if="session.running" class="absolute inset-0 grid place-items-center bg-bg/50 backdrop-blur-[2px]">
          <div class="flex items-center gap-3 rounded-xl border border-line bg-panel/95 px-4 py-3 shadow-overlay">
            <span class="size-4 animate-spin rounded-full border-2 border-line-2 border-t-accent" />
            <span class="text-[13px] text-fg-2">{{ busyText }}</span>
            <Button variant="ghost" size="sm" class="ml-2" @click="session.cancel()">取消</Button>
          </div>
        </div>

        <div
          v-if="listOpen"
          id="box-list"
          ref="listEl"
          tabindex="-1"
          role="group"
          aria-label="框列表"
          class="absolute right-3 top-2 z-10 flex h-80 max-h-[58%] w-60 max-w-[70vw] flex-col overflow-hidden rounded-xl border border-line bg-panel/95 shadow-overlay backdrop-blur outline-none"
        >
          <div class="flex h-8 shrink-0 items-center gap-2 border-b border-line px-2.5">
            <span class="text-[12px] text-fg-3">框列表 · {{ shown.length }}</span>
            <button
              class="ml-auto grid size-5 place-items-center rounded-sm text-fg-3 transition-colors hover:text-fg coarse:size-7"
              aria-label="关闭框列表"
              @click="closeList()"
            >
              <X class="size-3" />
            </button>
          </div>
          <div class="min-h-0 flex-1 overflow-y-auto p-1">
            <button
              v-for="(item, i) in shown"
              :key="item.id"
              :data-box="item.id"
              :aria-current="item.id === session.selected ? 'true' : undefined"
              class="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left transition-colors"
              :class="item.id === session.selected ? 'bg-accent/8 text-fg ring-1 ring-accent' : 'text-fg-2 hover:bg-panel-2'"
              @click="session.selected = item.id"
            >
              <span class="size-1.5 shrink-0 rounded-full" :style="{ background: COLORS[item.box.cls] }" />
              <span class="w-5 shrink-0 font-mono text-[11px] text-fg-3">{{ i + 1 }}</span>
              <span class="min-w-0 flex-1 truncate text-[12px]">{{ labelOf(item) }}</span>
            </button>
          </div>
        </div>

        <div class="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between gap-4 border-t border-line bg-panel px-3 py-1.5 text-[11px] text-fg-3">
          <span class="flex items-center gap-3 whitespace-nowrap">
            <span class="font-mono">{{ session.width }}×{{ session.height }}</span>
            <span v-if="dragging && cursor" class="font-mono">{{ cursor.x }}, {{ cursor.y }}</span>
            <span class="hidden max-w-48 truncate font-mono xl:inline" :title="session.active?.file.name">{{ session.active?.file.name }}</span>
            <span>{{ shown.length }}{{ filter === null ? '' : `/${session.boxes.length}` }} 个框 · 已匹配 {{ named }}/{{ equipCount }} 格</span>
          </span>
          <span class="hidden items-center gap-2 whitespace-nowrap lg:flex">
            <Kbd keys="V" /> 选择
            <Kbd keys="D" /> 画框
            <Kbd keys="Del" /> 删除
          </span>
        </div>
      </div>
    </div>

    <div v-if="panelOpen" class="fixed inset-0 z-10 bg-bg/55 lg:hidden" aria-hidden="true" @click="panelOpen = false" />

    <aside
      id="box-panel"
      class="absolute inset-y-0 right-0 z-20 w-[336px] max-w-[86vw] flex-col overflow-y-auto border-l border-line bg-panel lg:static lg:z-auto lg:w-auto lg:max-w-none"
      :class="panelOpen ? 'flex' : 'hidden lg:flex'"
    >
      <div class="flex h-11 shrink-0 items-center gap-2 border-b border-line px-4">
        <span class="text-[12px] font-medium tracking-[0.08em] text-fg-3">属性</span>
        <Badge v-if="sel" variant="accent">#{{ session.boxes.findIndex((b) => b.id === sel!.id) + 1 }}</Badge>
        <Button variant="ghost" size="icon-xs" class="ml-auto" aria-label="删除框" :disabled="!sel" @click="removeSelected"><Trash2 /></Button>
        <Button variant="ghost" size="icon-xs" class="lg:hidden" aria-label="关闭属性面板" @click="panelOpen = false">
          <X />
        </Button>
      </div>

      <div v-if="!sel" class="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
        <span class="grid size-10 place-items-center rounded-xl border border-line bg-panel-2 text-fg-3">
          <MousePointer2 class="size-4" />
        </span>
        <template v-if="needDetect">
          <p class="text-[13px] leading-relaxed text-fg-3">这页还没检测<br />先找出截图里的格子</p>
          <Button size="sm" :disabled="session.running" @click="runDetect()"><ScanSearch />检测这一页</Button>
        </template>
        <template v-else-if="locked">
          <p class="text-[13px] leading-relaxed text-fg-3">第 2 步 核对装备<br />选中一个格子，核对该格装备</p>
          <p class="text-[12px] leading-relaxed text-fg-3">要改框先点上面的「回到检测」</p>
        </template>
        <template v-else>
          <p class="text-[13px] leading-relaxed text-fg-3">第 1 步 定框<br />选中一个框改类别，空白处拖拽新建</p>
          <Button size="sm" :disabled="session.running" @click="runClassify()"><Sparkles />开始分类</Button>
        </template>
      </div>

      <template v-else>
        <div class="flex shrink-0 items-center gap-2.5 border-b border-line px-4 py-2.5">
          <CropThumb :bitmap="bitmap" :box="sel.box" :height="30" class="shrink-0" />
          <span class="min-w-0 flex-1 text-[13px] leading-snug break-words" :class="sel.cell ? 'text-fg' : 'text-fg-3'">
            {{ sel.cell?.name ?? (sel.box.cls === 0 ? '未匹配装备' : model.clsLabel(sel.box.cls)) }}
          </span>
        </div>
        <div class="shrink-0 space-y-3 border-b border-line px-4 py-3">
          <div class="flex items-center gap-2">
            <span class="w-9 shrink-0 text-[12px] text-fg-3">类别</span>
            <div class="flex min-w-0 flex-1 gap-1" role="group" aria-label="类别">
              <button
                v-for="(_, cls) in classNames"
                :key="cls"
                class="flex h-8 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-md border px-2 text-[12px] transition-colors disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:border-line coarse:h-9"
                :class="
                  sel.box.cls === cls
                    ? 'border-line-2 bg-panel-2 text-fg'
                    : 'border-line text-fg-3 hover:border-line-2 hover:text-fg-2'
                "
                :disabled="locked"
                :aria-pressed="sel.box.cls === cls"
                @click="session.setCls(sel.id, cls)"
              >
                <span class="size-1.5 shrink-0 rounded-full" :style="{ background: COLORS[cls] }" />
                <span class="truncate">{{ model.clsLabel(cls) }}</span>
              </button>
            </div>
          </div>
          <p v-if="locked" class="text-[11px] leading-relaxed text-fg-3">类别与坐标属于定框那一步。</p>

          <div class="grid grid-cols-2 gap-2">
            <label class="flex items-center gap-2 text-[12px] text-fg-3">
              <span class="w-3">X</span>
              <CoordInput label="X 坐标" :disabled="locked" :value="sel.box.x0" :min="0" :max="sel.box.x1 - 4" @commit="patch('x0', $event)" />
            </label>
            <label class="flex items-center gap-2 text-[12px] text-fg-3">
              <span class="w-3">Y</span>
              <CoordInput label="Y 坐标" :disabled="locked" :value="sel.box.y0" :min="0" :max="sel.box.y1 - 4" @commit="patch('y0', $event)" />
            </label>
            <label class="flex items-center gap-2 text-[12px] text-fg-3">
              <span class="w-3">W</span>
              <CoordInput label="宽度" :disabled="locked" :value="sel.box.x1 - sel.box.x0" :min="4" :max="session.width - sel.box.x0" @commit="setSize('w', $event)" />
            </label>
            <label class="flex items-center gap-2 text-[12px] text-fg-3">
              <span class="w-3">H</span>
              <CoordInput label="高度" :disabled="locked" :value="sel.box.y1 - sel.box.y0" :min="4" :max="session.height - sel.box.y0" @commit="setSize('h', $event)" />
            </label>
          </div>
          <p class="font-mono text-[11px] text-fg-3">检测分 {{ Math.round(sel.box.score * 100) }}%</p>
        </div>

        <div class="min-h-[160px] flex-1 overflow-y-auto">
          <template v-if="sel.box.cls !== 2">
            <div class="flex items-center justify-between px-4 pt-3">
              <span class="text-[12px] font-medium tracking-[0.08em] text-fg-3">候选</span>
              <span class="flex items-center gap-2">
                <span v-if="sel.cell?.manual" class="rounded-sm bg-panel-2 px-1.5 py-0.5 text-[11px] font-medium text-fg-3">手动</span>
                <span v-else-if="sel.cell" class="font-mono text-[11px] text-fg-3">{{ Math.round(sel.cell.score * 100) }}%</span>
                <button class="-mr-2 inline-flex h-7 items-center rounded-md px-2 text-[12px] font-medium text-accent transition-colors hover:bg-accent/8 coarse:h-9" @click="pickerOpen = true">从图鉴选择</button>
              </span>
            </div>

            <div class="mt-1.5 flex gap-1 px-2">
              <button
                v-for="slot in SLOT_MARKS"
                :key="slot.index"
                class="inline-flex h-7 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-md border px-2 text-[12px] transition-colors coarse:h-9"
                :class="
                  sel.cell?.index === slot.index
                    ? 'border-line-2 bg-panel-2 text-fg'
                    : 'border-line text-fg-3 hover:border-line-2 hover:text-fg-2'
                "
                :aria-pressed="sel.cell?.index === slot.index"
                @click="session.setEquip(sel!.id, slot.index)"
              >
                <EquipIcon :index="slot.index" :name="slot.name" :size="18" />
                <span class="truncate">{{ slot.name }}</span>
              </button>
            </div>

            <div v-if="sel.cell" class="mt-1.5 space-y-0.5 px-2">
              <button
                v-for="cand in sel.cell.top5"
                :key="cand.index"
                class="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors"
                :class="cand.index === sel.cell.index ? 'bg-accent/8 ring-1 ring-accent' : 'hover:bg-panel-2'"
                @click="session.setEquip(sel!.id, cand.index)"
              >
                <span class="w-4 shrink-0 text-fg-3">
                  <Check v-if="cand.index === sel.cell.index" class="size-3.5 text-ok" />
                </span>
                <EquipIcon :index="cand.index" :name="cand.name" :size="24" />
                <span class="min-w-0 flex-1 truncate text-[13px]" :class="cand.index === sel.cell.index ? 'text-fg' : 'text-fg-2'">{{ cand.name }}</span>
                <span class="shrink-0 font-mono text-[11px] text-fg-3">{{ Math.round(cand.score * 100) }}%</span>
              </button>
            </div>
            <div v-else class="px-4 py-3">
              <p class="text-[12px] leading-relaxed text-fg-3">这个框还没有候选，可从图鉴挑一个，或用下方搜索。</p>
              <button class="-ml-2 mt-1 inline-flex h-7 items-center rounded-md px-2 text-[12px] font-medium text-accent transition-colors hover:bg-accent/8 coarse:h-9" @click="pickerOpen = true">从图鉴选择</button>
            </div>

            <div class="sticky top-0 mt-3 border-y border-line bg-panel px-4 py-2">
              <div class="relative">
                <Search class="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-fg-3" />
                <Input v-model="query" label="搜索装备名称" placeholder="搜索装备名称" class="pl-8" />
              </div>
              <div v-if="found.length" class="mt-1 -mx-1">
                <button
                  v-for="equip in found"
                  :key="equip.index"
                  class="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] text-fg-2 transition-colors hover:bg-panel-2 hover:text-fg"
                  @click="session.setEquip(sel!.id, equip.index); query = ''"
                >
                  <EquipIcon :index="equip.index" :name="equip.name" :size="24" />
                  <span class="min-w-0 flex-1 truncate">{{ equip.name }}</span>
                  <span class="shrink-0 font-mono text-[11px] text-fg-3">{{ '★'.repeat(equip.rarity) }}</span>
                </button>
              </div>
              <p v-else-if="query.trim()" class="mt-1.5 px-1 text-[12px] text-fg-3">没有匹配的装备</p>
            </div>
          </template>
          <p v-else class="px-4 py-4 text-[12px] leading-relaxed text-fg-3">
            非装备格与容器不参与装备匹配，导出时只写检测标注。
          </p>
        </div>
      </template>

      <div class="shrink-0 space-y-2 border-t border-line p-3">
        <div
          v-if="lastExport"
          role="status"
          class="flex items-start gap-2 rounded-lg border border-ok/30 bg-ok/8 px-2 py-1.5 text-[12px] leading-relaxed text-ok"
        >
          <span class="min-w-0 flex-1">
            已导出 {{ lastExport.file }}（{{ lastExport.pages }} 页 / {{ lastExport.boxes }} 个框）
          </span>
          <button
            class="-mr-0.5 grid size-5 shrink-0 place-items-center rounded text-[13px] leading-none transition-colors hover:bg-ok/10 coarse:size-7"
            aria-label="关闭导出结果"
            @click="dismissExport"
          >
            ×
          </button>
        </div>
        <div
          v-if="failure"
          role="alert"
          class="flex items-start gap-2 rounded-lg border border-danger/30 bg-danger/8 px-2 py-1.5 text-[12px] leading-relaxed text-danger"
        >
          <span class="min-w-0 flex-1">导出失败：{{ failure }}</span>
          <button
            class="-mr-0.5 grid size-5 shrink-0 place-items-center rounded text-[13px] leading-none transition-colors hover:bg-danger/10 coarse:size-7"
            aria-label="关闭导出错误"
            @click="dismissExport"
          >
            ×
          </button>
        </div>

        <div class="rounded-lg border border-line p-2">
          <div class="flex items-baseline justify-between gap-2">
            <span class="text-[12px] font-medium">数据集</span>
            <span class="font-mono text-[11px] text-fg-3">{{ session.pages.length }} 张 · {{ session.boxes.length }} 框 · {{ named }} 格已指定装备</span>
          </div>
          <p class="mt-0.5 mb-1.5 text-[11px] leading-relaxed text-fg-3">原图与 labels 训练检测模型，装备格抠图与 cells_gt.json 训练匹配模型，在同一个包里。</p>
          <ul v-if="problems.length" class="mb-1.5 max-h-20 space-y-0.5 overflow-y-auto text-[11px] leading-relaxed text-danger">
            <li v-for="(p, i) in problems" :key="i">
              <button class="text-left transition-opacity hover:opacity-70" @click="jumpTo(p)">{{ p }}</button>
            </li>
          </ul>
          <Button class="w-full" :disabled="exporting || session.running || problems.length > 0" @click="exportDataset">
            <Download />{{ exporting ? (note ?? '正在打包…') : '导出数据集' }}
          </Button>
        </div>
      </div>
    </aside>
  </div>
  </div>

  <EquipPicker :open="pickerOpen" :current="sel?.cell?.index ?? null" @close="pickerOpen = false" @pick="pickEquip" />
</template>
