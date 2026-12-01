<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ImagePlus } from 'lucide-vue-next'
import { usePageBitmap } from '@/composables/pageBitmap'
import { useShare } from '@/composables/share'
import { useToast } from '@/lib/toast'
import { useSessionStore } from '@/stores/session'
import Button from '@/components/ui/Button.vue'
import EquipPicker from '@/components/EquipPicker.vue'
import ExampleShot from '@/components/ExampleShot.vue'
import PlayerActions from '@/components/PlayerActions.vue'
import SlotList from '@/components/SlotList.vue'
import SlotRow from '@/components/SlotRow.vue'
import StageCanvas from '@/components/StageCanvas.vue'

const session = useSessionStore()
const toast = useToast()
const bitmap = usePageBitmap(computed(() => session.active?.file ?? null))
const share = useShare(bitmap)

const wide = ref(matchMedia('(min-width: 1100px)').matches)
const single = ref(matchMedia('(max-width: 767px)').matches)

const input = ref<HTMLInputElement | null>(null)
const host = ref<HTMLElement | null>(null)
const openFor = ref<string | null>(null)
const hoverId = ref<string | null>(null)
const shipSheet = ref<{ fleet: number; ship: number } | null>(null)
const allSheet = ref(false)
const pickerFor = ref<string | null>(null)
const sheetDrag = ref(0)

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
const sheet = computed(() => {
  const at = shipSheet.value
  if (!at) return null
  const fleet = session.grouped.fleets.find((f) => f.fleet === at.fleet)
  return fleet?.ships.find((s) => s.ship === at.ship) ?? null
})
const pickerCurrent = computed(() => {
  const slot = session.slots.find((s) => s.id === pickerFor.value)
  return slot?.cell?.index ?? null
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
  if (single.value) shipSheet.value = { fleet, ship }
}

/** 单列里列表不可见，点某一格就把所属船的浮窗打开，否则选中了也没处看。 */
function onCellTap(id: string): void {
  session.selectSlot(id)
  const at = session.grouped.numbers.get(id)
  if (single.value && at) shipSheet.value = { fleet: at.fleet, ship: at.ship }
}

/** 悬停即选中：指针落在哪一格，哪一格就是当前格，右侧列表跟着展开、滚到它。 */
function hoverSlot(id: string | null): void {
  hoverId.value = id
  if (id) session.selectSlot(id)
}

function onStageHover(e: { id: string | null }): void {
  hoverSlot(e.id)
}

function toggle(id: string): void {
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
}

function browse(id: string): void {
  pickerFor.value = id
  openFor.value = null
}

function closeSheets(): void {
  shipSheet.value = null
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

async function save(): Promise<void> {
  if (share.canNative) await share.native()
  else await share.download()
}

onMounted(() => {
  track('(min-width: 1100px)', wide)
  track('(max-width: 767px)', single)
  addEventListener('keydown', onKey)
  addEventListener('paste', onPaste)
  host.value?.addEventListener('dragover', (e) => e.preventDefault())
  host.value?.addEventListener('drop', onDrop)
})

onBeforeUnmount(() => {
  removeEventListener('keydown', onKey)
  removeEventListener('paste', onPaste)
})
</script>

<template>
  <div ref="host" class="relative flex h-full min-h-0 flex-col bg-bg">
    <input ref="input" type="file" accept="image/*" class="hidden" @change="onInput" />

    <!-- 空首页 -->
    <div v-if="!session.active" class="grid min-h-0 flex-1 place-items-center overflow-y-auto p-5">
      <div class="w-full max-w-lg rounded-xl border border-dashed border-line-2 bg-panel p-8 text-center">
        <ExampleShot class="mx-auto mb-5" />
        <p class="text-[14px] font-medium">把截图拖进来，或选一张</p>
        <p class="mt-1 text-[12.5px] leading-relaxed text-fg-3">
          也可以按 Ctrl V 粘贴剪贴板里的截图。检测和分类都在本机跑，图片不上传。
        </p>
        <Button variant="default" class="mt-5" @click="pick">
          <ImagePlus />
          打开图片
        </Button>
      </div>
    </div>

    <!-- 宽屏：列表 / 画布 / 操作区 -->
    <div v-else-if="wide" class="flex min-h-0 flex-1">
      <aside class="flex w-[clamp(480px,38vw,640px)] shrink-0 flex-col border-r border-line bg-panel">
        <p v-if="session.error" class="border-b border-danger/30 bg-danger/8 px-3 py-2 text-[12.5px] text-danger">
          {{ session.error }}
        </p>
        <SlotList
          :bitmap="bitmap"
          :groups="session.grouped"
          :shown-ids="session.shownIds"
          :selected-id="session.selectedId"
          :selected-ship="session.selectedShip"
          :open-for="openFor"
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
      <div class="relative min-w-0 flex-1">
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
      </div>
      <aside class="w-[clamp(260px,22vw,300px)] shrink-0 overflow-y-auto border-l border-line bg-panel">
        <PlayerActions :bitmap="bitmap" :single="false" @open="pick" @all="allSheet = true" @save="save" />
      </aside>
    </div>

    <!-- 窄屏：操作区在上，列表在左 -->
    <div v-else-if="!single" class="flex min-h-0 flex-1">
      <aside class="flex w-[clamp(360px,42vw,460px)] shrink-0 flex-col border-r border-line bg-panel">
        <div class="shrink-0 border-b border-line">
          <PlayerActions :bitmap="bitmap" :single="false" :compact="true" @open="pick" @all="allSheet = true" @save="save" />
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
          :open-for="openFor"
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
      <div class="relative min-w-0 flex-1">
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
      <div class="relative min-h-0 flex-1">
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
        <p v-if="session.error" class="absolute inset-x-3 top-3 rounded-lg bg-danger/10 px-3 py-2 text-[12.5px] text-danger">
          {{ session.error }}
        </p>
        <div
          v-if="session.running"
          class="absolute top-3 left-1/2 -translate-x-1/2 rounded-full border border-line bg-panel/95 px-3 py-1.5 text-[12px] shadow-sm"
        >
          正在识别
        </div>
      </div>
      <div class="shrink-0 border-t border-line bg-panel">
        <PlayerActions :bitmap="bitmap" single @open="pick" @all="allSheet = true" @save="save" />
      </div>
    </template>

    <!-- 移动端：点船后的中央浮窗 -->
    <div v-if="sheet" class="fixed inset-0 z-40" @click.self="closeSheets()">
      <div class="absolute top-1/2 left-1/2 w-[min(92vw,360px)] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-line bg-panel shadow-lg">
        <p class="border-b border-line px-3 py-2 text-[12.5px] font-medium">舰船 {{ sheet.ship + 1 }} · 四格</p>
        <SlotRow
          v-for="cell in sheet.cells"
          :key="cell.id"
          :slot="cell"
          :bitmap="bitmap"
          :selected="cell.id === session.selectedId"
          :open="openFor === cell.id"
          @select="session.selectSlot(cell.id)"
          @remove="removeSlot(cell.id)"
          @toggle="toggle(cell.id)"
          @pick="pickEquip($event)"
          @browse="browse(cell.id)"
          @close="openFor = null"
        />
      </div>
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
          :open-for="openFor"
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
      </div>
    </div>

    <EquipPicker
      :open="pickerFor !== null"
      :current="pickerCurrent"
      @close="pickerFor = null"
      @pick="pickEquip"
    />
  </div>
</template>
