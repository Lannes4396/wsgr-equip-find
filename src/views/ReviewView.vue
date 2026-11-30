<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  ChevronRight,
  Download,
  FolderPlus,
  ImagePlus,
  LayoutGrid,
  Redo2,
  ScanSearch,
  Trash2,
  Undo2,
  X,
} from 'lucide-vue-next'
import { clampBox } from '@/core/edit'
import type { Box, FrameId, Slot } from '@/core/types'
import { useExport } from '@/composables/export'
import { slotLabel } from '@/lib/labels'
import { usePageBitmap } from '@/composables/pageBitmap'
import { useToast } from '@/lib/toast'
import { pageSlots, useSessionStore } from '@/stores/session'
import Button from '@/components/ui/Button.vue'
import Segmented from '@/components/ui/Segmented.vue'
import CoordInput from '@/components/CoordInput.vue'
import CropThumb from '@/components/CropThumb.vue'
import EquipDrop from '@/components/EquipDrop.vue'
import EquipIcon from '@/components/EquipIcon.vue'
import EquipPicker from '@/components/EquipPicker.vue'
import PageThumb from '@/components/PageThumb.vue'
import StageCanvas from '@/components/StageCanvas.vue'

const session = useSessionStore()
const toast = useToast()
const exporter = useExport()
const bitmap = usePageBitmap(computed(() => session.active?.file ?? null))

const MODES = [
  { value: 'box', label: '定框' },
  { value: 'grid', label: '核对' },
]
const CLS = [
  { value: '0', label: '装' },
  { value: '1', label: '空' },
  { value: '2', label: '容' },
]

const mode = ref<'box' | 'grid'>('box')
const input = ref<HTMLInputElement | null>(null)
const folder = ref<HTMLInputElement | null>(null)
const list = ref<HTMLElement | null>(null)
const collapsed = ref(new Set<string>())
const drop = ref<{ pageId: string; id: FrameId; el: HTMLElement } | null>(null)
const pickerFor = ref<{ pageId: string; id: FrameId } | null>(null)
const hoverRow = ref<FrameId | null>(null)

const rows = computed(() => session.slots)
const stageSlots = computed(() => rows.value.map((slot, i) => ({ ...slot, n: i + 1 })))
const pickerCurrent = computed(() => {
  const at = pickerFor.value
  if (!at) return null
  const page = session.pages.find((p) => p.id === at.pageId)
  return page ? (pageSlots(page).find((s) => s.id === at.id)?.cell?.index ?? null) : null
})

const sections = computed(() =>
  session.pages.map((page) => ({ page, cells: pageSlots(page).filter((s) => s.box.cls !== 2) })),
)
const emptyBoxes = computed(() => mode.value === 'grid' && session.active && session.active.detect.length === 0)

const dropCandidates = computed(() => {
  const at = drop.value
  if (!at) return []
  const page = session.pages.find((p) => p.id === at.pageId)
  return page ? (pageSlots(page).find((s) => s.id === at.id)?.cell?.top5 ?? []) : []
})
const dropCurrent = computed(() => {
  const at = drop.value
  if (!at) return null
  const page = session.pages.find((p) => p.id === at.pageId)
  return page ? (pageSlots(page).find((s) => s.id === at.id)?.cell?.index ?? null) : null
})

function setMode(next: string): void {
  mode.value = next === 'grid' ? 'grid' : 'box'
  session.clearSelection()
}

function openFiles(files: File[]): void {
  if (!files.length) return
  void session.open(files, true)
}

function onInput(e: Event): void {
  const el = e.target as HTMLInputElement
  const files = [...(el.files ?? [])]
  el.value = ''
  openFiles(files)
}

