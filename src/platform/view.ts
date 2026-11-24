export interface ViewTransform {
  /** 图像像素 → 屏幕 CSS 像素的倍率 */
  scale: number
  /** 图像左上角在画布内的偏移 */
  x: number
  y: number
}

export function screenToImage(t: ViewTransform, sx: number, sy: number): { x: number; y: number } {
  return { x: (sx - t.x) / t.scale, y: (sy - t.y) / t.scale }
}

export function imageToScreen(t: ViewTransform, ix: number, iy: number): { x: number; y: number } {
  return { x: ix * t.scale + t.x, y: iy * t.scale + t.y }
}

/** 画布未缩放时的变换：CSS 尺寸与 canvas 像素尺寸的比值，无偏移。 */
export function fitTransform(el: HTMLCanvasElement): ViewTransform {
  const r = el.getBoundingClientRect()
  const scale = el.width > 0 ? r.width / el.width : 1
  return { scale, x: 0, y: 0 }
}

/** 鼠标位置换算成图像坐标；放大/平移后传入当前变换。 */
export function toImagePoint(
  el: HTMLCanvasElement,
  ev: { clientX: number; clientY: number },
  t: ViewTransform = fitTransform(el),
): { x: number; y: number; scale: number } {
  const r = el.getBoundingClientRect()
  const p = screenToImage(t, ev.clientX - r.left, ev.clientY - r.top)
  return { x: p.x, y: p.y, scale: t.scale }
}
