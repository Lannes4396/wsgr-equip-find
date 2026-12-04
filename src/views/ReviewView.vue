<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  ChevronRight,
  Download,
  FolderPlus,
  ImagePlus,
  LayoutGrid,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-vue-next'
import { clampBox } from '@/core/edit'
import type { Box, FrameId, Slot } from '@/core/types'
import { useExport } from '@/composables/export'
import { usePageBitmap } from '@/composables/pageBitmap'
import { useToast } from '@/lib/toast'
import { pageSlots } from '@/core/slots'
import { useReviewSessionStore } from '@/stores/session'
import Button from '@/components/ui/Button.vue'
import Segmented from '@/components/ui/Segmented.vue'
import CoordInput from '@/components/CoordInput.vue'
import CropThumb from '@/components/CropThumb.vue'
import EquipDrop from '@/components/EquipDrop.vue'
import EquipPicker from '@/components/EquipPicker.vue'
import PageThumb from '@/components/PageThumb.vue'
import SlotGrid from '@/components/SlotGrid.vue'
import StageCanvas from '@/components/StageCanvas.vue'

const session = useReviewSessionStore()
const toast = useToast()
const exporter = useExport(session)
const bitmap = usePageBitmap(computed(() => session.active?.file ?? null))

const MODES = [
  { value: 'box', label: '目标识别' },
  { value: 'grid', label: '图像分类' },
]
const mode = ref<'box' | 'grid'>('box')
const input = ref<HTMLInputElement | null>(null)
const folder = ref<HTMLInputElement | null>(null)
const list = ref<HTMLElement | null>(null)
const collapsed = ref(new Set<string>())
const drop = ref<{
  pageId: string
  id: FrameId
  el: HTMLElement
  at: { left: number; top: number; up: boolean }
} | null>(null)
const pickerFor = ref<{ pageId: string; id: FrameId } | null>(null)
/** 列表不再靠点击选中：指到哪一行，哪一行就是选中的框。 */
function hoverRow(id: FrameId): void {
  if (session.selectedId === id) return
  session.selectSlot(id)
}

/** 画布上指到哪个框，列表就滚到那一行并选中它。 */
function onStageHover(e: { id: string | null }): void {
  if (!e.id || e.id === session.selectedId) return
  session.selectSlot(e.id)
  void nextTick(() => {
    list.value?.querySelector(`[data-box="${e.id}"]`)?.scrollIntoView({ block: 'center' })
  })
}

const rows = computed(() => session.slots)
const stageSlots = computed(() => rows.value.map((slot, i) => ({ ...slot, n: i + 1 })))

/** 按舰队与船分组，一艘船的格子连着看；自定义装备单独一组。 */
const groups = computed(() => {
  const { fleets, loose } = session.grouped
  const out = fleets.flatMap((fleet) =>
    fleet.ships.map((ship) => ({
      key: `f${fleet.fleet}s${ship.ship}`,
      label: `舰队 ${fleet.fleet + 1} · 船 ${ship.ship + 1}`,
      rows: ship.cells,
    })),
  )
  if (loose.length) out.push({ key: 'loose', label: '自定义装备', rows: loose })
  return out
})
const pickerCurrent = computed(() => {
  const at = pickerFor.value
  if (!at) return null
  const page = session.pages.find((p) => p.id === at.pageId)
  return page ? (pageSlots(page).find((s) => s.id === at.id)?.cell?.index ?? null) : null
})

const sections = computed(() =>
  session.pages.map((page) => ({ page, cells: pageSlots(page) })),
)
const emptyBoxes = computed(() => mode.value === 'grid' && session.active && session.active.detect.length === 0)

