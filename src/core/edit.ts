import type { Box, CellInfo, Frame, FrameId } from './types'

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
  return { x0, y0, x1, y1, score: box.score }
}

export function hitTest(boxes: readonly Frame[], x: number, y: number, pad: number): Frame | null {
  // 取命中的最小框：框可以重叠，按顺序取会让大框吃掉压在上面的小框的点击。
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

function sameBox(a: Box, b: Box): boolean {
  return a.x0 === b.x0 && a.y0 === b.y0 && a.x1 === b.x1 && a.y1 === b.y1
}

/** 框挪了位置，原来的分类结果对不上新区域：从缓存里去掉，下次进分类再算。 */
export function dropCell(cells: Record<FrameId, CellInfo>, id: FrameId): Record<FrameId, CellInfo> {
  if (!cells[id]) return cells
  const next = { ...cells }
  delete next[id]
  return next
}

/** 换了一份框集之后，几何没变的框接着用缓存，变了的那几个重新分类。手画框的缓存一律保留。 */
export function keepCells(
  cells: Record<FrameId, CellInfo>,
  before: readonly Frame[],
  after: readonly Frame[],
): Record<FrameId, CellInfo> {
  const was = new Map(before.map((frame) => [frame.id, frame.box]))
  if (!was.size) return cells
  const now = new Map(after.map((frame) => [frame.id, frame.box]))
  const next: Record<FrameId, CellInfo> = {}
  for (const [id, cell] of Object.entries(cells)) {
    const old = was.get(id)
    const fresh = old ? now.get(id) : null
    if (!old || (fresh && sameBox(old, fresh))) next[id] = cell
  }
  return next
}
