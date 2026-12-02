<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { ComponentPublicInstance } from 'vue'
import { PanelLeft } from 'lucide-vue-next'
import { usePageBitmap } from '@/composables/pageBitmap'
import { useToast } from '@/lib/toast'
import { placePopover } from '@/core/popover'
import { useModelStore } from '@/stores/model'
import { useSessionStore } from '@/stores/session'
import { theme } from '@/lib/theme'
import EquipPicker from '@/components/EquipPicker.vue'
import ExampleShot from '@/components/ExampleShot.vue'
import PlayerActions from '@/components/PlayerActions.vue'
import SlotList from '@/components/SlotList.vue'
import EquipSheet from '@/components/EquipSheet.vue'
import SlotPopover from '@/components/SlotPopover.vue'
import StageCanvas from '@/components/StageCanvas.vue'

const session = useSessionStore()
const model = useModelStore()
const toast = useToast()
const bitmap = usePageBitmap(computed(() => session.active?.file ?? null))

const wide = ref(matchMedia('(min-width: 1100px)').matches)
const single = ref(matchMedia('(max-width: 767px)').matches)

const input = ref<HTMLInputElement | null>(null)
const host = ref<HTMLElement | null>(null)
const openFor = ref<string | null>(null)
/** 面板从哪儿打开：列表行、画布浮层、移动端详情各有一份 SlotRow，只让点开的那份显示面板。 */
const openFrom = ref<'list' | 'pop' | 'sheet'>('list')
const hoverId = ref<string | null>(null)
const cellSheet = ref<string | null>(null)
const allSheet = ref(false)
const pickerFor = ref<string | null>(null)
const sheetDrag = ref(0)

/** 宽到能同时放下列表与画布时列表默认展开，窄于此默认收起。 */
const wideList = ref(matchMedia('(min-width: 1400px)').matches)
const listOpen = ref(wideList.value)

type PopRect = { x: number; y: number; w: number; h: number }

/** 画布上悬停的那一框：浮层里放它的 SlotRow，指针移进浮层就保持。 */
const popId = ref<string | null>(null)
const popRect = ref<PopRect | null>(null)
const popAbove = ref(true)
const popIn = ref(false)
const popHeight = ref(0)
const stageBox = ref<HTMLElement | null>(null)
const stageSize = ref({ w: 0, h: 0 })
/** 画布在页面里的偏移：浮层挂在根节点上，坐标要从画布换算过来。 */
const stageOrigin = ref({ x: 0, y: 0 })
let popTimer: number | null = null
let stageObserver: ResizeObserver | null = null

const POP_W = 560
const POP_GRACE = 180

watch(wideList, (v) => (listOpen.value = v))

const stageSlots = computed(() => session.drawn)
// 画布上按列表顺序给船连续编号：画布没有舰队标题，每队从 1 数会撞号。
const ships = computed(() => {
  let n = 0
  return session.grouped.fleets.flatMap((fleet) =>
    fleet.ships
      // 置信度把一艘船的格子全滤掉时，画布上不再留一个空框
      .filter((ship) => ship.cells.some((cell) => session.shownIds.has(cell.id)))
      .map((ship) => {
        n += 1
        return { key: `${ship.fleet}-${ship.ship}`, rect: ship.rect, n }
      }),
  )
})
const looseIds = computed(() => new Set(session.grouped.loose.map((slot) => slot.id)))
const shipKey = computed(() =>
  session.selectedShip ? `${session.selectedShip.fleet}-${session.selectedShip.ship}` : null,
)
const sheetSlot = computed(() => session.slots.find((s) => s.id === cellSheet.value) ?? null)
const pickerCurrent = computed(() => {
  const slot = session.slots.find((s) => s.id === pickerFor.value)
  return slot?.cell?.index ?? null
})

/** 首页背景随主题换图，只在空首页可见。 */
const bgStyle = computed(() => {
  const url = model.backgroundUrl(theme.value === 'dark' ? 'dark' : 'light')
  return url ? { backgroundImage: `url("${url}")`, backgroundSize: 'cover', backgroundPosition: 'center' } : {}
})

function track(query: string, target: { value: boolean }): void {
  const mq = matchMedia(query)
  target.value = mq.matches
  mq.addEventListener('change', (e) => (target.value = e.matches))
}

function pick(): void {
  input.value?.click()
}