const dropCandidates = computed(() => {
  const at = drop.value
  if (!at) return []
  const page = session.pages.find((p) => p.id === at.pageId)
  return page ? (pageSlots(page).find((s) => s.id === at.id)?.cell?.cands ?? []) : []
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
  // 进分类视图就把还没结果的框补上：调过框位置的、刚画的都在这一步重算。
  if (mode.value === 'grid') void session.classifyMissing()
}

function openFiles(files: File[]): void {
  if (!files.length) return
  // 标注页只修检测：批次导入不跑分类，几十张图逐格分类太慢，分类结果也不在这里显示。
  void session.open(files, true, false)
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

function place(id: FrameId, box: Box, field: string): void {
  const page = session.active
  if (!page) return
  session.beginEdit(`${id}:${field}`)
  session.placeFrame(id, clampBox(box, page.width, page.height))
}

function setX(id: FrameId, x: number): void {
  const slot = rows.value.find((s) => s.id === id)
  if (!slot) return
  place(id, { ...slot.box, x0: x, x1: x + (slot.box.x1 - slot.box.x0) }, 'x')
}

function setY(id: FrameId, y: number): void {
  const slot = rows.value.find((s) => s.id === id)
  if (!slot) return
  place(id, { ...slot.box, y0: y, y1: y + (slot.box.y1 - slot.box.y0) }, 'y')
}

function setW(id: FrameId, w: number): void {
  const slot = rows.value.find((s) => s.id === id)
  if (!slot) return
  place(id, { ...slot.box, x1: slot.box.x0 + Math.max(4, w) }, 'w')
}

function setH(id: FrameId, h: number): void {
  const slot = rows.value.find((s) => s.id === id)
  if (!slot) return
  place(id, { ...slot.box, y1: slot.box.y0 + Math.max(4, h) }, 'h')
}

function select(id: FrameId): void {
  session.selectSlot(id)
}

function remove(id: FrameId): void {
  session.removeFrame(id)
  drop.value = null
}

async function fixLayout(): Promise<void> {
  await session.applyLayout()
  if (session.error) toast.error(session.error)
}

/** 丢掉布局修正与全部手工改动，回到检测结果。 */
function resetAll(): void {
  session.resetEdits()
}

const DROP_W = 320

function openCell(e: MouseEvent, pageId: string, slot: Slot): void {
  if (session.activeId !== pageId) session.selectPage(pageId)
  const el = e.currentTarget as HTMLElement
  const r = el.getBoundingClientRect()
  const up = window.innerHeight - r.bottom < 340
  drop.value = {
    pageId,
    id: slot.id,
    el,
    at: {
      left: Math.min(Math.max(8, r.left), window.innerWidth - DROP_W - 8),
      top: up ? r.top - 6 : r.bottom + 6,
      up,
    },
  }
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

onMounted(() => {
  addEventListener('keydown', onKey)
  // 标注页自己一份数据集，跟识别页各存各的
  void session.restore()
})
onBeforeUnmount(() => removeEventListener('keydown', onKey))
</script>

<template>
  <div class="flex h-full min-h-0 flex-col bg-bg">
    <input ref="input" type="file" accept="image/*" class="hidden" @change="onInput" />
    <input ref="folder" type="file" accept="image/*" multiple webkitdirectory class="hidden" @change="onInput" />

    <div class="flex h-14 shrink-0 items-center justify-center border-b border-line bg-panel px-3">
      <Segmented
        v-if="session.pages.length"
        :model-value="mode"
        :options="MODES"
        size="xl"
        stretch
        class="max-w-[720px]"
        @update:model-value="setMode"
      />
    </div>

    <p v-if="session.error" class="border-b border-danger/30 bg-danger/8 px-3 py-2 text-[12.5px] text-danger">
      {{ session.error }}
    </p>

    <div v-if="!session.pages.length" class="grid min-h-0 flex-1 place-items-center p-6">
      <div class="w-full max-w-md rounded-xl border border-dashed border-line-2 bg-panel p-6 text-center">
        <p class="text-[14px] font-medium">先添加要标注的截图</p>
        <p class="mt-1 text-[12.5px] leading-relaxed text-fg-3">
          加进来会自动跑一次检测。去「图像分类」逐格确认分类，最后导出数据集。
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

    <div v-else class="flex min-h-0 flex-1">
      <template v-if="mode === 'box'">
      <div class="flex w-[168px] shrink-0 flex-col border-r border-line bg-panel">
        <div class="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2">
          <button
            v-for="page in session.pages"
            :key="page.id"
            type="button"
            class="group relative grid place-items-center rounded-md p-0.5"
            :class="page.id === session.activeId ? 'bg-accent/10 ring-1 ring-accent/40' : 'hover:bg-panel-2'"
            :aria-label="page.file.name"
            @click="session.selectPage(page.id)"
          >
            <PageThumb :file="page.file" :height="72" :max-width="144" />
            <span
              class="absolute -top-1 -right-1 hidden rounded-full bg-panel text-fg-3 group-hover:block hover:text-danger"
              @click.stop="session.removePage(page.id)"
            >
              <X class="size-3" />
            </span>
          </button>
        </div>
        <div class="flex flex-col gap-1 border-t border-line p-1.5">
          <Button variant="ghost" size="sm" @click="input?.click()">
            <ImagePlus />
            添加图片
          </Button>
          <Button variant="ghost" size="sm" @click="folder?.click()">
            <FolderPlus />
            导入文件夹
          </Button>
        </div>
      </div>

      <div class="relative min-w-0 flex-1">
        <StageCanvas
          :bitmap="bitmap"
          :slots="stageSlots"
          :selected-id="session.selectedId"
          mode="edit"
          drawable
          dim-others
          plain
          label="当前页与它的全部框"
          @select="select"
          @hover="onStageHover"
          @blank="session.clearSelection()"
          @draw="session.addDrawn($event)"
          @commit="session.beginEdit()"
          @move="(id, box) => session.placeFrame(id, box)"
        />
      </div>

      <div ref="list" class="w-[620px] shrink-0 overflow-y-auto border-l border-line bg-panel">
        <div class="sticky top-0 z-1 flex flex-col gap-1.5 border-b border-line bg-panel px-3">
          <div class="flex gap-2">
            <Button variant="outline" size="sm" :disabled="session.running" @click="fixLayout">
              <LayoutGrid />
              按游戏布局修正
            </Button>
            <Button variant="ghost" size="sm" :disabled="session.running || !session.active" @click="resetAll">
              <RotateCcw />
              撤回全部改动
            </Button>
          </div>
          <p class="text-[11.5px] leading-relaxed text-fg-3">
            Ctrl+Z 撤销，Ctrl+Shift+Z 重做，Delete 删框；输入框上滚一格改 1 像素，按住 Shift 改 10 像素。
          </p>
        </div>
        <template v-for="group in groups" :key="group.key">
          <p
            v-if="group.rows.length"
            class="flex items-center gap-1.5 border-b border-line/60 bg-panel-2 px-3 py-1 text-[11.5px] text-fg-3"
          >
            {{ group.label }}
            <span class="tabular-nums">{{ group.rows.length }} 个</span>
          </p>
          <div
            v-for="(slot, i) in group.rows"
            :key="slot.id"
            :data-box="slot.id"
            class="flex h-[92px] items-center gap-2 border-b border-line/60 px-3"
            :class="slot.id === session.selectedId ? 'bg-accent/8' : 'hover:bg-panel-2'"
            @pointerenter="hoverRow(slot.id)"
          >
            <span class="w-5 shrink-0 text-right font-mono text-[12px] tabular-nums text-fg-3">{{ i + 1 }}</span>
            <span class="grid h-[80px] w-[100px] shrink-0 place-items-center overflow-hidden rounded bg-panel-2">
              <CropThumb v-if="bitmap" :bitmap="bitmap" :box="slot.box" :height="80" :max-width="100" />
            </span>
            <div class="flex min-w-0 flex-1 items-center gap-2">
              <CoordInput :value="slot.box.x0" label="X" :min="0" class="min-w-[64px] flex-1" @commit="setX(slot.id, $event)" />
              <CoordInput :value="slot.box.y0" label="Y" :min="0" class="min-w-[64px] flex-1" @commit="setY(slot.id, $event)" />
              <CoordInput
                :value="slot.box.x1 - slot.box.x0"
                label="宽"
                :min="4"
                class="min-w-[64px] flex-1"
                @commit="setW(slot.id, $event)"
              />
              <CoordInput
                :value="slot.box.y1 - slot.box.y0"
                label="高"
                :min="4"
                class="min-w-[64px] flex-1"
                @commit="setH(slot.id, $event)"
              />
            </div>
            <Button variant="ghost" size="icon-xs" :aria-label="`删掉这艘船的第 ${i + 1} 格`" @click.stop="remove(slot.id)">
              <Trash2 />
            </Button>
          </div>
        </template>
        <p v-if="!rows.length" class="px-3 py-8 text-center text-[12.5px] text-fg-3">
          这一页还没有框。在画布空白处拖一个出来。
        </p>
      </div>
      </template>

      <div v-else class="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        <div class="mx-auto w-full max-w-[1280px]">
          <div class="mb-3 flex items-center justify-between gap-3">
            <p class="text-[11.5px] text-fg-3">点格子上的分类结果换装备；方向键换格，Enter 打开候选。</p>
            <div class="flex items-center gap-2">
              <span v-if="exporter.exporting.value" class="text-[12px] text-fg-3">{{ exporter.note.value }}</span>
              <Button
                variant="default"
                size="sm"
                :disabled="exporter.exporting.value || exporter.problems.value.length > 0"
                @click="exporter.exportDataset()"
              >
                <Download />
                导出数据集
              </Button>
            </div>
          </div>
          <p v-if="emptyBoxes" class="mb-3 rounded-lg border border-warn/30 bg-warn/8 px-3 py-2 text-[12.5px] text-warn">
            这一页还没有框，先去「目标识别」加框。
            <button type="button" class="ml-1 underline underline-offset-2" @click="setMode('box')">回到目标识别</button>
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
          <SlotGrid
            v-if="!collapsed.has(section.page.id)"
            :page="section.page"
            :cells="section.cells"
            @open="(event, cell) => openCell(event, section.page.id, cell)"
            @key="gridKey"
          />
        </section>
      </div>
    </div>
    </div>

    <EquipDrop
      v-if="drop"
      :at="drop.at"
      :candidates="dropCandidates"
      :current="dropCurrent"
      @pick="pickCell"
      @browse="browseFromDrop"
      @close="drop = null"
    />
    <EquipPicker :open="pickerFor !== null" :current="pickerCurrent" @close="pickerFor = null" @pick="pickCell" />
  </div>
</template>
