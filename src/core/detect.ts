import type { Box } from './types'

export const DETECT_CONF = 0.05
export const DETECT_IOU = 0.2

/**
 * 解码检测输出 [1, 5, anchors]：前 4 通道是相对 640 输入的 cx,cy,w,h，
 * 第 5 通道是格子分数（导出图已含 sigmoid），无 objectness；检测只有一个类别。
 */
export function decode(
  out: Float32Array,
  anchors: number,
  nc: number,
  conf: number,
): Box[] {
  if (nc !== 1) throw new Error(`检测模型输出了 ${nc} 个类别，这一版按单类解码`)
  const boxes: Box[] = []
  for (let i = 0; i < anchors; i += 1) {
    const score = out[4 * anchors + i]
    if (score <= conf) continue
    const cx = out[i]
    const cy = out[anchors + i]
    const w = out[2 * anchors + i]
    const h = out[3 * anchors + i]
    boxes.push({
      x0: cx - w / 2,
      y0: cy - h / 2,
      x1: cx + w / 2,
      y1: cy + h / 2,
      score,
    })
  }
  return boxes
}

export const SIZE_MIN = 0.6
export const SIZE_MAX = 1.6

function medianOf(values: number[]): number {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = sorted.length >> 1
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

/**
 * 检测结果出来后的尺寸预筛：一支舰队的格子尺寸相等，全图取宽、高各自的中位数，
 * 偏离 0.6–1.6 的格子丢掉。一条边偏了会整框出窗，这样的框留着会把并簇阈值和格尺寸一起带偏。
 */
export function keepBySize(boxes: Box[]): Box[] {
  if (boxes.length < 2) return [...boxes]
  const mw = medianOf(boxes.map((b) => b.x1 - b.x0))
  const mh = medianOf(boxes.map((b) => b.y1 - b.y0))
  return boxes.filter((b) => {
    const w = b.x1 - b.x0
    const h = b.y1 - b.y0
    return w >= SIZE_MIN * mw && w <= SIZE_MAX * mw && h >= SIZE_MIN * mh && h <= SIZE_MAX * mh
  })
}

export function iou(a: Box, b: Box): number {
  const x0 = Math.max(a.x0, b.x0)
  const y0 = Math.max(a.y0, b.y0)
  const x1 = Math.min(a.x1, b.x1)
  const y1 = Math.min(a.y1, b.y1)
  const inter = Math.max(0, x1 - x0) * Math.max(0, y1 - y0)
  if (inter <= 0) return 0
  const areaA = Math.max(0, a.x1 - a.x0) * Math.max(0, a.y1 - a.y0)
  const areaB = Math.max(0, b.x1 - b.x0) * Math.max(0, b.y1 - b.y0)
  return inter / Math.max(areaA + areaB - inter, 1e-9)
}

/** 只有一个类别，按分数降序逐个留下、压掉重叠的；iou 取 0.2 是为了一格只留一个框。 */
export function nms(boxes: Box[], iouThres: number): Box[] {
  const remain = [...boxes].sort((a, b) => b.score - a.score)
  const kept: Box[] = []
  while (remain.length) {
    const head = remain.shift() as Box
    kept.push(head)
    for (let i = remain.length - 1; i >= 0; i -= 1) {
      if (iou(head, remain[i]) > iouThres) remain.splice(i, 1)
    }
  }
  return kept
}

/** 同一个格子两次检出的边只会差几个像素，容差按像素给。 */
const EDGE_TOL = 2

function areaOf(b: Box): number {
  return Math.max(0, b.x1 - b.x0) * Math.max(0, b.y1 - b.y0)
}

/**
 * 贴切块边界的格子会被截成半个，同一格在邻块里又是完整的，两次检出只差一条边；
 * 它们 IoU 只有 0.6 上下，按分数去重会留下半框、丢掉完整框。
 * 这类重复合成一个框：几何取面积大的那次（完整），分数取两者较高的那次，
 * 既不留半框，也不把置信度压到被合并掉的那次之下。
 */
export function mergeSameCell(boxes: Box[]): Box[] {
  const kept: Box[] = []
  for (const b of boxes) {
    const hit = kept.find((k) => sameCell(k, b))
    if (!hit) {
      kept.push({ ...b })
      continue
    }
    const big = areaOf(hit) >= areaOf(b) ? hit : b
    hit.x0 = big.x0
    hit.y0 = big.y0
    hit.x1 = big.x1
    hit.y1 = big.y1
    hit.score = Math.max(hit.score, b.score)
  }
  return kept
}

function sameCell(a: Box, b: Box): boolean {
  let aligned = 0
  if (Math.abs(a.x0 - b.x0) <= EDGE_TOL) aligned += 1
  if (Math.abs(a.y0 - b.y0) <= EDGE_TOL) aligned += 1
  if (Math.abs(a.x1 - b.x1) <= EDGE_TOL) aligned += 1
  if (Math.abs(a.y1 - b.y1) <= EDGE_TOL) aligned += 1
  return aligned >= 3
}