async function openFiles(files: File[]): Promise<void> {
  if (!files.length) return
  await session.open(files)
  if (session.error) toast.error(session.error)
}

function onInput(e: Event): void {
  const el = e.target as HTMLInputElement
  void openFiles([...(el.files ?? [])])
  el.value = ''
}

function onDrop(e: DragEvent): void {
  e.preventDefault()
  void openFiles([...(e.dataTransfer?.files ?? [])].filter((f) => f.type.startsWith('image/')))
}

function onPaste(e: ClipboardEvent): void {
  const files = [...(e.clipboardData?.files ?? [])]
  if (files.length) void openFiles(files)
}

function onKey(e: KeyboardEvent): void {
  const el = e.target as HTMLElement | null
  if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return
  if (e.key === 'Delete') {
    if (!session.selectedId) return
    e.preventDefault()
    session.deleteSelected()
    openFor.value = null
  } else if (e.key === 'Escape') {
    openFor.value = null
    session.clearSelection()
  }
}

function onShipKey(key: string): void {
  const [fleet, ship] = key.split('-').map(Number)
  selectShipRow(fleet, ship)
}

function selectShipRow(fleet: number, ship: number): void {
  session.selectShip(fleet, ship)
}

/** 单列里列表不可见，点哪一格就打开那一件的详情：浮层里没有悬停，信息一次全给。 */
function onCellTap(id: string): void {
  session.selectSlot(id)
  if (single.value) cellSheet.value = id
}

/** 悬停只加重描边，选中交给点击与键盘。 */
function hoverSlot(id: string | null): void {
  hoverId.value = id
}

/** 换了识别结果就把浮层和换装备面板收掉，不然它们还挂在上一个结果上。 */
watch(
  () => session.activeId,
  () => {
    popId.value = null
    popRect.value = null
    hoverId.value = null
    openFor.value = null
    pickerFor.value = null
    cellSheet.value = null
  },
)

const popSlot = computed(() => (popId.value ? (session.slots.find((s) => s.id === popId.value) ?? null) : null))
const popStyle = computed(() => {
  const r = popRect.value
  const place = r ? placePopover(r, stageSize.value, { h: popHeight.value }, POP_W, popAbove.value) : null
  if (!place) return null
  return {
    left: `${stageOrigin.value.x + place.left}px`,
    top: `${stageOrigin.value.y + place.top}px`,
    width: `${place.width}px`,
  }
})

function clearPopTimer(): void {
  if (popTimer !== null) {
    clearTimeout(popTimer)
    popTimer = null
  }
}

/** 从框挪到浮层要跨过空白，留一点时间给指针；浮层里的换装备面板开着时不收。 */
function closePopSoon(): void {
  clearPopTimer()
  popTimer = window.setTimeout(() => {
    popTimer = null
    if (popIn.value || openFor.value === popId.value) return
    popId.value = null
    popRect.value = null
  }, POP_GRACE)
}

function enterPopover(): void {
  popIn.value = true
  clearPopTimer()
}

function leavePopover(): void {
  popIn.value = false
  closePopSoon()
}

/** 浮层高度由它自己量好报上来，位置才能把竖直中心对到框上。 */
function measured(height: number): void {
  popHeight.value = height
}

function onStageHover(e: { id: string | null; ship: string | null; rect: PopRect | null; above: boolean }): void {
  hoverId.value = e.id
  clearPopTimer()
  if (e.id && e.rect) {
    popId.value = e.id
    popRect.value = e.rect
    popAbove.value = e.above
    popIn.value = false
    return
  }
  if (!popIn.value) closePopSoon()
}

function toggle(id: string, from: 'list' | 'pop' | 'sheet' = 'list'): void {
  openFrom.value = from
  openFor.value = openFor.value === id ? null : id
  session.selectSlot(id)
}

function pickEquip(index: number): void {
  const id = openFor.value ?? pickerFor.value
  if (id) session.setEquip(id, index)
  openFor.value = null
  pickerFor.value = null
}

function pickFrom(id: string, index: number): void {
  openFor.value = id
  pickEquip(index)
}

function removeSlot(id: string): void {
  session.removeFrame(id)
  openFor.value = null
  cellSheet.value = null
}

function browse(id: string): void {
  pickerFor.value = id
  openFor.value = null
}


function closeSheets(): void {
  cellSheet.value = null
  allSheet.value = false
  sheetDrag.value = 0
}

