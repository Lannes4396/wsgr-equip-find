import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { clampBox, dropCell, keepCells } from '@/core/edit'
import { keepBySize } from '@/core/detect'
import { looksHeic } from '@/core/image'
import { layoutBoxes } from '@/core/layout'
import { SPECIAL_SLOTS } from '@/core/library'
import { groupShips } from '@/core/ships'
import { pageSlots, pickCell } from '@/core/slots'
import type { Box, Edits, Frame, FrameId, PageModel, Slot } from '@/core/types'
import { loadPages, requestPersistent, savePages, type PageScope, type StoredPage } from '@/platform/store'
import { heicToBlob } from '@/platform/heic'
import type { RecognizeProgress } from '@/workers/protocol'
import { InferClient } from '@/workers/client'
import { useModelStore } from './model'

type Stage = 'idle' | 'assets' | 'detect' | 'classify'

interface HistoryEntry {
  pageId: string
  edits: Edits
}

const MAX_SIDE = 10000
const MAX_PIXELS = 32e6
const HISTORY_DEPTH = 60
/** 同一个字段连续改动的合并窗口：滚轮一格一格拨，撤销时算一步。 */
const MERGE_MS = 600

/** 模型与图鉴是两边共用的，推理客户端也就只有一个。 */
const client = new InferClient()
let assetsReady = false

function emptyEdits(): Edits {
  return { removed: [], added: [], placed: {}, cells: {} }
}

/** 深拷贝：撤销栈存的是快照，不能和当前 edits 共享引用。 */
function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function messageOf(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

async function decode(file: File): Promise<ImageBitmap> {
  const bitmap = await bitmapOf(file)
  if (bitmap.width > MAX_SIDE || bitmap.height > MAX_SIDE || bitmap.width * bitmap.height > MAX_PIXELS) {
    bitmap.close()
    throw new Error(
      `「${file.name}」太大（${bitmap.width}×${bitmap.height}）；边长不超过 ${MAX_SIDE}、总像素不超过 3200 万才能处理`,
    )
  }
  return bitmap
}

/** HEIC 只有 iPhone 相册的原图才会出现，其他格式仍然交给浏览器自己解。 */
async function bitmapOf(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file)
  } catch {
    if (!looksHeic(file)) throw new Error(`「${file.name}」打不开，换成 PNG 或 JPG 截图`)
  }
  try {
    return await createImageBitmap(await heicToBlob(file))
  } catch {
    throw new Error(`「${file.name}」是 HEIC，但解不开；换成 PNG 或 JPG 再试`)
  }
}

/**
 * 识别页与标注页各跑各的会话：图片、检测框、分类结果、撤销栈都不共用，
 * 只共用模型与图鉴这些资源。存储也按这个 scope 分库。
 */
