import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { clampBox, hitTest, mergeBatch } from '@/core/edit'
import { orderBoxes } from '@/core/order'
import type { Box, CellInfo, EditBox, PageModel } from '@/core/types'
import { canvasBoxes, isVisible, visibleBoxes } from '@/core/visibility'
import { clearPages, loadPages, requestPersistent, savePages } from '@/platform/store'
import { InferClient } from '@/workers/client'
import type { RecognizeProgress } from '@/workers/protocol'
import { useModelStore } from './model'

export type Stage = 'idle' | 'assets' | 'detect' | 'done'

const LOCAL_SIZE = 200
const MAX_SIDE = 10000
const MAX_PIXELS = 32e6

async function decodes(file: File): Promise<boolean> {
  if (typeof createImageBitmap === 'undefined') return true
  try {
    const bitmap = await createImageBitmap(file)
    bitmap.close()
    return true
  } catch {
    return false
  }
}

const client = new InferClient()
let cancelled = false
let nextPage = 1
let nextBox = 1
let nextBatch = 1

function cloneBoxes(boxes: EditBox[]): EditBox[] {
  return boxes.map((b) => ({
    ...b,
    box: { ...b.box },
    cell: b.cell ? { ...b.cell, top5: b.cell.top5.map((c) => ({ ...c })) } : null,
  }))
}

function pointInside(b: Box, x: number, y: number): boolean {
  return x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1
}

