import type { Box } from '../types'

export interface CheckBox {
  box: Box
  cls: number
  index: number | null
  row: number | null
}

export interface CheckPage {
  stem: string
  width: number
  height: number
  boxes: CheckBox[]
}

/** 导出前的硬性检查：任一不过就中止，返回全部问题而不是第一条。 */
export function selfCheck(
  pages: CheckPage[],
  rowOfIndex: Map<number, number>,
  classes: number,
): string[] {
  const errors: string[] = []
  const stems = new Set<string>()

  for (const page of pages) {
    if (stems.has(page.stem)) errors.push(`页面名重复：${page.stem}`)
    stems.add(page.stem)

    page.boxes.forEach((item: CheckBox, i: number) => {
      const tag = `${page.stem}#${i + 1}`
      if (!Number.isInteger(item.cls) || item.cls < 0 || item.cls >= classes) {
        errors.push(`${tag} 类别非法：${item.cls}`)
      }

      if (item.cls === 0) {
        if (item.index === null || item.row === null) {
          errors.push(`${tag} 装备格还没指定装备`)
        } else {
          const want = rowOfIndex.get(item.index)
          if (want === undefined) errors.push(`${tag} 类别不在库中：index ${item.index}`)
          else if (want !== item.row) errors.push(`${tag} 行号与库不一致：${item.row} != ${want}`)
        }
      }

      const x0 = Math.max(item.box.x0, 0)
      const y0 = Math.max(item.box.y0, 0)
      const x1 = Math.min(item.box.x1, page.width)
      const y1 = Math.min(item.box.y1, page.height)
      const w = x1 - x0
      const h = y1 - y0
      if (w < 4 || h < 4) errors.push(`${tag} 框太小：${w.toFixed(1)}×${h.toFixed(1)}`)

      const cx = (x0 + x1) / 2 / page.width
      const cy = (y0 + y1) / 2 / page.height
      if (cx < 0 || cx > 1 || cy < 0 || cy > 1) errors.push(`${tag} 中心越界`)
    })
  }
  return errors
}
