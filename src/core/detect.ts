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
