/// <reference lib="webworker" />
import * as ort from 'onnxruntime-web/wasm'
import { cellTensor, CLASSIFY_SIZE } from '../core/classify'
import { DETECT_CONF, DETECT_IOU, decode, nms } from '../core/detect'
import { parseLibrary, type Library } from '../core/library'
import { topK } from '../core/match'
import { orderBoxes } from '../core/order'
import { PAD, padChw, TILE, tilesFor } from '../core/preprocess'
import type { Box, CellInfo } from '../core/types'
import type { LoadAssets, RecognizePayload, RecognizeProgress, RecognizeResult, WorkerRequest, WorkerResponse } from './protocol'

ort.env.wasm.numThreads = 1

const CLASSIFY_CHUNK = 16

let detector: ort.InferenceSession | null = null
let encoder: ort.InferenceSession | null = null
let library: Library | null = null

const scope = self as unknown as DedicatedWorkerGlobalScope

scope.onmessage = async (ev: MessageEvent<WorkerRequest>) => {
  const msg = ev.data
  const notify = (p: RecognizeProgress) =>
    scope.postMessage({ id: msg.id, type: 'progress', progress: p } satisfies WorkerResponse)
  try {
    if (msg.type === 'load') {
      await load(msg.payload)
      scope.postMessage({ id: msg.id, type: 'loaded' } satisfies WorkerResponse)
      return
    }
    if (msg.type === 'detect') {
      const found = await detectPage(msg.payload.bitmap, msg.payload.rect, notify)
      const boxes = orderBoxes(found).map((i) => found[i])
      scope.postMessage({
        id: msg.id,
        type: 'result',
        payload: { boxes, cells: boxes.map(() => null) },
      } satisfies WorkerResponse)
      return
    }
    if (msg.type === 'classify') {
      const cells = await cellsFor(msg.payload.bitmap, msg.payload.boxes, notify)
      scope.postMessage({
        id: msg.id,
        type: 'result',
        payload: { boxes: msg.payload.boxes, cells },
      } satisfies WorkerResponse)
      return
    }
    const result = await recognize(msg.payload, notify)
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
}

function context2d(canvas: OffscreenCanvas): OffscreenCanvasRenderingContext2D {
  const g = canvas.getContext('2d', { willReadFrequently: true })
  if (!g) throw new Error('拿不到 2d 上下文')
  return g
}

async function detectPage(
  bitmap: ImageBitmap,
  rect: Box | null,
  notify: (p: RecognizeProgress) => void,
): Promise<Box[]> {
  const rx = rect ? Math.max(0, Math.floor(rect.x0)) : 0
  const ry = rect ? Math.max(0, Math.floor(rect.y0)) : 0
  const rw = rect ? Math.min(bitmap.width, Math.ceil(rect.x1)) - rx : bitmap.width
  const rh = rect ? Math.min(bitmap.height, Math.ceil(rect.y1)) - ry : bitmap.height
  if (rw <= 0 || rh <= 0) return []

  const canvas = new OffscreenCanvas(TILE, TILE)
  const g = context2d(canvas)
  const all: Box[] = []

  const tiles = tilesFor(rw, rh)
  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i]
    const tw = t.x1 - t.x0
    const th = t.y1 - t.y0
    const sx = rx + t.x0
    const sy = ry + t.y0
    g.clearRect(0, 0, TILE, TILE)
    g.drawImage(bitmap, sx, sy, tw, th, 0, 0, tw, th)

    const pixels = g.getImageData(0, 0, TILE, TILE)
    const input = new ort.Tensor('float32', padChw(pixels.data, tw, th, TILE, PAD, TILE), [1, 3, TILE, TILE])
    const out = await detector!.run({ [detector!.inputNames[0]]: input })
    const tensor = out[detector!.outputNames[0]]
    const dims = tensor.dims as number[]
    const nc = dims[1] - 4
    const anchors = dims[2]

    for (const b of decode(tensor.data as Float32Array, anchors, nc, DETECT_CONF)) {
      b.x0 += sx
      b.x1 += sx
      b.y0 += sy
      b.y1 += sy
      all.push(b)
    }
    notify({ phase: 'detect', done: i + 1, total: tiles.length })
  }
  return nms(all, DETECT_IOU)
}