export const useSessionStore = defineStore('session', () => {
  const model = useModelStore()
  const running = ref(false)
  const stage = ref<Stage>('idle')
  const progress = ref<RecognizeProgress | null>(null)
  const error = ref<string | null>(null)
  const saveError = ref<string | null>(null)
  const restoreWarning = ref<string | null>(null)
  const wasCancelled = ref(false)
  const storageWarning = computed(() => saveError.value ?? restoreWarning.value)
  const previewUrl = ref<string | null>(null)
  const displayThreshold = ref(0.8)
  const pages = ref<PageModel[]>([])
  const activeId = ref<string | null>(null)
  const selected = ref<number | null>(null)
  const assetsLoaded = ref(false)

  const history = ref<{ pageId: string; boxes: EditBox[]; phase: PageModel['phase'] }[]>([])
  const future = ref<{ pageId: string; boxes: EditBox[]; phase: PageModel['phase'] }[]>([])

  const active = computed(() => pages.value.find((p) => p.id === activeId.value) ?? null)
  const file = computed(() => active.value?.file ?? null)
  const boxes = computed(() => active.value?.boxes ?? [])
  const width = computed(() => active.value?.width ?? 0)
  const height = computed(() => active.value?.height ?? 0)
  const visible = computed(() => visibleBoxes(boxes.value, displayThreshold.value))
  const stageBoxes = computed(() => canvasBoxes(boxes.value))

  const restored = ref(false)
  let saveTimer: ReturnType<typeof setTimeout> | null = null
let persistedOnce = false

  const signature = computed(() =>
    pages.value
      .map((p) => {
        const items = p.boxes
          .map((b) => `${b.id},${Math.round(b.box.x0)},${Math.round(b.box.y0)},${Math.round(b.box.x1)},${Math.round(b.box.y1)},${b.box.cls},${b.cell?.index ?? ''},${b.hidden ? 1 : 0}${b.pinned ? 1 : 0}`)
          .join(';')
        return `${p.id}:${p.width}x${p.height}:${items}`
      })
      .join('|'),
  )

  async function persist(): Promise<void> {
    if (!persistedOnce) {
      persistedOnce = true
      void requestPersistent()
    }
    const ok = await savePages(
      pages.value.map((p) => ({
        id: p.id,
        name: p.file.name,
        type: p.file.type,
        blob: p.file,
        width: p.width,
        height: p.height,
        boxes: JSON.parse(JSON.stringify(p.boxes)),
        batches: JSON.parse(JSON.stringify(p.batches)),
        phase: p.phase,
      })),
    )
    saveError.value = ok ? null : '改动没能存进这台设备，刷新会丢；先导出测试集保存下来'
  }

  async function restore(): Promise<void> {
    if (restored.value) return
    restored.value = true
    const stored = await loadPages()
    if (!stored.length || pages.value.length) return
    const usable: PageModel[] = []
    let broken = 0
    for (const s of stored) {
      const file = new File([s.blob], s.name, { type: s.type })
      if (!(await decodes(file))) {
        broken += 1
        continue
      }
      usable.push({
        id: s.id,
        file,
        width: s.width,
        height: s.height,
        boxes: s.boxes.map((b) => ({ ...b, box: { ...b.box } })),
        batches: s.batches,
        phase: s.phase === 'classify' ? 'classify' : 'detect',
      })
    }
    if (broken) {
      restoreWarning.value = `有 ${broken} 页本机数据读不出来（图片已损坏），已从这台设备清除`
      void persist()
    }
    if (!usable.length) return
    pages.value = usable
    const maxPage = Math.max(0, ...pages.value.map((p) => Number(p.id.replace(/\D/g, '')) || 0))
    const maxBox = Math.max(0, ...pages.value.flatMap((p) => p.boxes.map((b) => b.id)))
    nextPage = maxPage + 1
    nextBox = maxBox + 1
    activeId.value = pages.value[0].id
  }

  watch(signature, () => {
    if (!restored.value) return
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      if (pages.value.length) void persist()
      else void clearPages()
    }, 500)
  })

  function sortPage(page: PageModel): void {
    const order = orderBoxes(page.boxes.map((b) => b.box))
    page.boxes = order.map((i) => page.boxes[i])
  }

  function pageOf(): PageModel | null {
    return active.value
  }

  async function decode(file: File): Promise<ImageBitmap> {
    let bitmap: ImageBitmap
    try {
      bitmap = await createImageBitmap(file)
    } catch {
      throw new Error('这张图片打不开，可能是不支持的格式（例如 HEIC），换成 PNG/JPG 截图试试')
    }
    const w = bitmap.width
    const h = bitmap.height
    if (w > MAX_SIDE || h > MAX_SIDE || w * h > MAX_PIXELS) {
      bitmap.close()
      throw new Error(
        `这张图是 ${w}×${h}，超过上限（边长 ${MAX_SIDE} 像素、${MAX_PIXELS / 1e4} 万像素）；截取需要的部分再试`,
      )
    }
    return bitmap
  }

  async function ensureReady(): Promise<void> {
    stage.value = 'assets'
    if (model.state !== 'ready') await model.load()
    if (model.state !== 'ready') throw new Error(model.error ?? '模型未加载')
    if (assetsLoaded.value) return
    const b = model.buffers
    if (!b.detect || !b.classify || !b.library || !b.equip || !b.ort) throw new Error('资产不完整')
    await client.load({
      detect: b.detect,
      classify: b.classify,
      library: b.library,
      equip: b.equip,
      ort: b.ort,
    })
    assetsLoaded.value = true
  }

  function activate(page: PageModel): void {
    activeId.value = page.id
    if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
    previewUrl.value = URL.createObjectURL(page.file)
  }

  /** 只把图片读进会话，不跑模型 */
  async function open(files: File[]): Promise<number> {
    let opened = 0
    for (const file of files) {
      try {
        const bitmap = await decode(file)
        const w = bitmap.width
        const h = bitmap.height
        bitmap.close()
        const page: PageModel = {
          id: `p${nextPage++}`,
          file,
          width: w,
          height: h,
          boxes: [],
          batches: [],
          phase: 'detect',
        }
        pages.value.push(page)
        activate(page)
        selected.value = null
        opened += 1
      } catch (e) {
        error.value = e instanceof Error ? e.message : String(e)
      }
    }
    if (opened) stage.value = 'done'
    return opened
  }

  /** 对当前页跑检测，不出候选；rect 非空时只检测该矩形 */
  async function detect(rect: Box | null = null): Promise<number> {
    const page = pageOf()
    if (!page || page.phase === 'classify' || running.value) return 0
    running.value = true
    progress.value = null
    cancelled = false
    wasCancelled.value = false
    error.value = null
    try {
      await ensureReady()
      const bitmap = await decode(page.file)
      const rectIn = rect ? clampBox(rect, page.width, page.height) : null
      stage.value = 'detect'
      const res = await client.detect({ bitmap, rect: rectIn }, (p) => {
        progress.value = p
      })
      bitmap.close()

      const incoming: EditBox[] = res.boxes.map((box) => ({
        id: nextBox++,
        box: clampBox(box, page.width, page.height),
        cell: null,
        hidden: false,
        pinned: false,
      }))
      if (rectIn) {
        if (incoming.length) {
          snapshot()
          page.boxes = mergeBatch(page.boxes, incoming, rectIn)
          page.batches.push({ id: nextBatch++, rect: rectIn })
        }
      } else {
        snapshot()
        page.boxes = incoming
        page.batches.push({ id: nextBatch++, rect })
        selected.value = null
      }
      sortPage(page)
      page.phase = 'detect'
      stage.value = 'done'
      return incoming.length
    } catch (e) {
      if (!cancelled) error.value = e instanceof Error ? e.message : String(e)
      return 0
    } finally {
      if (cancelled) {
        wasCancelled.value = true
        assetsLoaded.value = false
        stage.value = 'idle'
      }
      running.value = false
      progress.value = null
    }
  }

  /** 对当前页已有的装备格与非装备格算候选，不重新检测 */
  async function classify(): Promise<number> {
    const page = pageOf()
    if (!page || running.value) return 0
    const targets = page.boxes.filter((b) => b.box.cls === 0 || b.box.cls === 1)
    if (!targets.length) return 0
    running.value = true
    progress.value = null
    cancelled = false
    wasCancelled.value = false
    error.value = null
    try {
      await ensureReady()
      const bitmap = await decode(page.file)
      const res = await client.classify(
        { bitmap, boxes: targets.map((b) => ({ ...b.box })) },
        (p) => {
          progress.value = p
        },
      )
      bitmap.close()
      snapshot()
      res.cells.forEach((cell, i) => {
        const target = targets[i]
        const live = page.boxes.find((b) => b.id === target.id)
        if (live && (live.box.cls === 0 || live.box.cls === 1)) live.cell = cell
      })
      page.phase = 'classify'
      stage.value = 'done'
      return targets.length
    } catch (e) {
      if (!cancelled) error.value = e instanceof Error ? e.message : String(e)
      return 0
    } finally {
      if (cancelled) {
        wasCancelled.value = true
        assetsLoaded.value = false
        stage.value = 'idle'
      }
      running.value = false
      progress.value = null
    }
  }

  async function run(file: File, rect: Box | null = null, pin = false, replace = false): Promise<number> {
    if (running.value) return 0
    running.value = true
    progress.value = null
    cancelled = false
    wasCancelled.value = false
    error.value = null
    try {
      await ensureReady()

      const bitmap = await decode(file)
      const w = bitmap.width
      const h = bitmap.height
      const rectIn = rect ? clampBox(rect, w, h) : null
      stage.value = 'detect'
      const res = await client.recognize({ bitmap, rect: rectIn }, (p) => {
        progress.value = p
      })
      bitmap.close()

      let page = pageOf()
      if (replace) {
        pages.value = []
        activeId.value = null
        selected.value = null
        page = null
      }
      if (!page || page.file !== file) {
        page = { id: `p${nextPage++}`, file, width: w, height: h, boxes: [], batches: [], phase: 'detect' }
        pages.value.push(page)
        activeId.value = page.id
        if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
        previewUrl.value = URL.createObjectURL(file)
      }

      const incoming: EditBox[] = res.boxes.map((box, i) => ({
        id: nextBox++,
        box: clampBox(box, w, h),
        cell: res.cells[i],
        hidden: false,
        pinned: pin,
      }))

      if (rectIn) {
        if (incoming.length) {
          snapshot()
          page.boxes = mergeBatch(page.boxes, incoming, rectIn)
          page.batches.push({ id: nextBatch++, rect: rectIn })
        }
      } else {
        page.boxes = incoming
        page.batches.push({ id: nextBatch++, rect })
        selected.value = null
      }
      sortPage(page)
      if (pin && incoming.length) selected.value = incoming[0].id
      stage.value = 'done'
      return incoming.length
    } catch (e) {
      if (!cancelled) error.value = e instanceof Error ? e.message : String(e)
      return 0
    } finally {
      if (cancelled) {
        wasCancelled.value = true
        assetsLoaded.value = false
        stage.value = 'idle'
      }
      running.value = false
      progress.value = null
    }
  }

  function cancel(): void {
    if (!running.value) return
    cancelled = true
    client.cancel()
  }
  async function rerun(rect: Box | null): Promise<void> {
    await detect(rect)
  }

  function snapshot(): void {
    const page = pageOf()
    if (!page) return
    history.value.push({ pageId: page.id, boxes: cloneBoxes(page.boxes), phase: page.phase })
    if (history.value.length > 60) history.value.shift()
    future.value = []
  }

  type Step = { pageId: string; boxes: EditBox[]; phase: PageModel['phase'] }

  function takeLast(stack: Step[]): Step | undefined {
    for (let i = stack.length - 1; i >= 0; i -= 1) {
      if (stack[i].pageId === activeId.value) return stack.splice(i, 1)[0]
    }
    return undefined
  }

  function undo(): void {
    const last = takeLast(history.value)
    if (!last) return
    const page = pages.value.find((p) => p.id === last.pageId)
    if (!page) return
    future.value.push({ pageId: page.id, boxes: cloneBoxes(page.boxes), phase: page.phase })
    page.boxes = last.boxes
    page.phase = last.phase
    if (!page.boxes.some((b) => b.id === selected.value)) selected.value = null
  }

  function redo(): void {
    const next = takeLast(future.value)
    if (!next) return
    const page = pages.value.find((p) => p.id === next.pageId)
    if (!page) return
    history.value.push({ pageId: page.id, boxes: cloneBoxes(page.boxes), phase: page.phase })
    page.boxes = next.boxes
    page.phase = next.phase
  }

  const canUndo = computed(() => history.value.some((h) => h.pageId === activeId.value))
  const canRedo = computed(() => future.value.some((h) => h.pageId === activeId.value))

  function find(id: number): EditBox | undefined {
    return pageOf()?.boxes.find((b) => b.id === id)
  }

  /**
   * 标注页是两个阶段：先定框，再核对装备。进入分类阶段后框锁死，只能通过下面这个函数退回检测，
   * 退回时这一轮的预标结果作废。
   */
  function dropCells(page: PageModel): void {
    for (const b of page.boxes) if (b.cell) b.cell = null
  }

  function backToDetect(): void {
    const page = pageOf()
    if (!page || page.phase === 'detect') return
    snapshot()
    dropCells(page)
    page.phase = 'detect'
  }

  function setBox(id: number, patch: Partial<Box>): void {
    const page = pageOf()
    if (!page || page.phase === 'classify') return
    const item = find(id)
    if (!item) return
    item.box = { ...item.box, ...patch }
  }

  function setCls(id: number, cls: number): void {
    const item = find(id)
    const page = pageOf()
    if (!item || !page || page.phase === 'classify' || item.box.cls === cls) return
    snapshot()
    item.box = { ...item.box, cls }
    item.pinned = true
    item.hidden = false
    sortPage(page)
  }

  function addBox(box: Box): number {
    const page = pageOf()
    if (!page || page.phase === 'classify') return -1
    const id = nextBox++
    snapshot()
    page.boxes = [...page.boxes, { id, box, cell: null, hidden: false, pinned: true }]
    sortPage(page)
    return id
  }

  function removeBox(id: number): void {
    const page = pageOf()
    if (!page || page.phase === 'classify' || !page.boxes.some((b) => b.id === id)) return
    snapshot()
    page.boxes = page.boxes.filter((b) => b.id !== id)
    if (selected.value === id) selected.value = null
  }

  function removePage(id: string): void {
    const at = pages.value.findIndex((p) => p.id === id)
    if (at < 0) return
    const wasActive = activeId.value === id
    pages.value.splice(at, 1)
    if (!wasActive) return
    selected.value = null
    activeId.value = pages.value[Math.min(at, pages.value.length - 1)]?.id ?? null
    if (!pages.value.length && previewUrl.value) {
      URL.revokeObjectURL(previewUrl.value)
      previewUrl.value = null
    }
  }

  function hide(id: number): void {
    const item = find(id)
    if (!item) return
    item.hidden = true
    item.pinned = false
    if (selected.value === id) selected.value = null
  }

  function reveal(id: number): void {
    const item = find(id)
    if (!item) return
    item.hidden = false
    item.pinned = true
    selected.value = id
  }

  /** 触屏没有右键，隐藏过的格子靠这里一次性找回来。 */
  function revealAll(): void {
    const page = pageOf()
    if (!page) return
    for (const item of page.boxes) item.hidden = false
  }

  /** 右键：命中可见框则隐藏；命中被过滤的框则显示；都没命中返回 null，由调用方补检。 */
  function contextAction(x: number, y: number): 'hidden' | 'shown' | null {
    const vis = hitTest(visible.value, x, y, 0)
    if (vis) {
      hide(vis.id)
      return 'hidden'
    }
    const hiddenBoxes = boxes.value.filter(
      (b) => b.box.cls !== 2 && !isVisible(b, displayThreshold.value) && pointInside(b.box, x, y),
    )
    if (!hiddenBoxes.length) return null
    const best = hiddenBoxes.reduce((a, b) => (b.box.score > a.box.score ? b : a))
    reveal(best.id)
    return 'shown'
  }

  async function localDetect(x: number, y: number): Promise<number> {
    const page = pageOf()
    if (!page) return 0
    const half = LOCAL_SIZE / 2
    const rect: Box = {
      x0: Math.max(0, Math.round(x - half)),
      y0: Math.max(0, Math.round(y - half)),
      x1: Math.min(page.width, Math.round(x + half)),
      y1: Math.min(page.height, Math.round(y + half)),
      score: 0,
      cls: 0,
    }
    if (rect.x1 - rect.x0 < 8 || rect.y1 - rect.y0 < 8) return 0
    return run(page.file, rect, true)
  }

  function setEquip(id: number, index: number): void {
    const rec = model.equip.find((e) => e.index === index)
    const item = find(id)
    if (!rec || !item) return
    if (item.box.cls === 0 && item.cell?.index === index && item.cell.manual) return
    snapshot()
    item.box = { ...item.box, cls: 0 }
    item.hidden = false
    item.pinned = true
    item.cell = {
      index: rec.index,
      name: rec.name,
      score: item.cell?.score ?? 0,
      margin: item.cell?.margin ?? 0,
      top5: item.cell?.top5 ?? [],
      manual: true,
    }
  }

  function setDisabled(id: number): void {
    const item = find(id)
    if (!item || item.box.cls === 1) return
    snapshot()
    item.box = { ...item.box, cls: 1 }
    if (item.cell) item.cell = { ...item.cell, manual: true }
    item.hidden = false
    item.pinned = true
  }

  function cellOf(id: number): CellInfo | null {
    return find(id)?.cell ?? null
  }

  return {
    running,
    stage,
    progress,
    cancel,
    error,
    saveError,
    storageWarning,
    wasCancelled,
    previewUrl,
    displayThreshold,
    pages,
    activeId,
    active,
    file,
    boxes,
    visible,
    stageBoxes,
    width,
    height,
    selected,
    canUndo,
    canRedo,
    snapshot,
    undo,
    redo,
    run,
    rerun,
    open,
    detect,
    classify,
    backToDetect,
    setBox,
    setCls,
    addBox,
    removeBox,
    removePage,
    hide,
    reveal,
    revealAll,
    contextAction,
    localDetect,
    setEquip,
    setDisabled,
    cellOf,
    restore,
  }
})
