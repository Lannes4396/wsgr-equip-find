import type { Box, Frame } from './types'

export type Corner = 'move' | 'nw' | 'ne' | 'sw' | 'se'

export const MIN_SIDE = 4

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

export function moveBox(box: Box, dx: number, dy: number, width: number, height: number): Box {
  const w = box.x1 - box.x0
  const h = box.y1 - box.y0
  const x0 = clamp(box.x0 + dx, 0, Math.max(0, width - w))
  const y0 = clamp(box.y0 + dy, 0, Math.max(0, height - h))
  return { ...box, x0, y0, x1: x0 + w, y1: y0 + h }
}

export function resizeBox(
  box: Box,
  corner: Corner,
  dx: number,
  dy: number,
  width: number,
  height: number,
): Box {
  if (corner === 'move') return moveBox(box, dx, dy, width, height)
  let { x0, y0, x1, y1 } = box
  if (corner.includes('w')) x0 = clamp(box.x0 + dx, 0, Math.max(0, box.x1 - MIN_SIDE))
  if (corner.includes('e')) x1 = clamp(box.x1 + dx, box.x0 + MIN_SIDE, width)
  if (corner.includes('n')) y0 = clamp(box.y0 + dy, 0, Math.max(0, box.y1 - MIN_SIDE))
  if (corner.includes('s')) y1 = clamp(box.y1 + dy, box.y0 + MIN_SIDE, height)
  return { ...box, x0, y0, x1, y1 }
}

/** 检测框可能因补边或边缘截断越过页面边界，写进页面前先夹回页面内。 */
export function clampBox(box: Box, width: number, height: number): Box {
  const x0 = clamp(box.x0, 0, Math.max(0, width - 1))
  const y0 = clamp(box.y0, 0, Math.max(0, height - 1))
  const x1 = clamp(box.x1, x0 + 1, width)
  const y1 = clamp(box.y1, y0 + 1, height)
  return { x0, y0, x1, y1, score: box.score, cls: box.cls }
}

export function hitTest(boxes: readonly Frame[], x: number, y: number, pad: number): Frame | null {
  // 取命中的最小框：容器框罩着整艘船的格，按顺序取会把格子的点击吃掉。
  let best: Frame | null = null
  let bestArea = Number.POSITIVE_INFINITY
  for (let i = boxes.length - 1; i >= 0; i--) {
    const b = boxes[i].box
    if (x < b.x0 - pad || x > b.x1 + pad || y < b.y0 - pad || y > b.y1 + pad) continue
    const area = (b.x1 - b.x0) * (b.y1 - b.y0)
    if (area < bestArea) {
      bestArea = area
      best = boxes[i]
    }
  }
  return best
}

/** 点是否落在船/格的边界矩形里，用来把画布上的点击翻译成选中的船或格。 */
export function insideBox(box: Box, x: number, y: number): boolean {
  return x >= box.x0 && x <= box.x1 && y >= box.y0 && y <= box.y1
}
