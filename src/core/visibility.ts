import type { EditBox } from './types'

/** 结果页的可见性：容器永不显示，非装备格只有手动显示才出现。 */
export function isVisible(item: EditBox, threshold: number): boolean {
  if (item.hidden) return false
  if (item.box.cls === 2) return false
  if (item.box.cls === 1) return item.pinned === true
  return item.pinned === true || item.box.score >= threshold
}

export function visibleBoxes(boxes: EditBox[], threshold: number): EditBox[] {
  return boxes.filter((b) => isVisible(b, threshold))
}

/**
 * 结果页画布上的框：显示阈值只管列表，画布始终把认出来的格子画出来，
 * 否则低分的格子会让画布看起来只是一张截图。
 */
export function canvasBoxes(boxes: EditBox[]): EditBox[] {
  return boxes.filter((b) => !b.hidden && b.box.cls !== 2 && (b.box.cls === 0 || b.pinned === true))
}