function cropTensor(
  bitmap: ImageBitmap,
  canvas: OffscreenCanvas,
  g: OffscreenCanvasRenderingContext2D,
  b: Box,
): Float32Array {
  const x0 = Math.max(0, Math.floor(b.x0))
  const y0 = Math.max(0, Math.floor(b.y0))
  const x1 = Math.min(bitmap.width, Math.ceil(b.x1))
  const y1 = Math.min(bitmap.height, Math.ceil(b.y1))
  const w = Math.max(1, x1 - x0)
  const h = Math.max(1, y1 - y0)
  canvas.width = w
  canvas.height = h
  g.drawImage(bitmap, x0, y0, w, h, 0, 0, w, h)
  return cellTensor(g.getImageData(0, 0, w, h).data, w, h)
}

async function encodeCells(
  bitmap: ImageBitmap,
  boxes: Box[],
  notify: (p: RecognizeProgress) => void,
): Promise<Float32Array> {
  const dim = library!.dim
  const out = new Float32Array(boxes.length * dim)
  const canvas = new OffscreenCanvas(1, 1)
  const g = context2d(canvas)
  const per = 3 * CLASSIFY_SIZE * CLASSIFY_SIZE

  for (let start = 0; start < boxes.length; start += CLASSIFY_CHUNK) {
    const chunk = boxes.slice(start, start + CLASSIFY_CHUNK)
    const batch = new Float32Array(chunk.length * per)
    chunk.forEach((b, i) => batch.set(cropTensor(bitmap, canvas, g, b), i * per))
    const input = new ort.Tensor('float32', batch, [chunk.length, 3, CLASSIFY_SIZE, CLASSIFY_SIZE])
    const res = await encoder!.run({ [encoder!.inputNames[0]]: input })
    const data = res[encoder!.outputNames[0]].data as Float32Array
    out.set(data, start * dim)
    notify({ phase: 'classify', done: Math.min(start + CLASSIFY_CHUNK, boxes.length), total: boxes.length })
  }
  return out
}

async function cellsFor(
  bitmap: ImageBitmap,
  boxes: Box[],
  notify: (p: RecognizeProgress) => void,
): Promise<(CellInfo | null)[]> {
  const lib = library
  if (!encoder || !lib) throw new Error('模型未加载')
  const cells: (CellInfo | null)[] = boxes.map(() => null)
  const slots = boxes.map((b, i) => (b.cls === 0 || b.cls === 1 ? i : -1)).filter((i) => i >= 0)
  if (!slots.length) return cells

  const vectors = await encodeCells(bitmap, slots.map((i) => boxes[i]), notify)
  slots.forEach((boxIndex, n) => {
    const base = n * lib.dim
    const vec = vectors.subarray(base, base + lib.dim)
    const hits = topK(vec, lib.bank, lib.rows, lib.dim, 5)
    const top5 = hits.map((hit) => {
      const rec = lib.records[hit.slot]
      return { index: rec.index, score: hit.score, name: rec.name }
    })
    const best = lib.records[hits[0].slot]
    cells[boxIndex] = {
      index: best.index,
      name: best.name,
      score: hits[0].score,
      margin: hits[0].score - (hits[1]?.score ?? 0),
      top5,
    }
  })
  return cells
}

async function recognize(p: RecognizePayload, notify: (p: RecognizeProgress) => void): Promise<RecognizeResult> {
  if (!detector || !encoder || !library) throw new Error('模型未加载')
  const found = await detectPage(p.bitmap, p.rect, notify)
  const boxes = orderBoxes(found).map((i) => found[i])
  const cells = await cellsFor(p.bitmap, boxes, notify)
  return { boxes, cells }
}
