import type { Box } from '../types'

export interface CheckBox {
  box: Box
  cls: number
  index: number | null
  /**
   * 文案里的序号。编号归船，同一页会有多个「#2」，所以由调用方按分组算好传进来；
   * 没给时退回页内位置，只在纯逻辑调用里用得到。
   */
  label?: string
}

export interface CheckPage {
  stem: string
  width: number
  height: number
  boxes: CheckBox[]
}

/** 报错指到哪一格：`页面#序号`，序号取调用方给的显示编号。 */
function tagOf(page: CheckPage, item: CheckBox, i: number): string {
  return `${page.stem}#${item.label ?? i + 1}`
}

/** 两份数据集共用的框级检查：类别合法、框够大、中心在页内。 */
function checkBoxes(pages: CheckPage[], classes: number): string[] {
  const errors: string[] = []
  const stems = new Set<string>()

  for (const page of pages) {
    if (stems.has(page.stem)) errors.push(`页面名重复：${page.stem}`)
    stems.add(page.stem)

    page.boxes.forEach((item: CheckBox, i: number) => {
      const tag = tagOf(page, item, i)
      if (!Number.isInteger(item.cls) || item.cls < 0 || item.cls >= classes) {
        errors.push(`${tag} 类别非法：${item.cls}`)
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

/** 检测数据集（图片 + labels）：只要求类别与框本身合法。 */
export function checkDetect(pages: CheckPage[], classes: number): string[] {
  return checkBoxes(pages, classes)
}

/** 分类数据集（抠图 + 清单）：每个装备格都必须指定库里的装备或一个非装备类。 */
export function checkClass(pages: CheckPage[], indexes: Set<number>): string[] {
  const errors: string[] = []
  for (const page of pages) {
    page.boxes.forEach((item: CheckBox, i: number) => {
      if (item.cls !== 0) return
      const tag = tagOf(page, item, i)
      if (item.index === null) errors.push(`${tag} 装备格还没指定装备`)
      else if (item.index > 0 && !indexes.has(item.index)) errors.push(`${tag} 装备不在库里：id ${item.index}`)
    })
  }
  return errors
}

/** 导出前的硬性检查：任一不过就中止，返回全部问题而不是第一条。 */
export function selfCheck(
  pages: CheckPage[],
  indexes: Set<number>,
  classes: number,
): string[] {
  return [...checkBoxes(pages, classes), ...checkClass(pages, indexes)]
}