function createSession(scope: PageScope) {
  const model = useModelStore()
  let nextPage = 0
  let nextDrawn = 0
  let editKey: string | null = null
  let editAt = 0

  const running = ref(false)
  const stage = ref<Stage>('idle')
  const progress = ref<RecognizeProgress | null>(null)
  const error = ref<string | null>(null)
  const saveError = ref<string | null>(null)
  const restoreWarning = ref<string | null>(null)
  const wasCancelled = ref(false)
  const threshold = ref(0.8)
  const pages = ref<PageModel[]>([])
  const activeId = ref<string | null>(null)
  const selectedId = ref<FrameId | null>(null)
  const selectedShip = ref<{ fleet: number; ship: number } | null>(null)
  const history = ref<HistoryEntry[]>([])
  const future = ref<HistoryEntry[]>([])

  const active = computed(() => pages.value.find((p) => p.id === activeId.value) ?? null)
  const looseIds = computed(() => new Set(active.value?.edits.added.map((f) => f.id) ?? []))
  /** 显示集合：工作集叠上用户改动，不含置信度过滤。 */
  const slots = computed<Slot[]>(() => (active.value ? pageSlots(active.value) : []))
  const shown = computed(() => slots.value.filter((s) => s.box.score >= threshold.value))
  const grouped = computed(() => groupShips(slots.value, looseIds.value))
  const shownIds = computed(() => new Set(shown.value.map((s) => s.id)))
  const selected = computed(() => slots.value.find((s) => s.id === selectedId.value) ?? null)
  const nonEquipCount = computed(
    () => shown.value.filter((s) => s.cell && s.cell.index < 0).length,
  )
  /** 按游戏布局修正会把框集整份换掉，之后再按置信度筛就看不出改了哪里，所以界面要停用滑块。 */
  const layoutFixed = computed(() => active.value?.layout != null)

  function fail(e: unknown): void {
    if (e instanceof Error && e.message === '已取消') {
      wasCancelled.value = true
      assetsReady = false
      return
    }
    error.value = messageOf(e)
  }

  async function ensureReady(): Promise<void> {
    if (assetsReady) return
    stage.value = 'assets'
    await model.load()
    const { detect, classify, library, equip, ort } = model.buffers
    if (!detect || !classify || !library || !equip || !ort) throw new Error('资产不完整，刷新页面重试')
    await client.load({ detect, classify, library, equip, ort })
    assetsReady = true
  }

  async function classifyPage(page: PageModel): Promise<void> {
    // 分类结果按框 id 缓存，只补还没有结果的框；改位置、改类别都不必重算。
    const items = pageSlots(page).filter((s) => !s.cell)
    if (!items.length) return
    stage.value = 'classify'
    progress.value = { phase: 'classify', done: 0, total: items.length }
    const bitmap = await decode(page.file)
    const result = await client.classify(
      // 传给 worker 的必须是没有响应式代理的普通对象，否则结构化克隆会失败。
      { bitmap, boxes: items.map((s) => ({ ...s.box })) },
      (p) => (progress.value = p),
    )
    const cells = page.edits.cells
    result.cells.forEach((cell, i) => {
      if (cell) cells[items[i].id] = cell
    })
  }

  /** 只补还没有分类结果的框；已有结果不动，所以重置编辑、挪框都不会重算。 */
  async function ensureCells(page: PageModel): Promise<void> {
    const missing = pageSlots(page).some((slot) => !slot.cell)
    if (!missing || running.value) return
    running.value = true
    error.value = null
    wasCancelled.value = false
    try {
      await ensureReady()
      stage.value = 'classify'
      await classifyPage(page)
    } catch (e) {
      fail(e)
    } finally {
      running.value = false
      stage.value = 'idle'
      progress.value = null
    }
  }

  async function runDetect(page: PageModel | null, withCells = true): Promise<boolean> {
    if (!page || running.value) return false
    running.value = true
    error.value = null
    wasCancelled.value = false
    try {
      await ensureReady()
      stage.value = 'detect'
      progress.value = { phase: 'detect', done: 0, total: 0 }
      const bitmap = await decode(page.file)
      const result = await client.detect({ bitmap, rect: null }, (p) => (progress.value = p))
      page.detect = keepBySize(result.boxes).map((box, i) => ({
        id: `d${i}`,
        box: clampBox(box, page.width, page.height),
      }))
      page.layout = null
      page.edits = emptyEdits()
      history.value = []
      future.value = []
      clearSelection()
      if (withCells) await classifyPage(page)
      return true
    } catch (e) {
      fail(e)
      return false
    } finally {
      running.value = false
      stage.value = 'idle'
      progress.value = null
    }
  }

  function newPage(file: File, width: number, height: number): PageModel {
    nextPage += 1
    return { id: `p${nextPage}`, file, width, height, detect: [], layout: null, edits: emptyEdits() }
  }

  /** 打开图片即检测；classify 关掉时只出框，标注页一次导入一批图时用，省掉逐格分类。 */
  async function open(files: File[], append = false, withCells = true): Promise<void> {
    if (!files.length || running.value) return
    const created: PageModel[] = []
    const broken: string[] = []
    let reason: string | null = null
    for (const file of files) {
      try {
        const bitmap = await decode(file)
        created.push(newPage(file, bitmap.width, bitmap.height))
        bitmap.close()
      } catch (e) {
        // 一张打不开只跳过它：整批不导入会让用户自己去分辨少了哪张。
        broken.push(file.name)
        reason ??= messageOf(e)
      }
    }
    if (!created.length) {
      error.value = reason
      return
    }
    const index = pages.value.findIndex((p) => p.id === activeId.value)
    if (append || index < 0) {
      pages.value = [...pages.value, ...created]
    } else {
      created[0].id = pages.value[index].id
      pages.value = pages.value.map((p, i) => (i === index ? created[0] : p))
    }
    // 首屏没有激活页，不在这里切过去，导入后仍旧停在空首页。
    activeId.value = created[0].id
    clearSelection()
    // 每张都要检测：逐张跑，模型出错或用户取消就停住，已经跑完的保留。
    for (const page of created) {
      const ok = await runDetect(pages.value.find((p) => p.id === page.id) ?? null, withCells)
      if (!ok || wasCancelled.value) return
    }
    if (broken.length) error.value = `跳过 ${broken.length} 张打不开的图片：${broken.join('、')}`
  }

  /** 标注页逐页检测。 */
  async function detect(id: string | null = activeId.value): Promise<void> {
    const page = pages.value.find((p) => p.id === id) ?? null
    await runDetect(page)
  }

  async function classify(): Promise<void> {
    const page = active.value
    if (!page || running.value) return
    running.value = true
    error.value = null
    wasCancelled.value = false
    try {
      await ensureReady()
      await classifyPage(page)
    } catch (e) {
      fail(e)
    } finally {
      running.value = false
      stage.value = 'idle'
      progress.value = null
    }
  }

  /**
   * 补全还没分类的框：进分类视图时调用。结果按框 id 缓存，已经算过的页不会重跑；
   * 逐页跑而不切当前页，用户看的还是原来那张。
   */
  async function classifyMissing(): Promise<void> {
    if (running.value) return
    const targets = pages.value.filter((page) => pageSlots(page).some((slot) => !slot.cell))
    if (!targets.length) return
    running.value = true
    error.value = null
    wasCancelled.value = false
    try {
      await ensureReady()
      for (const page of targets) {
        await classifyPage(page)
        if (wasCancelled.value) return
      }
    } catch (e) {
      fail(e)
    } finally {
      running.value = false
      stage.value = 'idle'
      progress.value = null
    }
  }

  /** 按游戏布局修正：整份替换工作集，产出新框集写 layout。 */
  async function applyLayout(): Promise<void> {
    const page = active.value
    if (!page || running.value) return
    const base = page.layout ?? page.detect
    if (!base.length) return
    const before = page.layout ?? []
    running.value = true
    error.value = null
    wasCancelled.value = false
    try {
      await ensureReady()
      stage.value = 'detect'
      page.layout = layoutBoxes(base.map((f) => f.box)).map((box, i) => ({
        id: `l${i}`,
        box: clampBox(box, page.width, page.height),
      }))
      // 位子变了的框要重新分类，没动的接着用缓存；手画框与检测层的缓存一律留着，重置编辑时还能直接用。
      page.edits = {
        removed: [],
        added: page.edits.added,
        placed: {},
        cells: keepCells(page.edits.cells, before, page.layout),
      }
      history.value = []
      future.value = []
      clearSelection()
      await classifyPage(page)
    } catch (e) {
      fail(e)
    } finally {
      running.value = false
      stage.value = 'idle'
      progress.value = null
    }
  }

  function cancel(): void {
    client.cancel()
    assetsReady = false
    wasCancelled.value = true
  }

  function clearSelection(): void {
    selectedId.value = null
    selectedShip.value = null
  }

  function selectSlot(id: FrameId): void {
    selectedId.value = id
    const number = grouped.value.numbers.get(id)
    selectedShip.value = number ? { fleet: number.fleet, ship: number.ship } : null
  }

  function selectShip(fleet: number, ship: number): void {
    selectedId.value = null
    selectedShip.value = { fleet, ship }
  }

  function snapshot(page: PageModel): void {
    history.value = [...history.value, { pageId: page.id, edits: clone(page.edits) }].slice(-HISTORY_DEPTH)
    future.value = []
  }

  /**
   * 拖动、滚轮这类连续编辑在开始时存一次快照，之后的每帧只改位置。
   * 带 key 的连续编辑（滚轮一格一格改同一个数）合进同一个撤销单元，换了格子或字段、
   * 或者停顿超过 MERGE_MS 就重新开一个。
   */
  function beginEdit(key?: string): void {
    const page = active.value
    if (!page) return
    const now = Date.now()
    if (key !== undefined && key === editKey && now - editAt < MERGE_MS) {
      editAt = now
      return
    }
    editKey = key ?? null
    editAt = now
    snapshot(page)
  }

  function undo(): void {
    const entry = history.value.at(-1)
    const page = pages.value.find((p) => p.id === entry?.pageId)
    if (!entry || !page) return
    future.value = [...future.value, { pageId: page.id, edits: clone(page.edits) }]
    page.edits = entry.edits
    history.value = history.value.slice(0, -1)
    activeId.value = page.id
    editKey = null
    clearSelection()
  }

  function redo(): void {
    const entry = future.value.at(-1)
    const page = pages.value.find((p) => p.id === entry?.pageId)
    if (!entry || !page) return
    history.value = [...history.value, { pageId: page.id, edits: clone(page.edits) }]
    page.edits = entry.edits
    future.value = future.value.slice(0, -1)
    activeId.value = page.id
    editKey = null
    clearSelection()
  }

  function placeFrame(id: FrameId, box: Box): void {
    const page = active.value
    if (!page) return
    page.edits.placed = { ...page.edits.placed, [id]: box }
    // 框换了位置，旧结果对不上新区域，标脏等下次进分类重算。
    page.edits.cells = dropCell(page.edits.cells, id)
  }

  function addDrawn(box: Box): void {
    const page = active.value
    if (!page) return
    snapshot(page)
    nextDrawn += 1
    const frame: Frame = {
      id: `u${nextDrawn}`,
      box: clampBox({ ...box, score: 1 }, page.width, page.height),
    }
    page.edits.added = [...page.edits.added, frame]
    selectSlot(frame.id)
    // 自定义装备也是装备格，画完就补一次分类，跟检出框一样有结果
    void ensureCells(page)
  }

  function removeIds(page: PageModel, ids: FrameId[]): void {
    const set = new Set(ids)
    const drawnIds = new Set(page.edits.added.map((f) => f.id))
    page.edits.added = page.edits.added.filter((f) => !set.has(f.id))
    const removed = page.edits.removed.filter((id) => !set.has(id))
    for (const id of set) if (!drawnIds.has(id)) removed.push(id)
    page.edits.removed = removed
    if (selectedId.value && set.has(selectedId.value)) clearSelection()
  }

  function removeFrame(id: FrameId): void {
    const page = active.value
    if (!page) return
    snapshot(page)
    removeIds(page, [id])
  }

  function deleteSelected(): void {
    if (selectedId.value) removeFrame(selectedId.value)
  }

  function cleanNonEquip(): void {
    const page = active.value
    if (!page) return
    // 只清列表里看得见的那些，按钮上的数字才对得上删掉的行数。
    const ids = shown.value.filter((s) => s.cell && s.cell.index < 0).map((s) => s.id)
    if (!ids.length) return
    snapshot(page)
    removeIds(page, ids)
  }

  function setEquip(id: FrameId, index: number): void {
    const page = active.value
    const slot = slots.value.find((s) => s.id === id)
    if (!page || !slot) return
    snapshot(page)
    const name = index >= 0 ? (model.byIndex.get(index)?.name ?? '') : (SPECIAL_SLOTS[index] ?? '')
    page.edits.cells = { ...page.edits.cells, [id]: pickCell(slot.cell, index, name) }
  }

  /** 回到检测结果：丢 layout 与改动，自定义装备和手选的装备、分类缓存都留着。 */
  function resetEdits(): void {
    const page = active.value
    if (!page) return
    snapshot(page)
    page.layout = null
    // 分类结果按框 id 存，回到 detect 之后这些 id 还在，缓存直接能用，不重算
    page.edits = { removed: [], added: page.edits.added, placed: {}, cells: page.edits.cells }
    clearSelection()
    void ensureCells(page)
  }

  function removePage(id: string): void {
    const index = pages.value.findIndex((p) => p.id === id)
    if (index < 0) return
    const next = pages.value.filter((p) => p.id !== id)
    pages.value = next
    activeId.value = next[Math.min(index, next.length - 1)]?.id ?? null
    clearSelection()
  }

  function closeImage(): void {
    if (activeId.value) removePage(activeId.value)
  }

  function selectPage(id: string): void {
    if (!pages.value.some((p) => p.id === id)) return
    activeId.value = id
    clearSelection()
  }

  function toStored(page: PageModel): StoredPage {
    return {
      id: page.id,
      name: page.file.name,
      type: page.file.type,
      blob: page.file,
      width: page.width,
      height: page.height,
      detect: clone(page.detect),
      layout: page.layout ? clone(page.layout) : null,
      edits: clone(page.edits),
    }
  }

  const signature = computed(() =>
    pages.value
      .map((p) => `${p.id}:${JSON.stringify(p.detect)}${JSON.stringify(p.layout)}${JSON.stringify(p.edits)}`)
      .join('|'),
  )

  let saveTimer: ReturnType<typeof setTimeout> | undefined
  let persistentAsked = false

  async function persist(): Promise<void> {
    const ok = await savePages(pages.value.map(toStored), scope)
    saveError.value = ok ? null : '改动没存进这台设备，刷新会丢；先导出数据集保存下来'
    if (ok && !persistentAsked) {
      persistentAsked = true
      await requestPersistent()
    }
  }

  watch(signature, () => {
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => void persist(), 500)
  })

  let restored = false

  async function restore(): Promise<void> {
    if (restored) return
    restored = true
    try {
      const rows = await loadPages(scope)
      if (!rows.length) return
      const good: PageModel[] = []
      let bad = 0
      for (const row of rows) {
        // 尺寸存在记录里，不必为了拿宽高把每张图都解码一遍：几十页时启动会卡在这一步。
        if (!row.blob.size) {
          bad += 1
          continue
        }
        good.push({
          id: row.id,
          file: new File([row.blob], row.name, { type: row.type }),
          width: row.width,
          height: row.height,
          detect: row.detect,
          layout: row.layout,
          edits: row.edits,
        })
      }
      if (bad) {
        restoreWarning.value = `有 ${bad} 页的图片没存下来，已从这台设备清除`
        await savePages(good.map(toStored), scope)
      }
      syncCounters(good)
      pages.value = good
      activeId.value = good[0]?.id ?? null
    } catch {
      restoreWarning.value = '本机数据没读出来；图片还在的话重新打开一次'
    }
  }

  function syncCounters(list: PageModel[]): void {
    for (const page of list) {
      nextPage = Math.max(nextPage, Number(page.id.replace(/^p/, '')) || 0)
      for (const frame of page.edits.added) {
        nextDrawn = Math.max(nextDrawn, Number(frame.id.replace(/^u/, '')) || 0)
      }
    }
  }

  return {
    running,
    stage,
    progress,
    error,
    saveError,
    restoreWarning,
    wasCancelled,
    threshold,
    pages,
    activeId,
    selectedId,
    selectedShip,
    history,
    future,
    active,
    slots,
    shown,
    shownIds,
      grouped,
    selected,
    nonEquipCount,
    layoutFixed,
    open,
    detect,
    classify,
    classifyMissing,
    applyLayout,
    cancel,
    persist,
    restore,
    clearSelection,
    selectSlot,
    selectShip,
    selectPage,
    beginEdit,
    placeFrame,
    addDrawn,
    removeFrame,
    deleteSelected,
    cleanNonEquip,
    setEquip,
    resetEdits,
    removePage,
    closeImage,
    undo,
    redo,
  }
}

export const useSessionStore = defineStore('session-recognize', () => createSession('recognize'))
export const useReviewSessionStore = defineStore('session-review', () => createSession('review'))
