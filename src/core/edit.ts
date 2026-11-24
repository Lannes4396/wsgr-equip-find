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

export function mergeBatch(existing: EditBox[], incoming: EditBox[], rect: Box | null): EditBox[] {
  if (!rect) return incoming
  return [...existing.filter((b) => !centerIn(b.box, rect)), ...incoming]
}
