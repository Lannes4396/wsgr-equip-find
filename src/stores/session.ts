import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { mergeBatch } from '@/core/edit'
import type { Box, EditBox, PageModel } from '@/core/types'
import { InferClient } from '@/workers/client'
import { useModelStore } from './model'

export type Stage = 'idle' | 'assets' | 'detect' | 'done'

const client = new InferClient()
let nextPage = 1
let nextBox = 1
let nextBatch = 1

export const useSessionStore = defineStore('session', () => {
  const model = useModelStore()
  const running = ref(false)
  const stage = ref<Stage>('idle')
  const error = ref<string | null>(null)
  const previewUrl = ref<string | null>(null)
  const conf = ref(0.8)
  const iou = ref(0.45)
  const pages = ref<PageModel[]>([])
  const activeId = ref<string | null>(null)
  const selected = ref<number | null>(null)
  const assetsLoaded = ref(false)

  const history = ref<{ pageId: string; boxes: EditBox[] }[]>([])
  const future = ref<{ pageId: string; boxes: EditBox[] }[]>([])

  const active = computed(() => pages.value.find((p) => p.id === activeId.value) ?? null)
  const file = computed(() => active.value?.file ?? null)
  const boxes = computed(() => active.value?.boxes ?? [])
  const width = computed(() => active.value?.width ?? 0)
  const height = computed(() => active.value?.height ?? 0)

  async function run(file: File, rect: Box | null = null): Promise<void> {
    if (running.value) return
    running.value = true
    error.value = null
    try {
      stage.value = 'assets'
      if (model.state !== 'ready') await model.load()
      if (model.state !== 'ready') throw new Error(model.error ?? '模型未加载')

      if (!assetsLoaded.value) {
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

      const bitmap = await createImageBitmap(file)
      const w = bitmap.width
      const h = bitmap.height
      stage.value = 'detect'
      const res = await client.recognize({ bitmap, rect, conf: conf.value, iou: iou.value })
      bitmap.close()

      let page = active.value
      if (!page || page.file !== file) {
        page = { id: `p${nextPage++}`, file, width: w, height: h, boxes: [], batches: [] }
        pages.value.push(page)
        activeId.value = page.id
        if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
        previewUrl.value = URL.createObjectURL(file)
      }

      const incoming: EditBox[] = res.boxes.map((box, i) => ({
        id: nextBox++,
        box,
        cell: res.cells[i],
      }))

      if (rect) {
        snapshot()
        page.boxes = mergeBatch(page.boxes, incoming, rect)
      } else {
        page.boxes = incoming
      }
      page.batches.push({ id: nextBatch++, rect })
      stage.value = 'done'
    } catch (e) {
      error.value = e instanceof Error ? e.message : String(e)
    } finally {
      running.value = false
    }
  }

  async function rerun(rect: Box | null): Promise<void> {
    const page = active.value
    if (!page) return
    await run(page.file, rect)
  }

  function cloneBoxes(boxes: EditBox[]): EditBox[] {
    return boxes.map((b) => ({
      ...b,
      box: { ...b.box },
      cell: b.cell ? { ...b.cell, top5: b.cell.top5.map((c) => ({ ...c })) } : null,
    }))
  }

  function snapshot(): void {
    const page = active.value
    if (!page) return
    history.value.push({ pageId: page.id, boxes: cloneBoxes(page.boxes) })
    if (history.value.length > 60) history.value.shift()
    future.value = []
  }

  function undo(): void {
    const last = history.value.pop()
    if (!last) return
    const page = pages.value.find((p) => p.id === last.pageId)
    if (!page) return
    future.value.push({ pageId: page.id, boxes: cloneBoxes(page.boxes) })
    page.boxes = last.boxes
    activeId.value = page.id
    if (!page.boxes.some((b) => b.id === selected.value)) selected.value = null
  }

  function redo(): void {
    const next = future.value.pop()
    if (!next) return
    const page = pages.value.find((p) => p.id === next.pageId)
    if (!page) return
    history.value.push({ pageId: page.id, boxes: cloneBoxes(page.boxes) })
    page.boxes = next.boxes
    activeId.value = page.id
  }

  const canUndo = computed(() => history.value.length > 0)
  const canRedo = computed(() => future.value.length > 0)

  function setBox(id: number, patch: Partial<Box>): void {
    const item = active.value?.boxes.find((b) => b.id === id)
    if (item) item.box = { ...item.box, ...patch }
  }

  function setCls(id: number, cls: number): void {
    const item = active.value?.boxes.find((b) => b.id === id)
    if (!item || item.box.cls === cls) return
    snapshot()
    item.box = { ...item.box, cls }
  }

  function addBox(box: Box): number {
    const page = active.value
    const id = nextBox++
    if (page) {
      snapshot()
      page.boxes = [...page.boxes, { id, box, cell: null }]
    }
    return id
  }

  function removeBox(id: number): void {
    const page = active.value
    if (!page || !page.boxes.some((b) => b.id === id)) return
    snapshot()
    page.boxes = page.boxes.filter((b) => b.id !== id)
    if (selected.value === id) selected.value = null
  }

  function setEquip(id: number, index: number): void {
    const rec = model.equip.find((e) => e.index === index)
    const item = active.value?.boxes.find((b) => b.id === id)
    if (!rec || !item || item.cell?.index === index) return
    snapshot()
    item.cell = {
      index: rec.index,
      row: rec.row,
      name: rec.name,
      score: item.cell?.score ?? 0,
      margin: item.cell?.margin ?? 0,
      top5: item.cell?.top5 ?? [],
    }
  }

  return {
    running,
    stage,
    error,
    previewUrl,
    conf,
    iou,
    pages,
    activeId,
    active,
    file,
    boxes,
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
    setBox,
    setCls,
    addBox,
    removeBox,
    setEquip,
  }
})