function dragStart(e: PointerEvent): void {
  const start = e.clientY
  const move = (ev: PointerEvent) => (sheetDrag.value = Math.max(0, ev.clientY - start))
  const up = () => {
    if (sheetDrag.value > 96) allSheet.value = false
    sheetDrag.value = 0
    removeEventListener('pointermove', move)
    removeEventListener('pointerup', up)
  }
  addEventListener('pointermove', move)
  addEventListener('pointerup', up)
}

/** 布局切换会换掉画布节点，用函数式 ref 把尺寸与位置的观察器跟着挪过去。 */
function setStageBox(el: Element | ComponentPublicInstance | null): void {
  stageObserver?.disconnect()
  stageObserver = null
  stageBox.value = el instanceof HTMLElement ? el : null
  const node = stageBox.value
  if (!node) {
    stageSize.value = { w: 0, h: 0 }
    return
  }
  /** 值没变就不写响应式状态：ResizeObserver 与渲染互相触发会走进死循环。 */
  const sync = (): void => {
    const w = node.clientWidth
    const h = node.clientHeight
    if (w !== stageSize.value.w || h !== stageSize.value.h) stageSize.value = { w, h }
    const box = node.getBoundingClientRect()
    const root = host.value?.getBoundingClientRect()
    const x = Math.round(root ? box.left - root.left : 0)
    const y = Math.round(root ? box.top - root.top : 0)
    if (x !== stageOrigin.value.x || y !== stageOrigin.value.y) stageOrigin.value = { x, y }
  }
  sync()
  stageObserver = new ResizeObserver(sync)
  stageObserver.observe(node)
}

onMounted(() => {
    track('(min-width: 1100px)', wide)
  track('(max-width: 767px)', single)
  track('(min-width: 1400px)', wideList)

  addEventListener('keydown', onKey)
  addEventListener('paste', onPaste)
  host.value?.addEventListener('dragover', (e) => e.preventDefault())
  host.value?.addEventListener('drop', onDrop)
})

onBeforeUnmount(() => {
  removeEventListener('keydown', onKey)
  removeEventListener('paste', onPaste)
  clearPopTimer()
  stageObserver?.disconnect()
})
</script>

