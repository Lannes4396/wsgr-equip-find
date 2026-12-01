export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export interface PopoverPlace {
  left: number
  top: number
  /** 画布太窄时跟着收，不会顶破两边。 */
  width: number
}

/** 浮层与画布边界之间留的空隙，不贴画布边。 */
const EDGE = 8
/** 没量到真实高度时的估计值，够放下一个 SlotRow。 */
const FALLBACK_H = 148

/**
 * 浮层紧贴框弹出，贴着框的那条边。同一艘船的装备最多两排，第一排向上弹、第二排向下弹，
 * 盖住的是空处而不是下一排的格子；偏出画布时夹回画布内。
 * 返回的是相对画布的 CSS 像素，画布尺寸为 0（还没布局）时返回 null。
 */
export function placePopover(
  rect: Rect,
  stage: { w: number; h: number },
  size: { h?: number } = {},
  prefer = 560,
  above = false,
): PopoverPlace | null {
  if (stage.w <= 0 || stage.h <= 0) return null
  const width = Math.max(0, Math.min(prefer, stage.w - EDGE * 2))
  const height = size.h || FALLBACK_H
  const rawTop = above ? rect.y - height : rect.y + rect.h
  const top = Math.max(EDGE, Math.min(rawTop, stage.h - height - EDGE))
  const left = Math.max(EDGE, Math.min(rect.x + rect.w / 2 - width / 2, stage.w - width - EDGE))
  return { left, top, width }
}