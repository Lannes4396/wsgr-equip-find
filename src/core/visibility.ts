import type { EditBox } from './types'

/** 结果页的可见性：容器永不显示，空格与非装备格只有手动显示才出现。 */
export function isVisible(item: EditBox, threshold: number): boolean {
  if (item.hidden) return false
  if (item.box.cls === 2) return false
  if (item.cell && item.cell.index < 0) return item.pinned === true
  if (item.box.cls === 1) return item.pinned === true
  return item.pinned === true || item.box.score >= threshold
}

export function visibleBoxes(boxes: EditBox[], threshold: number): EditBox[] {
  return boxes.filter((b) => isVisible(b, threshold))
}

/**
 * 结果页画布上的框：显示阈值只管列表，画布始终把认出来的格子画出来，
 * 否则低分的格子会让画布看起来只是一张截图。空格与非装备格不画。
 */
export function canvasBoxes(boxes: EditBox[]): EditBox[] {
  return boxes.filter((b) => {
    if (b.hidden || b.box.cls === 2) return false
    if (b.pinned === true) return true
    if (b.box.cls !== 0) return false
    return !(b.cell && b.cell.index < 0)
  })
}
