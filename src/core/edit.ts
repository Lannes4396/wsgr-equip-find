import type { Box, EditBox } from './types'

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

export function hitTest(boxes: EditBox[], x: number, y: number, pad: number): EditBox | null {
  for (let i = boxes.length - 1; i >= 0; i--) {
    const b = boxes[i].box
    if (x >= b.x0 - pad && x <= b.x1 + pad && y >= b.y0 - pad && y <= b.y1 + pad) return boxes[i]
  }
  return null
}

export function centerIn(box: Box, rect: Box): boolean {
  const x = (box.x0 + box.x1) / 2
  const y = (box.y0 + box.y1) / 2
  return x >= rect.x0 && x <= rect.x1 && y >= rect.y0 && y <= rect.y1
}

function iouOf(a: Box, b: Box): number {
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)
  const h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0)
  if (w <= 0 || h <= 0) return 0
  const inter = w * h
  const union = (a.x1 - a.x0) * (a.y1 - a.y0) + (b.x1 - b.x0) * (b.y1 - b.y0) - inter
  return union > 0 ? inter / union : 0
}

/**
 * 补检只替换矩形内的框，但用户在这个框上花过功夫的东西不能跟着丢：
 * 同位置的检出继承手动指定的装备、隐藏与固定状态；这次没检出、但用户改过的框原样留下。
 */
export function mergeBatch(existing: EditBox[], incoming: EditBox[], rect: Box | null): EditBox[] {
  if (!rect) return incoming
  const outside = existing.filter((b) => !centerIn(b.box, rect))
  const inside = existing.filter((b) => centerIn(b.box, rect))
  const claimed = new Set<number>()
  const merged = incoming.map((next) => {
    let best: EditBox | null = null
    let score = 0.5
    for (const old of inside) {
      if (claimed.has(old.id)) continue
      const v = iouOf(old.box, next.box)
      if (v >= score) {
        score = v
        best = old
      }
    }
    if (!best) return next
    claimed.add(best.id)
    return {
      ...next,
      cell: best.cell?.manual ? best.cell : next.cell,
      hidden: Boolean(best.hidden) || Boolean(next.hidden),
      pinned: Boolean(best.pinned) || Boolean(next.pinned),
    }
  })
  const kept = inside.filter((b) => !claimed.has(b.id) && (b.cell?.manual || b.hidden))
  return [...outside, ...merged, ...kept]
}
