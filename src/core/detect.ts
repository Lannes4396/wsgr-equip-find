import type { Box } from './types'

export const DETECT_CONF = 0.05
export const DETECT_IOU = 0.45

/**
 * 解码检测输出 [1, 4+C, anchors]：前 4 通道是相对 640 输入的 cx,cy,w,h，
 * 后 C 通道是各类分数（导出图已含 sigmoid），无 objectness。
 */
export function decode(
  out: Float32Array,
  anchors: number,
  nc: number,
  conf: number,
): Box[] {
  const boxes: Box[] = []
  for (let i = 0; i < anchors; i += 1) {
    let cls = -1
    let score = conf
    for (let c = 0; c < nc; c += 1) {
      const s = out[(4 + c) * anchors + i]
      if (s > score) {
        score = s
        cls = c
      }
    }
    if (cls < 0) continue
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
      cls,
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
 * 容器尺度与格子不同，不参与中位数，也不筛掉。
 */
export function keepBySize(boxes: Box[]): Box[] {
  const cells = boxes.filter((b) => b.cls !== 2)
  if (cells.length < 2) return [...boxes]
  const mw = medianOf(cells.map((b) => b.x1 - b.x0))
  const mh = medianOf(cells.map((b) => b.y1 - b.y0))
  return boxes.filter((b) => {
    if (b.cls === 2) return true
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

/** 按类分离的 NMS，返回按分数降序的结果。容器与格子允许重叠，所以不能跨类抑制。 */
export function nms(boxes: Box[], iouThres: number): Box[] {
  const groups = new Map<number, Box[]>()
  for (const b of boxes) {
    const list = groups.get(b.cls)
    if (list) list.push(b)
    else groups.set(b.cls, [b])
  }
  const kept: Box[] = []
  for (const list of groups.values()) {
    const sorted = [...list].sort((a, b) => b.score - a.score)
    const remain = sorted.slice()
    while (remain.length) {
      const head = remain.shift() as Box
      kept.push(head)
      for (let i = remain.length - 1; i >= 0; i -= 1) {
        if (iou(head, remain[i]) > iouThres) remain.splice(i, 1)
      }
    }
  }
  return kept.sort((a, b) => b.score - a.score)
}