function toggleSection(id: string): void {
  const next = new Set(collapsed.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  collapsed.value = next
}

function place(id: FrameId, box: Box): void {
  const page = session.active
  if (!page) return
  session.beginEdit()
  session.placeFrame(id, clampBox(box, page.width, page.height))
}

function setX(id: FrameId, x: number): void {
  const slot = rows.value.find((s) => s.id === id)
  if (!slot) return
  place(id, { ...slot.box, x0: x, x1: x + (slot.box.x1 - slot.box.x0) })
}

function setY(id: FrameId, y: number): void {
  const slot = rows.value.find((s) => s.id === id)
  if (!slot) return
  place(id, { ...slot.box, y0: y, y1: y + (slot.box.y1 - slot.box.y0) })
}

function setW(id: FrameId, w: number): void {
  const slot = rows.value.find((s) => s.id === id)
  if (!slot) return
  place(id, { ...slot.box, x1: slot.box.x0 + Math.max(4, w) })
}

function setH(id: FrameId, h: number): void {
  const slot = rows.value.find((s) => s.id === id)
  if (!slot) return
  place(id, { ...slot.box, y1: slot.box.y0 + Math.max(4, h) })
}

function select(id: FrameId): void {
  session.selectSlot(id)
}

function remove(id: FrameId): void {
  session.removeFrame(id)
  drop.value = null
}

async function detectPage(): Promise<void> {
  await session.detect(session.activeId)
  if (session.error) toast.error(session.error)
}

async function fixLayout(): Promise<void> {
  await session.applyLayout()
  if (session.error) toast.error(session.error)
}

function openCell(e: MouseEvent, pageId: string, slot: Slot): void {
  if (session.activeId !== pageId) session.selectPage(pageId)
  drop.value = { pageId, id: slot.id, el: e.currentTarget as HTMLElement }
}

function pickCell(index: number): void {
  const at = drop.value ?? pickerFor.value
  if (!at) return
  if (session.activeId !== at.pageId) session.selectPage(at.pageId)
  session.setEquip(at.id, index)
  const el = drop.value?.el ?? null
  drop.value = null
  pickerFor.value = null
  void nextTick(() => el?.focus())
}

function browseFromDrop(): void {
  if (drop.value) pickerFor.value = { pageId: drop.value.pageId, id: drop.value.id }
  drop.value = null
}

function gridKey(e: KeyboardEvent): void {
  if (e.key === 'Enter') {
    e.preventDefault()
    ;(e.currentTarget as HTMLElement).click()
    return
  }
  const dirs: Record<string, 'up' | 'down' | 'left' | 'right'> = {
    ArrowUp: 'up',
    ArrowDown: 'down',
    ArrowLeft: 'left',
    ArrowRight: 'right',
  }
  const dir = dirs[e.key]
  if (!dir) return
  const cells = [...document.querySelectorAll<HTMLElement>('[data-cell]')]
  const cur = document.activeElement as HTMLElement | null
  if (!cur || !cells.includes(cur)) return
  e.preventDefault()
  const here = cur.getBoundingClientRect()
  let best: HTMLElement | null = null
  let bestScore = Number.POSITIVE_INFINITY
  for (const el of cells) {
    if (el === cur) continue
    const r = el.getBoundingClientRect()
    const dx = r.left + r.width / 2 - (here.left + here.width / 2)
    const dy = r.top + r.height / 2 - (here.top + here.height / 2)
    const along = dir === 'left' ? -dx : dir === 'right' ? dx : dir === 'up' ? -dy : dy
    if (along <= 8) continue
    const across = dir === 'left' || dir === 'right' ? Math.abs(dy) : Math.abs(dx)
    const score = along + across * 3
    if (score < bestScore) {
      bestScore = score
      best = el
    }
  }
  best?.focus()
}

function onKey(e: KeyboardEvent): void {
  const el = e.target as HTMLElement | null
  if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return
  if (mode.value !== 'box') return
  const meta = e.ctrlKey || e.metaKey
  if (meta && e.key.toLowerCase() === 'z') {
    e.preventDefault()
    if (e.shiftKey) session.redo()
    else session.undo()
  } else if (meta && e.key.toLowerCase() === 'y') {
    e.preventDefault()
    session.redo()
  } else if (e.key === 'Delete' || e.key === 'Backspace') {
    if (!session.selectedId) return
    e.preventDefault()
    session.deleteSelected()
  } else if (e.key === 'Escape') {
    session.clearSelection()
    drop.value = null
  }
}

watch(
  () => session.selectedId,
  (id) => {
    if (!id) return
    void nextTick(() => {
      list.value?.querySelector(`[data-box="${id}"]`)?.scrollIntoView({ block: 'nearest' })
    })
  },
)

onMounted(() => addEventListener('keydown', onKey))
onBeforeUnmount(() => removeEventListener('keydown', onKey))
</script>

<template>
  <div class="flex h-full min-h-0 flex-col bg-bg">
    <input ref="input" type="file" accept="image/*" class="hidden" @change="onInput" />
    <input ref="folder" type="file" accept="image/*" multiple webkitdirectory class="hidden" @change="onInput" />

    <div class="flex h-12 shrink-0 items-center gap-3 border-b border-line bg-panel px-3">
      <Segmented v-if="session.pages.length" :model-value="mode" :options="MODES" @update:model-value="setMode" />
      <div class="flex items-center gap-1.5">
        <Button variant="ghost" size="sm" @click="input?.click()">
          <ImagePlus />
          添加图片
        </Button>
        <Button variant="ghost" size="sm" @click="folder?.click()">
          <FolderPlus />
          导入文件夹
        </Button>
      </div>

      <template v-if="mode === 'box' && session.pages.length">
        <span class="h-4 w-px bg-line" />
        <Button variant="outline" size="sm" :disabled="session.running" @click="detectPage">
          <ScanSearch />
          检测这一页
        </Button>
        <Button variant="outline" size="sm" :disabled="session.running" @click="fixLayout">
          <LayoutGrid />
          按游戏布局修正
        </Button>
        <div class="flex items-center gap-0.5">
          <Button variant="ghost" size="icon-sm" aria-label="撤销" :disabled="!session.history.length" @click="session.undo()">
            <Undo2 />
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label="重做" :disabled="!session.future.length" @click="session.redo()">
            <Redo2 />
          </Button>
        </div>
      </template>

      <div v-if="mode === 'grid'" class="ml-auto flex items-center gap-2">
        <span v-if="exporter.exporting.value" class="text-[12px] text-fg-3">{{ exporter.note.value }}</span>
        <Button
          variant="default"
          size="sm"
          :disabled="exporter.exporting.value || exporter.problems.value.length > 0 || !session.pages.length"
          @click="exporter.exportDataset()"
        >
          <Download />
          导出数据集
        </Button>
      </div>
    </div>

    <p v-if="session.error" class="border-b border-danger/30 bg-danger/8 px-3 py-2 text-[12.5px] text-danger">
      {{ session.error }}
    </p>

    <div v-if="!session.pages.length" class="grid min-h-0 flex-1 place-items-center p-6">
      <div class="w-full max-w-md rounded-xl border border-dashed border-line-2 bg-panel p-6 text-center">
        <p class="text-[14px] font-medium">先添加要标注的截图</p>
        <p class="mt-1 text-[12.5px] leading-relaxed text-fg-3">
          加进来会自动跑一次检测。定完框去「核对」逐格确认分类，最后导出数据集。
        </p>
        <div class="mt-4 flex justify-center gap-2">
          <Button variant="default" @click="input?.click()">
            <ImagePlus />
            添加图片
          </Button>
          <Button variant="secondary" @click="folder?.click()">
            <FolderPlus />
            导入文件夹
          </Button>
        </div>
      </div>
    </div>

    <div v-else-if="mode === 'box'" class="flex min-h-0 flex-1">
      <div class="flex w-16 shrink-0 flex-col gap-1.5 overflow-y-auto border-r border-line bg-panel p-1.5">
        <button
          v-for="page in session.pages"
          :key="page.id"
          type="button"
          class="group relative grid place-items-center rounded-md p-0.5"
          :class="page.id === session.activeId ? 'bg-accent/10 ring-1 ring-accent/40' : 'hover:bg-panel-2'"
          :aria-label="page.file.name"
          @click="session.selectPage(page.id)"
        >
          <PageThumb :file="page.file" :height="36" :max-width="48" />
          <span
            class="absolute -top-1 -right-1 hidden rounded-full bg-panel text-fg-3 group-hover:block hover:text-danger"
            @click.stop="session.removePage(page.id)"
          >
            <X class="size-3" />
          </span>
        </button>
      </div>

      <div class="relative min-w-0 flex-1">
        <StageCanvas
          :bitmap="bitmap"
          :slots="stageSlots"
          :selected-id="session.selectedId"
          :hot="hoverRow"
          mode="edit"
          drawable
          label="当前页与它的全部框"
          @select="select"
          @blank="session.clearSelection()"
          @draw="session.addDrawn($event)"
          @commit="session.beginEdit()"
          @move="(id, box) => session.placeFrame(id, box)"
        />
      </div>

      <div ref="list" class="w-[380px] shrink-0 overflow-y-auto border-l border-line bg-panel">
        <p class="sticky top-0 z-1 border-b border-line bg-panel px-2 py-1.5 text-[11.5px] text-fg-3">
          {{ rows.length }} 个框 · 滚轮改数值 · Delete 删框
        </p>
        <div
          v-for="(slot, i) in rows"
          :key="slot.id"
          :data-box="slot.id"
          class="flex h-8 items-center gap-1 border-b border-line/60 px-1.5"
          :class="slot.id === session.selectedId ? 'bg-accent/8' : 'hover:bg-panel-2'"
          @click="select(slot.id)"
          @pointerenter="hoverRow = slot.id"
          @pointerleave="hoverRow = null"
        >
          <span class="w-4 shrink-0 text-right font-mono text-[11px] tabular-nums text-fg-3">{{ i + 1 }}</span>
          <span class="grid h-6 w-8 shrink-0 place-items-center overflow-hidden rounded bg-panel-2">
            <CropThumb v-if="bitmap" :bitmap="bitmap" :box="slot.box" :height="24" />
          </span>
          <Segmented
            :model-value="String(slot.box.cls)"
            :options="CLS"
            size="sm"
            class="shrink-0"
            @update:model-value="session.setCls(slot.id, Number($event))"
          />
          <CoordInput :value="slot.box.x0" label="X" :min="0" @commit="setX(slot.id, $event)" />
          <CoordInput :value="slot.box.y0" label="Y" :min="0" @commit="setY(slot.id, $event)" />
          <CoordInput :value="slot.box.x1 - slot.box.x0" label="宽" :min="4" @commit="setW(slot.id, $event)" />
          <CoordInput :value="slot.box.y1 - slot.box.y0" label="高" :min="4" @commit="setH(slot.id, $event)" />
          <Button variant="ghost" size="icon-xs" :aria-label="`删掉第 ${i + 1} 个框`" @click.stop="remove(slot.id)">
            <Trash2 />
          </Button>
        </div>
        <p v-if="!rows.length" class="px-3 py-8 text-center text-[12.5px] text-fg-3">
          这一页还没有框。画布空白处拖一个出来，或者点上面的「检测这一页」。
        </p>
      </div>
    </div>

    <div v-else class="min-h-0 flex-1 overflow-y-auto px-4 py-3">
      <div class="max-w-[1000px]">
        <p v-if="emptyBoxes" class="mb-3 rounded-lg border border-warn/30 bg-warn/8 px-3 py-2 text-[12.5px] text-warn">
          这一页还没定框，先去「定框」跑一次检测。
          <button type="button" class="ml-1 underline underline-offset-2" @click="setMode('box')">回到定框</button>
        </p>
        <p v-if="exporter.problems.value.length" class="mb-3 rounded-lg border border-warn/30 bg-warn/8 px-3 py-2 text-[12.5px] text-warn">
          还有 {{ exporter.problems.value.length }} 处没对好，修完才能导出：
          <span class="block pt-1 font-mono text-[11.5px] leading-relaxed">{{ exporter.problems.value.slice(0, 4).join('；') }}</span>
        </p>

        <section v-for="section in sections" :key="section.page.id" class="mb-4">
          <button
            type="button"
            class="flex w-full items-center gap-1.5 border-b border-line pb-1 text-left"
            :aria-expanded="!collapsed.has(section.page.id)"
            @click="toggleSection(section.page.id)"
          >
            <ChevronRight
              class="size-3.5 text-fg-3 transition-transform"
              :class="collapsed.has(section.page.id) ? '' : 'rotate-90'"
            />
            <span class="text-[12.5px] font-medium">{{ section.page.file.name }}</span>
            <span class="text-[12px] text-fg-3">· {{ section.cells.length }} 格</span>
          </button>
          <div v-if="!collapsed.has(section.page.id)" class="mt-3 grid grid-cols-[repeat(auto-fill,96px)] gap-3">
            <button
              v-for="cell in section.cells"
              :key="cell.id"
              type="button"
              data-cell
              class="relative grid size-24 place-items-center overflow-hidden rounded-lg border border-line bg-panel-2 outline-none focus-visible:ring-2 focus-visible:ring-accent"
              :aria-label="`${section.page.file.name} 中的一格，当前 ${cell.cell ? slotLabel(cell.cell.index, cell.cell.name) : '未分类'}`"
              @click="openCell($event, section.page.id, cell)"
              @keydown="gridKey"
            >
              <CropThumb
                v-if="section.page.id === session.activeId && bitmap"
                :bitmap="bitmap"
                :box="cell.box"
                :height="96"
              />
              <PageThumb v-else :file="section.page.file" :height="96" :max-width="96" />
              <span class="absolute inset-x-0 bottom-0 flex items-center gap-1 bg-panel/90 px-1 py-0.5">
                <EquipIcon
                  v-if="cell.cell"
                  :index="cell.cell.index"
                  :name="slotLabel(cell.cell.index, cell.cell.name)"
                  :size="16"
                  :radius="3"
                />
                <span class="min-w-0 truncate text-[10.5px]">
                  {{ cell.cell ? slotLabel(cell.cell.index, cell.cell.name) : '未分类' }}
                </span>
                <span v-if="cell.cell" class="ml-auto shrink-0 font-mono text-[10px] tabular-nums text-fg-3">
                  {{ (cell.cell.score * 100).toFixed(0) }}
                </span>
              </span>
            </button>
          </div>
        </section>
      </div>
    </div>

    <EquipDrop
      v-if="drop"
      :anchor="drop.el"
      :candidates="dropCandidates"
      :current="dropCurrent"
      @pick="pickCell"
      @browse="browseFromDrop"
      @close="drop = null"
    />
    <EquipPicker :open="pickerFor !== null" :current="pickerCurrent" @close="pickerFor = null" @pick="pickCell" />
  </div>
</template>
