/// <reference lib="webworker" />
import * as ort from 'onnxruntime-web/wasm'
import { cellTensor, CLASSIFY_SIZE } from '../core/classify'
import { decode, nms } from '../core/detect'
import { parseLibrary, recordsByRow, type EquipRecord, type Library } from '../core/library'
import { topK } from '../core/match'
import { padChw, TILE, tilesFor } from '../core/preprocess'
import type { Box, CellInfo } from '../core/types'
import type { LoadAssets, RecognizePayload, RecognizeResult, WorkerRequest, WorkerResponse } from './protocol'

ort.env.wasm.numThreads = 1

let detector: ort.InferenceSession | null = null
let encoder: ort.InferenceSession | null = null
let library: Library | null = null
let byRow: EquipRecord[] | null = null

const scope = self as unknown as DedicatedWorkerGlobalScope

scope.onmessage = async (ev: MessageEvent<WorkerRequest>) => {
  const msg = ev.data
  try {
    if (msg.type === 'load') {
      await load(msg.payload)
      scope.postMessage({ id: msg.id, type: 'loaded' } satisfies WorkerResponse)
      return
    }
    const result = await recognize(msg.payload)
    scope.postMessage({ id: msg.id, type: 'result', payload: result } satisfies WorkerResponse)
  } catch (e) {
    scope.postMessage({
      id: msg.id,
      type: 'error',
      message: e instanceof Error ? e.message : String(e),
    } satisfies WorkerResponse)
  }
}

async function load(p: LoadAssets): Promise<void> {
  ort.env.wasm.wasmBinary = new Uint8Array(p.ort)
  detector = await ort.InferenceSession.create(p.detect, { executionProviders: ['wasm'] })
  encoder = await ort.InferenceSession.create(p.classify, { executionProviders: ['wasm'] })
  library = parseLibrary(new TextDecoder().decode(p.equip), p.library)
  byRow = recordsByRow(library)
}

function context2d(canvas: OffscreenCanvas): OffscreenCanvasRenderingContext2D {
  const g = canvas.getContext('2d', { willReadFrequently: true })
  if (!g) throw new Error('拿不到 2d 上下文')
  return g
}

async function detectPage(
  bitmap: ImageBitmap,
  rect: Box | null,
  conf: number,
  iou: number,
): Promise<Box[]> {
  const rx = rect ? Math.max(0, Math.floor(rect.x0)) : 0
  const ry = rect ? Math.max(0, Math.floor(rect.y0)) : 0
  const rw = rect ? Math.min(bitmap.width, Math.ceil(rect.x1)) - rx : bitmap.width
  const rh = rect ? Math.min(bitmap.height, Math.ceil(rect.y1)) - ry : bitmap.height
  if (rw <= 0 || rh <= 0) return []

  const canvas = new OffscreenCanvas(TILE, TILE)
  const g = context2d(canvas)
  const all: Box[] = []

  for (const t of tilesFor(rw, rh)) {
    const tw = t.x1 - t.x0
    const th = t.y1 - t.y0
    const sx = rx + t.x0
    const sy = ry + t.y0
    g.clearRect(0, 0, TILE, TILE)
    g.drawImage(bitmap, sx, sy, tw, th, 0, 0, tw, th)

    const pixels = g.getImageData(0, 0, TILE, TILE)
    const input = new ort.Tensor('float32', padChw(pixels.data, tw, th), [1, 3, TILE, TILE])
    const out = await detector!.run({ [detector!.inputNames[0]]: input })
    const tensor = out[detector!.outputNames[0]]
    const dims = tensor.dims as number[]
    const nc = dims[1] - 4
    const anchors = dims[2]

    for (const b of decode(tensor.data as Float32Array, anchors, nc, conf)) {
      b.x0 += sx
      b.x1 += sx
      b.y0 += sy
      b.y1 += sy
      all.push(b)
    }
  }
  return nms(all, iou)
}

async function encodeCells(bitmap: ImageBitmap, boxes: Box[]): Promise<Float32Array | null> {
  if (!boxes.length) return null
  const canvas = new OffscreenCanvas(1, 1)
  const parts: Float32Array[] = []
  for (const b of boxes) {
    const x0 = Math.max(0, Math.floor(b.x0))
    const y0 = Math.max(0, Math.floor(b.y0))
    const x1 = Math.min(bitmap.width, Math.ceil(b.x1))
    const y1 = Math.min(bitmap.height, Math.ceil(b.y1))
    const w = Math.max(1, x1 - x0)
    const h = Math.max(1, y1 - y0)
    canvas.width = w
    canvas.height = h
    const g = context2d(canvas)
    g.drawImage(bitmap, x0, y0, w, h, 0, 0, w, h)
    parts.push(cellTensor(g.getImageData(0, 0, w, h).data, w, h))
  }

  const per = 3 * CLASSIFY_SIZE * CLASSIFY_SIZE
  const batch = new Float32Array(parts.length * per)
  parts.forEach((p, i) => batch.set(p, i * per))
  const input = new ort.Tensor('float32', batch, [parts.length, 3, CLASSIFY_SIZE, CLASSIFY_SIZE])
  const out = await encoder!.run({ [encoder!.inputNames[0]]: input })
  return out[encoder!.outputNames[0]].data as Float32Array
}

async function recognize(p: RecognizePayload): Promise<RecognizeResult> {
  if (!detector || !encoder || !library || !byRow) throw new Error('模型未加载')
  const boxes = await detectPage(p.bitmap, p.rect, p.conf, p.iou)

  const slots = boxes.map((b, i) => (b.cls === 0 ? i : -1)).filter((i) => i >= 0)
  const emb = await encodeCells(p.bitmap, slots.map((i) => boxes[i]))

  const cells: (CellInfo | null)[] = boxes.map(() => null)
  slots.forEach((boxIndex, n) => {
    const base = emb ? n * library!.dim : 0
    const vec = emb ? emb.subarray(base, base + library!.dim) : new Float32Array(library!.dim)
    const hits = topK(vec, library!.bank, library!.rows, library!.dim, 5)
    const top5 = hits.map((hit) => {
      const rec = byRow![hit.row]
      return { index: rec.index, score: hit.score, name: rec.name }
    })
    const best = byRow![hits[0].row]
    cells[boxIndex] = {
      index: best.index,
      row: best.row,
      name: best.name,
      score: hits[0].score,
      margin: hits[0].score - (hits[1]?.score ?? 0),
      top5,
    }
  })

  return { boxes, cells }
}