<template>
  <div ref="host" class="relative flex h-full min-h-0 flex-col bg-bg">
    <input ref="input" type="file" accept="image/*" class="hidden" @change="onInput" />

    <!-- 空首页 -->
    <div
      v-if="!session.active"
      class="grid min-h-0 flex-1 place-items-center overflow-y-auto bg-no-repeat p-5"
      :style="bgStyle"
    >
      <button
        type="button"
        class="w-full max-w-lg rounded-xl border border-dashed border-line-2 bg-panel p-8 text-center transition-colors hover:border-accent/40 hover:bg-panel-2/60 focus-visible:ring-2 focus-visible:ring-accent/40"
        @click="pick"
      >
        <ExampleShot class="mx-auto mb-5" />
        <span class="block text-[14px] font-medium">点击选择图片，或者粘贴/拖入截图</span>
      </button>
    </div>

    <!-- 宽屏：列表 / 画布 / 操作区 -->
    <div v-else-if="wide" class="flex min-h-0 flex-1">
      <aside v-if="listOpen" class="flex w-[clamp(480px,38vw,640px)] shrink-0 flex-col border-r border-line bg-panel">
        <p v-if="session.error" class="border-b border-danger/30 bg-danger/8 px-3 py-2 text-[12.5px] text-danger">
          {{ session.error }}
        </p>
        <SlotList
          :bitmap="bitmap"
          :groups="session.grouped"
          :shown-ids="session.shownIds"
          :selected-id="session.selectedId"
          :selected-ship="session.selectedShip"
          :open-for="openFrom === 'list' ? openFor : null"
          :hover-id="hoverId"
          @select="session.selectSlot($event)"
          @select-ship="selectShipRow"
          @remove="removeSlot"
          @toggle="toggle"
          @pick="pickFrom"
          @browse="browse"
          @close-drop="openFor = null"
          @hover="hoverSlot"
        />
      </aside>
      <div :ref="setStageBox" class="relative min-w-0 flex-1">
        <StageCanvas
          :bitmap="bitmap"
          :slots="stageSlots"
          :ships="ships"
          :loose-ids="looseIds"
          :selected-id="session.selectedId"
          :selected-ship="shipKey"
          :hot="hoverId"
          :drawable="!single"
          label="截图与识别出的装备格"
          @select="session.selectSlot($event)"
          @select-ship="onShipKey"
          @blank="session.clearSelection()"
          @draw="session.addDrawn($event)"
          @commit="session.beginEdit()"
          @move="(id, box) => session.placeFrame(id, box)"
          @hover="onStageHover"
        />
        <div
          v-if="session.running"
          class="absolute top-3 left-1/2 -translate-x-1/2 rounded-full border border-line bg-panel/95 px-3 py-1.5 text-[12px] shadow-sm"
        >
          {{ session.stage === 'classify' ? '正在分类' : session.stage === 'assets' ? '正在加载模型' : '正在检测' }}
          <span v-if="session.progress && session.progress.total" class="ml-1 font-mono tabular-nums text-fg-3">
            {{ session.progress.done }}/{{ session.progress.total }}
          </span>
        </div>
        <button
          type="button"
          class="absolute top-3 left-3 z-20 inline-flex items-center gap-1.5 rounded-full border border-line bg-panel/95 px-2.5 py-1.5 text-[12px] shadow-sm hover:bg-panel-2"
          :aria-expanded="listOpen"
          @click="listOpen = !listOpen"
        >
          <PanelLeft class="size-4" />
          全部结果
        </button>
        <p
          v-if="session.error"
          class="absolute inset-x-3 bottom-3 z-20 rounded-lg bg-danger/10 px-3 py-2 text-[12.5px] text-danger"
        >
          {{ session.error }}
        </p>
      </div>
      <aside class="w-[clamp(260px,22vw,300px)] shrink-0 overflow-y-auto border-l border-line bg-panel">
        <PlayerActions @open="pick" />
      </aside>
    </div>

    <!-- 窄屏：操作区在上，列表在左 -->
    <div v-else-if="!single" class="flex min-h-0 flex-1">
      <aside class="flex w-[clamp(360px,42vw,460px)] shrink-0 flex-col border-r border-line bg-panel">
        <div class="shrink-0 border-b border-line">
          <PlayerActions @open="pick" />
        </div>
        <p v-if="session.error" class="border-b border-danger/30 bg-danger/8 px-3 py-2 text-[12.5px] text-danger">
          {{ session.error }}
        </p>
        <SlotList
          class="min-h-0 flex-1"
          :bitmap="bitmap"
          :groups="session.grouped"
          :shown-ids="session.shownIds"
          :selected-id="session.selectedId"
          :selected-ship="session.selectedShip"
          :open-for="openFrom === 'list' ? openFor : null"
          :hover-id="hoverId"
          @select="session.selectSlot($event)"
          @select-ship="selectShipRow"
          @remove="removeSlot"
          @toggle="toggle"
          @pick="pickFrom"
          @browse="browse"
          @close-drop="openFor = null"
          @hover="hoverSlot"
        />
      </aside>
      <div :ref="setStageBox" class="relative min-w-0 flex-1">
        <StageCanvas
          :bitmap="bitmap"
          :slots="stageSlots"
          :ships="ships"
          :loose-ids="looseIds"
          :selected-id="session.selectedId"
          :selected-ship="shipKey"
          :hot="hoverId"
          drawable
          label="截图与识别出的装备格"
          @select="session.selectSlot($event)"
          @select-ship="onShipKey"
          @blank="session.clearSelection()"
          @draw="session.addDrawn($event)"
          @commit="session.beginEdit()"
          @move="(id, box) => session.placeFrame(id, box)"
          @hover="onStageHover"
        />
        <div
          v-if="session.running"
          class="absolute top-3 left-1/2 -translate-x-1/2 rounded-full border border-line bg-panel/95 px-3 py-1.5 text-[12px] shadow-sm"
        >
          正在识别
        </div>
      </div>
    </div>

    <!-- 单列：画布在上，操作区贴底 -->
    <template v-else>
      <div :ref="setStageBox" class="relative min-h-0 flex-1">
        <StageCanvas
          :bitmap="bitmap"
          :slots="stageSlots"
          :ships="ships"
          :loose-ids="looseIds"
          :selected-id="session.selectedId"
          :selected-ship="shipKey"
          :hot="hoverId"
          label="截图与识别出的装备格"
          @select="onCellTap($event)"
          @select-ship="onShipKey"
          @blank="session.clearSelection()"
          @hover="onStageHover"
        />
        <button
          type="button"
          class="absolute top-3 left-3 z-20 inline-flex items-center gap-1.5 rounded-full border border-line bg-panel/95 px-2.5 py-1.5 text-[12px] shadow-sm hover:bg-panel-2"
          @click="allSheet = true"
        >
          <PanelLeft class="size-4" />
          全部结果
        </button>
        <p
          v-if="session.error"
          class="absolute inset-x-3 bottom-3 z-20 rounded-lg bg-danger/10 px-3 py-2 text-[12.5px] text-danger"
        >
          {{ session.error }}
        </p>
        <p
          v-if="session.active && stageSlots.length"
          class="pointer-events-none absolute top-3 right-3 z-10 rounded-full border border-line bg-panel/90 px-2.5 py-1 text-[11.5px] text-fg-2 shadow-sm"
        >
          点击装备格查看详情
        </p>
        <div
          v-if="session.running"
          class="absolute top-3 left-1/2 -translate-x-1/2 rounded-full border border-line bg-panel/95 px-3 py-1.5 text-[12px] shadow-sm"
        >
          正在识别
        </div>
      </div>
      <div class="shrink-0 border-t border-line bg-panel">
        <PlayerActions @open="pick" />
      </div>
    </template>

    <!-- 移动端：单件装备详情。装配四格挤在浮窗里没有位置放属性，改成一次只看一件。 -->
    <div
      v-if="sheetSlot"
      class="fixed inset-0 z-50 flex items-center justify-center bg-fg/25 px-3"
      @click.self="closeSheets()"
    >
      <EquipSheet
        :slot="sheetSlot"
        :bitmap="bitmap"
        :selected="sheetSlot.id === session.selectedId"
        :open="openFrom === 'sheet' && openFor === sheetSlot.id"
        @select="onCellTap(sheetSlot.id)"
        @remove="removeSlot(sheetSlot.id)"
        @toggle="toggle(sheetSlot.id, 'sheet')"
        @pick="pickEquip($event)"
        @browse="browse(sheetSlot.id)"
        @close="openFor = null"
      />
    </div>

    <!-- 移动端：全部结果 -->
    <div v-if="allSheet" class="fixed inset-0 z-40 bg-fg/25" @click.self="closeSheets()">
      <div
        class="absolute inset-x-0 bottom-0 flex h-[78vh] flex-col rounded-t-xl border-t border-line bg-panel"
        :style="{ transform: `translateY(${sheetDrag}px)` }"
      >
        <div class="shrink-0 cursor-grab touch-none border-b border-line px-3 pt-2 pb-1" @pointerdown="dragStart">
          <div class="mx-auto h-1 w-10 rounded-full bg-line-2" />
          <p class="mt-1.5 pb-1 text-[12.5px] font-medium">全部结果</p>
        </div>
        <SlotList
          class="min-h-0 flex-1"
          :bitmap="bitmap"
          :groups="session.grouped"
          :shown-ids="session.shownIds"
          :selected-id="session.selectedId"
          :selected-ship="session.selectedShip"
          :open-for="openFrom === 'list' ? openFor : null"
          :hover-id="hoverId"
          @select="onCellTap($event)"
          @select-ship="selectShipRow"
          @remove="removeSlot"
          @toggle="toggle"
          @pick="pickFrom"
          @browse="browse"
          @close-drop="openFor = null"
          @hover="hoverSlot"
        />
      </div>
    </div>

    <EquipPicker
      :open="pickerFor !== null"
      :current="pickerCurrent"
      @close="pickerFor = null"
      @pick="pickEquip"
    />

    <!-- 画布上悬停那一格的详情：宽窄与移动版同一套，靠鼠标进入浮层保持。 -->
    <SlotPopover
      v-if="popSlot && popStyle"
      :slot="popSlot"
      :bitmap="bitmap"
      :selected="popSlot.id === session.selectedId"
      :open="openFrom === 'pop' && openFor === popSlot.id"
      :place="popStyle"
      @select="session.selectSlot(popSlot.id)"
      @remove="removeSlot(popSlot.id)"
      @toggle="toggle(popSlot.id, 'pop')"
      @pick="pickFrom(popSlot.id, $event)"
      @browse="browse(popSlot.id)"
      @close="openFor = null"
      @enter="enterPopover"
      @leave="leavePopover"
      @measure="measured"
    />
  </div>
</template>
